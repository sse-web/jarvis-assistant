package sse.world.spectrum

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager

class SpeechModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private var recognizer: SpeechRecognizer? = null
    private var lang = "en-IN"
    private var retries = 0
    private var lastRmsTime = 0L
    private var lastPartial = ""
    private val ui = Handler(Looper.getMainLooper())
    override fun getName() = "LiveSpeech"

    private fun send(type: String, text: String = "", rms: Double? = null) {
        if (!ctx.hasActiveReactInstance()) return
        val map = Arguments.createMap()
        map.putString("type", type)
        map.putString("text", text)
        if (rms != null) map.putDouble("rms", rms)
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("speech", map)
    }

    private fun words(b: Bundle?) =
        b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""

    private fun fail(code: Int) {
        when (code) {
            SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
            SpeechRecognizer.ERROR_NO_MATCH -> {
                val fallback = lastPartial.trim()
                lastPartial = ""
                send("final", fallback)
            }
            12, 13 -> if (lang == "hi-IN") {
                send("error", "Hindi speech pack is not installed. Download it in Google speech settings.")
            } else if (lang != "en-US") {
                lang = "en-US"
                ui.postDelayed({ begin() }, 200)
            } else {
                send("error", "Speech recognition language pack is not installed on this phone.")
            }
            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> send("error", "Microphone permission is needed.")
            else -> if (retries++ < 2) {
                ui.postDelayed({ begin() }, 450)
            } else {
                val fallback = lastPartial.trim()
                lastPartial = ""
                if (fallback.isNotEmpty()) send("final", fallback)
                else send("error", "The microphone is busy. Tap the orb again.")
            }
        }
    }

    private fun createRecognizer(): SpeechRecognizer? {
        return when {
            SpeechRecognizer.isRecognitionAvailable(ctx) ->
                SpeechRecognizer.createSpeechRecognizer(ctx)
            Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx) ->
                SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
            else -> null
        }
    }

    private fun destroyRecognizer() {
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Exception) {}
        recognizer = null
    }

    private fun begin() {
        destroyRecognizer()
        lastPartial = ""
        val rec = createRecognizer()
        if (rec == null) {
            send("error", "Speech recognition is not available on this phone.")
            return
        }
        recognizer = rec.apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onPartialResults(r: Bundle?) {
                    val t = words(r)
                    if (t.isNotEmpty()) {
                        lastPartial = t
                        send("partial", t)
                    }
                }
                override fun onResults(r: Bundle?) {
                    val t = words(r).ifEmpty { lastPartial }
                    lastPartial = ""
                    send("final", t)
                }
                override fun onError(e: Int) = fail(e)
                override fun onRmsChanged(v: Float) {
                    val now = System.currentTimeMillis()
                    if (now - lastRmsTime >= 65) {
                        lastRmsTime = now
                        send("rms", "", v.toDouble())
                    }
                }
                override fun onReadyForSpeech(p: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, p: Bundle?) {}
            })
            startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 2500L)
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L)
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
            )
        }
    }

    @ReactMethod
    fun start(code: String) {
        retries = 0
        lang = code
        ui.removeCallbacksAndMessages(null)
        ui.post { begin() }
    }

    @ReactMethod
    fun stop() {
        ui.removeCallbacksAndMessages(null)
        ui.post { destroyRecognizer() }
    }
}

class SpeechPackage : ReactPackage {
    override fun createNativeModules(c: ReactApplicationContext): List<NativeModule> =
        listOf(
            SpeechModule(c),
            VoiceModule(c),
            ReminderModule(c),
            WakeModule(c),
            CallModule(c),
            NotificationModule(c),
            CalendarModule(c)
        )

    override fun createViewManagers(c: ReactApplicationContext): List<ViewManager<View, *>> = emptyList()
}
