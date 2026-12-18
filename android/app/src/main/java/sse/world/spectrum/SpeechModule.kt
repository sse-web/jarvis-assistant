package sse.world.spectrum

import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Bundle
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
    private val ui = Handler(Looper.getMainLooper())
    override fun getName() = "LiveSpeech"

    private fun send(type: String, text: String) {
        val map = Arguments.createMap()
        map.putString("type", type)
        map.putString("text", text)
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("speech", map)
    }

    private fun words(b: Bundle?) =
        b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""

    private fun fail(code: Int) {
        when (code) {
            6, 7 -> send("final", "")
            12, 13 -> if (lang == "hi-IN") send("error", "Hindi offline speech is not installed. Download it in Google speech settings.")
                      else if (lang != "en-US") { lang = "en-US"; ui.postDelayed({ begin() }, 200) }
                      else send("error", "Offline English speech is not installed on this phone.")
            9 -> send("error", "Microphone permission is needed.")
            else -> if (retries++ < 2) ui.postDelayed({ begin() }, 450)
                    else send("error", "The microphone is busy. Tap the orb again.")
        }
    }

    private fun begin() {
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
            send("error", "Offline live speech is not available on this phone.")
            return
        }
        recognizer?.destroy()
        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onPartialResults(r: Bundle?) { val t = words(r); if (t.isNotEmpty()) send("partial", t) }
                override fun onResults(r: Bundle?) = send("final", words(r))
                override fun onError(e: Int) = fail(e)
                override fun onReadyForSpeech(p: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, p: Bundle?) {}
            })
            startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1000L)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 700L))
        }
    }

    @ReactMethod
    fun start(code: String) { retries = 0; lang = code; ui.post { begin() } }

    @ReactMethod
    fun stop() { ui.post { try { recognizer?.stopListening() } catch (_: Exception) {} } }
}

class SpeechPackage : ReactPackage {
    override fun createNativeModules(c: ReactApplicationContext): List<NativeModule> = listOf(SpeechModule(c), VoiceModule(c), ReminderModule(c), WakeModule(c))
    override fun createViewManagers(c: ReactApplicationContext): List<ViewManager<View, *>> = emptyList()
}
