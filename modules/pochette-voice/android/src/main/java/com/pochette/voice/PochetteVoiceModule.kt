package com.pochette.voice

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.ComponentName
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import androidx.annotation.RequiresApi
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

class PochetteVoiceModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val thread = HandlerThread("PochetteSpeech")
  private val worker by lazy { thread.start(); Handler(thread.looper) }
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()
  private var engine: TextToSpeech? = null
  private var audio: AudioManager? = null
  private var focus: AudioFocusRequest? = null
  private var ready = false
  private var generation = 0
  private val pending = mutableListOf<(TextToSpeech?) -> Unit>()
  private var active: Promise? = null
  private var utterance = 0L
  @Volatile private var foreground = true
  private val captureChanged: () -> Unit = { sendEvent("onCaptureChange") }

  override fun definition() = ModuleDefinition {
    Name("PochetteVoice")
    Events("onCaptureChange")
    OnStartObserving("onCaptureChange") { CaptureNotifications.observe(captureChanged) }
    OnStopObserving("onCaptureChange") { CaptureNotifications.unobserve(captureChanged) }

    Function("takeAssistantRequest") { token: String -> AssistantHandoff.take(token) }

    Function("capturePermission") {
      appContext.reactContext?.let(CaptureNotifications::permission) ?: false
    }
    Function("openCaptureSettings") {
      appContext.currentActivity?.let { activity ->
        val opened = if (Build.VERSION.SDK_INT >= 30) {
          val component = ComponentName(activity, CaptureNotificationService::class.java)
          try {
            activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
              .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString()))
            true
          } catch (_: ActivityNotFoundException) {
            false
          } catch (_: SecurityException) {
            false
          }
        } else false
        if (!opened) activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
      }
    }
    Function("captureApps") { owner: String ->
      appContext.reactContext?.let { CaptureNotifications.configuration(it, owner) } ?: emptyList()
    }
    AsyncFunction("listCaptureApps") {
      appContext.reactContext?.let(CaptureNotifications::installedApps) ?: emptyList<Map<String, String>>()
    }
    AsyncFunction("captureAppIcons") { ids: List<String> ->
      appContext.reactContext?.let { CaptureNotifications.appIcons(it, ids) } ?: emptyMap<String, String>()
    }
    AsyncFunction("configureCapture") { owner: String, apps: List<String> ->
      appContext.reactContext?.let { CaptureNotifications.configure(it, owner, apps) }
    }
    Function("clearCapture") {
      appContext.reactContext?.let(CaptureNotifications::clear)
    }
    AsyncFunction("pendingCaptures") { owner: String ->
      appContext.reactContext?.let { CaptureNotifications.pending(it, owner) } ?: emptyList()
    }
    AsyncFunction("acknowledgeCapture") { owner: String, id: String ->
      appContext.reactContext?.let { CaptureNotifications.acknowledge(it, owner, id) }
    }

    Function("appFunctionsAvailable") {
      val context = appContext.reactContext
      Build.VERSION.SDK_INT >= 36 && context != null && runCatching {
        context.packageManager.getServiceInfo(
          ComponentName(context.packageName, "com.pochette.assistants.PochetteAppFunctionService"), 0
        ).enabled
      }.getOrDefault(false)
    }

    AsyncFunction("recognitionLocale") { promise: Promise ->
      val context = appContext.reactContext?.applicationContext
      if (context == null || Build.VERSION.SDK_INT < 33) promise.resolve(null)
      else main.post { probeLocale(context, promise) }
      Unit
    }

    AsyncFunction("voices") { promise: Promise ->
      worker.post {
        withEngine { tts ->
          val voices = tts?.let { localVoices(it) }.orEmpty()
          promise.resolve(voices.map { mapOf("id" to it.name, "name" to "${it.locale.displayName} · ${it.name}") })
        }
      }
      Unit
    }

    AsyncFunction("speak") { text: String, id: String?, speed: Double, promise: Promise ->
      worker.post {
        cancel()
        val token = ++utterance
        active = promise
        withEngine { tts ->
          if (token != utterance || active == null) return@withEngine
          val started = runCatching {
            val voice = tts?.let { localVoices(it) }?.firstOrNull { id == null || it.name == id }
            foreground && tts != null && voice != null && tts.setVoice(voice) == TextToSpeech.SUCCESS &&
              tts.voice?.name == voice.name && tts.setSpeechRate(speed.toFloat().coerceIn(0.5f, 2f)) == TextToSpeech.SUCCESS &&
              requestFocus() && tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, token.toString()) == TextToSpeech.SUCCESS
          }.getOrDefault(false)
          if (!started) finish(token, false)
        }
      }
      Unit
    }

    Function("stop") { worker.post { cancel() }; Unit }
    OnActivityEntersForeground { foreground = true }
    OnActivityEntersBackground {
      foreground = false
      if (thread.isAlive) worker.post { cancel() }
    }
    OnDestroy {
      CaptureNotifications.unobserve(captureChanged)
      foreground = false
      if (thread.isAlive) worker.post {
        cancel()
        releaseEngine()
        thread.quitSafely()
      }
    }
  }

  // Use the main executor for a short, bounded probe. Some Android services decline
  // locale enumeration. In that case the on-device recognizer can still try en-US.
  @RequiresApi(33)
  private fun probeLocale(context: Context, promise: Promise) {
    val recognizer = runCatching {
      if (SpeechRecognizer.isOnDeviceRecognitionAvailable(context))
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else null
    }.getOrNull()
    if (recognizer == null) {
      promise.resolve(null)
      return
    }
    var done = false
    fun resolve(language: String?) {
      if (done) return
      done = true
      runCatching { recognizer.destroy() }
      promise.resolve(language)
    }
    main.postDelayed({ resolve("unknown") }, 1500)
    runCatching {
      recognizer.checkRecognitionSupport(
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true),
        context.mainExecutor,
        object : RecognitionSupportCallback {
          override fun onSupportResult(support: RecognitionSupport) {
            val languages = support.installedOnDeviceLanguages.map { it.replace('_', '-') }
            val english = languages.firstOrNull { it.equals("en-US", true) }
              ?: languages.firstOrNull { Locale.forLanguageTag(it).language == "en" }
            resolve(english ?: if (languages.isEmpty() && support.supportedOnDeviceLanguages.isEmpty()) "unknown" else null)
          }
          override fun onError(error: Int) { resolve("unknown") }
        }
      )
    }.onFailure { resolve("unknown") }
  }

  // Keep all TTS binder calls and engine state on a single worker, including callbacks.
  private fun withEngine(block: (TextToSpeech?) -> Unit) {
    val context = appContext.reactContext?.applicationContext
    if (!foreground || context == null || Build.VERSION.SDK_INT < 26) return block(null)
    if (ready) return block(engine)
    pending.add(block)
    if (engine != null) return
    val token = ++generation
    audio = context.getSystemService(AudioManager::class.java)
    engine = runCatching {
      TextToSpeech(context) { status ->
        worker.post {
          if (token != generation) return@post
          val tts = engine
          if (status != TextToSpeech.SUCCESS || tts == null) {
            releaseEngine()
            return@post
          }
          tts.setAudioAttributes(attributes)
          tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) {}
            override fun onDone(id: String) { worker.post { finish(id.toLongOrNull(), true) } }
            @Deprecated("Legacy Android callback")
            override fun onError(id: String) { worker.post { finish(id.toLongOrNull(), false) } }
            override fun onStop(id: String, interrupted: Boolean) { worker.post { finish(id.toLongOrNull(), false) } }
          })
          ready = true
          flush(tts)
        }
      }
    }.getOrNull()
    if (engine == null) releaseEngine()
    worker.postDelayed({ if (token == generation && !ready) releaseEngine() }, 4000)
  }

  private fun localVoices(tts: TextToSpeech): List<Voice> = runCatching {
    tts.voices.orEmpty().filter {
      it.locale.language == "en" && !it.isNetworkConnectionRequired &&
        TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty()
    }.sortedWith(compareByDescending<Voice> { it.quality }
      .thenByDescending { it.locale == Locale.getDefault() }
      .thenByDescending { it.locale == Locale.US }
      .thenBy { it.name })
  }.getOrDefault(emptyList())

  private fun requestFocus(): Boolean {
    if (Build.VERSION.SDK_INT < 26) return false
    val manager = audio ?: return false
    val token = utterance
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attributes)
      .setOnAudioFocusChangeListener({ change ->
        if (change < 0 && token == utterance) cancel()
      }, worker)
      .build()
    if (manager.requestAudioFocus(request) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
    focus = request
    return true
  }

  private fun flush(tts: TextToSpeech?) {
    val callbacks = pending.toList()
    pending.clear()
    callbacks.forEach { it(tts) }
  }

  private fun releaseEngine() {
    generation++
    ready = false
    runCatching { engine?.shutdown() }
    engine = null
    flush(null)
  }

  private fun cancel() {
    if (active == null) return
    runCatching { engine?.stop() }
    finish(utterance, false)
  }

  private fun finish(token: Long?, success: Boolean) {
    if (token != utterance) return
    val promise = active ?: return
    active = null
    if (Build.VERSION.SDK_INT >= 26) focus?.let { request -> runCatching { audio?.abandonAudioFocusRequest(request) } }
    focus = null
    promise.resolve(success)
  }
}
