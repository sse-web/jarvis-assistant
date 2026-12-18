package sse.world.spectrum

import android.content.Intent
import android.os.Build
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
    override fun getName() = "LiveSpeech"

    private fun send(type: String, text: String) {
        val map = Arguments.createMap()
        map.putString("type", type)
        map.putString("text", text)
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("speech", map)
    }

    private fun words(b: Bundle?) =
        b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""

    @ReactMethod
    fun start() = UiThreadUtil.runOnUiThread {
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
            send("error", "Offline live speech is not available. Switch to Whisper.")
            return@runOnUiThread
        }
        recognizer?.destroy()
        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onPartialResults(r: Bundle?) { val t = words(r); if (t.isNotEmpty()) send("partial", t) }
                override fun onResults(r: Bundle?) = send("final", words(r))
                override fun onError(e: Int) = send("error", "Live speech error $e. Try again or use Whisper.")
                override fun onReadyForSpeech(p: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, p: Bundle?) {}
            })
            startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true))
        }
    }

    @ReactMethod
    fun stop() = UiThreadUtil.runOnUiThread { recognizer?.stopListening() }
}

class SpeechPackage : ReactPackage {
    override fun createNativeModules(c: ReactApplicationContext): List<NativeModule> = listOf(SpeechModule(c), VoiceModule(c), ReminderModule(c), WakeModule(c))
    override fun createViewManagers(c: ReactApplicationContext): List<ViewManager<View, *>> = emptyList()
}
