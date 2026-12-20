package com.pochette.voice

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.security.KeyStore
import java.text.Normalizer
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class CaptureNotificationService : NotificationListenerService() {
  override fun onListenerDisconnected() {
    if (!CaptureNotifications.permission(this)) CaptureNotifications.clear(this)
  }

  override fun onNotificationPosted(event: StatusBarNotification) {
    val owner = CaptureNotifications.approvedOwner(this, event.packageName) ?: return
    if (event.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    val extras = event.notification.extras ?: return
    val message = NotificationCompat.MessagingStyle
      .extractMessagingStyleFromNotification(event.notification)?.messages?.lastOrNull()
    val title = if (message == null) extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty() else ""
    val body = if (message != null) message.text?.toString().orEmpty()
      else (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.takeIf { it.isNotBlank() }
        ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    val occurrence = event.notification.`when`.takeIf { event.postTime - it in 0..172_800_000L } ?: event.postTime
    CaptureNotifications.submit(applicationContext, owner, event.packageName, event.key, event.postTime, occurrence, title, body)
  }
}

object CaptureNotifications {
  private const val TAG = "pochette_capture"
  private const val CHANNEL = "pochette_capture_review"
  private val worker = Executors.newSingleThreadExecutor()
  private val observers = CopyOnWriteArraySet<() -> Unit>()
  private val main = Handler(Looper.getMainLooper())
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(TAG, Context.MODE_PRIVATE)

  fun observe(callback: () -> Unit) { observers.add(callback) }
  fun unobserve(callback: () -> Unit) { observers.remove(callback) }
  private fun changed() { main.post { observers.forEach { it() } } }

  @Suppress("DEPRECATION")
  fun installedApps(ctx: Context): List<Map<String, String>> {
    val manager = ctx.packageManager
    val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    return manager.queryIntentActivities(launcher, 0).asSequence()
      .filter { it.activityInfo.packageName != ctx.packageName && it.activityInfo.enabled }
      .distinctBy { it.activityInfo.packageName }
      .map {
        val label = it.loadLabel(manager).toString().trim().take(70)
        mapOf("id" to it.activityInfo.packageName, "label" to label.ifEmpty { it.activityInfo.packageName })
      }
      .sortedBy { it["label"] }
      .toList()
  }

  fun appIcons(ctx: Context, ids: List<String>): Map<String, String> {
    val manager = ctx.packageManager
    return ids.distinct().take(32).mapNotNull { id ->
      if (id == ctx.packageName) return@mapNotNull null
      val drawable = runCatching { manager.getApplicationIcon(id) }.getOrNull() ?: return@mapNotNull null
      val bitmap = Bitmap.createBitmap(56, 56, Bitmap.Config.ARGB_8888)
      try {
        drawable.setBounds(0, 0, bitmap.width, bitmap.height)
        drawable.draw(Canvas(bitmap))
        val stream = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
        id to "data:image/png;base64,${Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)}"
      } finally {
        bitmap.recycle()
      }
    }.toMap()
  }

  fun permission(ctx: Context): Boolean {
    val name = ComponentName(ctx, CaptureNotificationService::class.java)
    return if (Build.VERSION.SDK_INT >= 27) ctx.getSystemService(NotificationManager::class.java)
      .isNotificationListenerAccessGranted(name) else Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
      .orEmpty().split(':').any { ComponentName.unflattenFromString(it) == name }
  }

  @Synchronized fun approvedOwner(ctx: Context, app: String): String? {
    val prefs = prefs(ctx)
    if (app == ctx.packageName || app !in prefs.getStringSet("apps", emptySet()).orEmpty() || !permission(ctx)) return null
    return prefs.getString("owner", null)
  }

  @Synchronized fun configuration(ctx: Context, owner: String): List<String> =
    if (prefs(ctx).getString("owner", null) == owner) prefs(ctx).getStringSet("apps", emptySet()).orEmpty().sorted() else emptyList()

  @Synchronized fun configure(ctx: Context, owner: String, apps: List<String>) {
    val current = prefs(ctx)
    val allowed = apps.filter { it != ctx.packageName && it.matches(Regex("[a-zA-Z][a-zA-Z0-9_]*(?:\\.[a-zA-Z][a-zA-Z0-9_]*)+")) }.take(15).toSet()
    val prior = current.getStringSet("apps", emptySet()).orEmpty()
    val sameOwner = current.getString("owner", null) == owner
    if (sameOwner && allowed == prior) return
    if (!sameOwner || allowed.isEmpty()) current.edit().remove("queue").apply()
    else if (!allowed.containsAll(prior)) save(ctx, load(ctx).filter { it.optString("app") in allowed })
    current.edit().putString("owner", owner).putStringSet("apps", allowed).apply()
    if (allowed.isEmpty()) ctx.getSystemService(NotificationManager::class.java).cancel(381)
    changed()
  }

  @Synchronized fun clear(ctx: Context) {
    prefs(ctx).edit().clear().apply()
    ctx.getSystemService(NotificationManager::class.java).cancel(381)
    changed()
  }

  fun submit(ctx: Context, owner: String, app: String, id: String, posted: Long, occurrence: Long, title: String, body: String) {
    if (title.length + body.length !in 3..CapturePaymentParser.MAX_TEXT_LENGTH) return
    worker.execute {
      runCatching {
        val payment = CapturePaymentParser.detect(title, body) ?: return@runCatching
        val reference = payment.referenceKey?.let { key ->
          java.security.MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        }
        val amountKey = payment.currency + ":" + payment.amount.toBigDecimal().stripTrailingZeros()
        enqueue(ctx, owner, app, id, posted, occurrence, payment, reference, amountKey)
      }
    }
  }

  @Synchronized private fun enqueue(ctx: Context, owner: String, app: String, id: String, posted: Long, occurrence: Long,
    payment: CapturePaymentParser.Payment, reference: String?, amountKey: String) {
    if (approvedOwner(ctx, app) != owner) return
    val records = load(ctx)
    val delivery = fingerprint("$id:$occurrence")
    val referenceDedup = reference?.let { fingerprint(it + ":" + amountKey) }
    val projection = payment.projection()
    val keyContent = fingerprint("$id:$projection")
    val paymentContent = fingerprint("$app:$projection")
    val merchant = Normalizer.normalize(payment.merchant.orEmpty(), Normalizer.Form.NFKC)
      .lowercase(Locale.ROOT).replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()
    val paymentKey = fingerprint("$app:${payment.kind}:${payment.amount.toBigDecimal().stripTrailingZeros()}:$merchant")
    if (records.any { it.optString("id") == delivery ||
      (referenceDedup != null && it.optString("receiptKey") == referenceDedup && kotlin.math.abs(posted - it.optLong("posted")) < 86_400_000L) ||
      (it.optString("keyContent") == keyContent && kotlin.math.abs(posted - it.optLong("posted")) < 86_400_000L) ||
      (it.optString("paymentContent") == paymentContent && kotlin.math.abs(posted - it.optLong("posted")) < 600_000L) ||
      (it.optString("paymentKey") == paymentKey && compatibleCurrency(payment.currency, it.optString("currency")) &&
        kotlin.math.abs(posted - it.optLong("posted")) < 600_000L)
    }) return
    val pending = records.filterNot { it.optBoolean("seen") }
    if (pending.size >= 25) return
    val record = JSONObject().put("id", delivery)
      .put("app", app).put("payment", projection).put("posted", posted)
      .put("receiptKey", referenceDedup).put("referenceHash", reference)
      .put("keyContent", keyContent).put("paymentContent", paymentContent)
      .put("paymentKey", paymentKey).put("currency", payment.currency)
    save(ctx, (listOf(record) + pending + records.filter { it.optBoolean("seen") }).take(60))
    changed()
    notify(ctx)
  }

  private fun compatibleCurrency(first: String, second: String): Boolean =
    first == second || (first == "$" && second in dollarCodes) || (second == "$" && first in dollarCodes)

  private val dollarCodes = setOf("USD", "CAD", "AUD")

  private fun fingerprint(input: String): String = java.security.MessageDigest.getInstance("SHA-256")
    .digest(input.toByteArray()).let { Base64.encodeToString(it, Base64.NO_WRAP or Base64.URL_SAFE) }

  @Synchronized fun pending(ctx: Context, owner: String): List<Map<String, Any>> {
    if (!permission(ctx)) {
      prefs(ctx).edit().remove("queue").apply()
      return emptyList()
    }
    if (prefs(ctx).getString("owner", null) != owner) return emptyList()
    return load(ctx).filterNot { it.optBoolean("seen") }.reversed().map { item ->
      buildMap {
        put("id", item.getString("id"))
        put("payment", item.getString("payment"))
        put("app", item.optString("app"))
        put("posted", item.getLong("posted").toDouble())
        if (item.has("referenceHash")) put("referenceHash", item.getString("referenceHash"))
      }
    }
  }

  @Synchronized fun acknowledge(ctx: Context, owner: String, id: String) {
    if (prefs(ctx).getString("owner", null) != owner) return
    save(ctx, load(ctx).onEach { if (it.optString("id") == id) { it.remove("payment"); it.put("seen", true) } })
  }

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    return store.getKey(TAG, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(TAG, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
      generateKey()
    }
  }

  private fun load(ctx: Context): List<JSONObject> {
    val data = prefs(ctx).getString("queue", null) ?: return emptyList()
    val bytes = Base64.decode(data, Base64.NO_WRAP)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
    val array = JSONArray(String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8))
    return (0 until array.length()).map { array.getJSONObject(it) }
      .filter { System.currentTimeMillis() - it.optLong("posted") in 0..172_800_000L }
  }

  private fun save(ctx: Context, records: List<JSONObject>) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    val data = cipher.iv + cipher.doFinal(JSONArray(records).toString().toByteArray())
    prefs(ctx).edit().putString("queue", Base64.encodeToString(data, Base64.NO_WRAP)).apply()
  }

  private fun notify(ctx: Context) {
    if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    val manager = ctx.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL, "Smart Capture", NotificationManager.IMPORTANCE_DEFAULT))
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return
    launch.action = Intent.ACTION_VIEW
    launch.data = Uri.parse("pochette://capture-review")
    val intent = PendingIntent.getActivity(ctx, 381, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    manager.notify(381, builder.setSmallIcon(R.drawable.pochette_notification_icon).setContentTitle("Pochette")
      .setContentText("A possible payment is ready to review.").setVisibility(Notification.VISIBILITY_PRIVATE)
      .setContentIntent(intent).setAutoCancel(true).build())
  }
}
