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
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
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
    if (!CaptureNotifications.approved(this, event.packageName)) return
    val extras = event.notification.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val body = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
      ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    CaptureNotifications.submit(this, event.packageName, event.key, event.postTime, "$title $body")
  }
}

object CaptureNotifications {
  private const val TAG = "pochette_capture"
  private const val CHANNEL = "pochette_capture_review"
  private val worker = Executors.newSingleThreadExecutor()
  private val blocked = Regex("\\b(otp|passcode|password|pin|cvv|verification|declined|failed|pending|reversed|reversal|cancelled|canceled|unpaid|promo|offer|due|transfer|withdrawal|request)\\b", RegexOption.IGNORE_CASE)
  private val marker = Regex("\\b(paid|purchase(?:d)?|payment (?:successful|completed|approved)|refunded|credited|received|debited)\\b", RegexOption.IGNORE_CASE)
  private val secondary = Regex("\\b(balance|credit limit|tax|shipping|points)\\b", RegexOption.IGNORE_CASE)
  private val amount = Regex("\\b(USD|LBP|EUR|GBP|AED|SAR|CAD|AUD|CHF|JPY|TRY|EGP|JOD|KWD)\\s+(\\d{1,14}(?:\\.\\d{1,3})?)(?![\\d.,]|\\s+\\d)", RegexOption.IGNORE_CASE)
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(TAG, Context.MODE_PRIVATE)

  fun permission(ctx: Context): Boolean {
    val name = ComponentName(ctx, CaptureNotificationService::class.java)
    return if (Build.VERSION.SDK_INT >= 27) ctx.getSystemService(NotificationManager::class.java)
      .isNotificationListenerAccessGranted(name) else Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
      .orEmpty().split(':').any { ComponentName.unflattenFromString(it) == name }
  }

  @Synchronized fun approved(ctx: Context, app: String): Boolean =
    permission(ctx) && app != ctx.packageName && prefs(ctx).getStringSet("apps", emptySet()).orEmpty().contains(app)

  @Synchronized fun configuration(ctx: Context, owner: String): List<String> =
    if (prefs(ctx).getString("owner", null) == owner) prefs(ctx).getStringSet("apps", emptySet()).orEmpty().sorted() else emptyList()

  @Synchronized fun configure(ctx: Context, owner: String, apps: List<String>) {
    val current = prefs(ctx)
    val allowed = apps.filter { it != ctx.packageName && it.matches(Regex("[a-zA-Z][a-zA-Z0-9_]*(?:\\.[a-zA-Z][a-zA-Z0-9_]*)+")) }.take(15)
    val write = current.edit().putString("owner", owner).putStringSet("apps", allowed.toSet())
    if (allowed.toSet() != current.getStringSet("apps", emptySet()) || current.getString("owner", null) != owner) write.remove("queue")
    write.apply()
  }

  @Synchronized fun clear(ctx: Context) = prefs(ctx).edit().clear().apply()

  fun submit(ctx: Context, app: String, id: String, posted: Long, raw: String) {
    if (raw.length !in 3..3500 || blocked.containsMatchIn(raw) || Regex("[\\u0600-\\u06ff]").containsMatchIn(raw)) return
    val primary = raw.split(secondary, limit = 2).first()
    val signal = marker.find(primary)?.value?.lowercase() ?: return
    if (primary.count { it == '$' || it == '€' || it == '£' } > 0) return
    val currencies = Regex("\\b(?:USD|LBP|EUR|GBP|AED|SAR|CAD|AUD|CHF|JPY|TRY|EGP|JOD|KWD)\\b", RegexOption.IGNORE_CASE)
    if (currencies.findAll(primary).count() != 1) return
    val money = amount.findAll(primary).singleOrNull() ?: return
    if (money.range.first > 0 && primary[money.range.first - 1] in "-−") return
    val projection = "$signal ${money.groupValues[1].uppercase()} ${money.groupValues[2]}"
    worker.execute { runCatching { enqueue(ctx.applicationContext, app, id, posted, projection) } }
  }

  @Synchronized private fun enqueue(ctx: Context, app: String, id: String, posted: Long, projection: String) {
    if (!approved(ctx, app)) return
    val records = load(ctx)
    val fingerprint = java.security.MessageDigest.getInstance("SHA-256").digest(id.toByteArray())
      .let { Base64.encodeToString(it, Base64.NO_WRAP) }
    val previous = records.firstOrNull { it.optString("id") == fingerprint }
    if (previous?.optString("payment") == projection || previous?.optBoolean("seen") == true) return
    val record = JSONObject().put("id", fingerprint).put("payment", projection).put("posted", posted)
    save(ctx, (listOf(record) + records.filter { it.optString("id") != fingerprint }).take(25))
    notify(ctx)
  }

  @Synchronized fun pending(ctx: Context, owner: String): List<Map<String, Any>> {
    if (!permission(ctx)) {
      prefs(ctx).edit().remove("queue").apply()
      return emptyList()
    }
    if (prefs(ctx).getString("owner", null) != owner) return emptyList()
    return load(ctx).filterNot { it.optBoolean("seen") }.reversed().map { item ->
      mapOf("id" to item.getString("id"), "payment" to item.getString("payment"), "posted" to item.getLong("posted").toDouble())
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
    launch.data = Uri.parse("pochette://settings/smart-capture")
    val intent = PendingIntent.getActivity(ctx, 381, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    manager.notify(381, builder.setSmallIcon(android.R.drawable.ic_menu_info_details).setContentTitle("Pochette")
      .setContentText("A possible payment is ready to review.").setVisibility(Notification.VISIBILITY_PRIVATE)
      .setContentIntent(intent).setAutoCancel(true).build())
  }
}
