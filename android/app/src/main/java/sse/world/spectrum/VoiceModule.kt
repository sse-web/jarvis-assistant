package sse.world.spectrum

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.k2fsa.sherpa.onnx.*
import java.io.File
import java.util.concurrent.Executors

class VoiceModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val maker = Executors.newSingleThreadExecutor()
    private val player = Executors.newSingleThreadExecutor()
    private var tts: OfflineTts? = null
    private var ttsLang = ""
    @Volatile private var stopped = false
    override fun getName() = "Voice"

    // Kokoro reads real files, so copy them out of the APK on first use.
    private fun copy(asset: String, out: File) {
        val children = ctx.assets.list(asset) ?: emptyArray()
        if (children.isEmpty()) {
            out.parentFile?.mkdirs()
            ctx.assets.open(asset).use { i -> out.outputStream().use { i.copyTo(it) } }
        } else children.forEach { copy("$asset/$it", File(out, it)) }
    }

    private fun folder(name: String): String {
        val dir = File(ctx.filesDir, name)
        val ready = File(dir, ".ready")
        if (!ready.exists()) { copy(name, dir); ready.createNewFile() }
        return dir.absolutePath
    }

    // Only one voice model stays in memory: English (fast) or Hindi (multi-language).
    private fun load(lang: String): OfflineTts {
        if (tts != null && ttsLang == lang) return tts!!
        tts?.release(); tts = null
        val kokoro = if (lang == "hi") {
            val p = folder("kokoro-hi")
            OfflineTtsKokoroModelConfig(model = "$p/model.onnx", voices = "$p/voices.bin",
                tokens = "$p/tokens.txt", dataDir = "$p/espeak-ng-data", lang = "hi")
        } else {
            val p = folder("kokoro")
            OfflineTtsKokoroModelConfig(model = "$p/model.int8.onnx", voices = "$p/voices.bin",
                tokens = "$p/tokens.txt", dataDir = "$p/espeak-ng-data")
        }
        ttsLang = lang
        return OfflineTts(config = OfflineTtsConfig(
            model = OfflineTtsModelConfig(kokoro = kokoro, numThreads = 4))).also { tts = it }
    }

    private fun play(samples: FloatArray, rate: Int) {
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                .setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(samples.size * 4)
            .setTransferMode(AudioTrack.MODE_STATIC).build()
        track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
        track.play()
        val end = System.currentTimeMillis() + samples.size * 1000L / rate + 150
        while (!stopped && System.currentTimeMillis() < end) Thread.sleep(50)
        track.release()
    }

    @ReactMethod
    fun warmup(lang: String) { maker.execute { try { load(lang) } catch (_: Throwable) {} } }

    // One thread makes the next sentence while another plays the current one.
    @ReactMethod
    fun speak(text: String, lang: String, promise: Promise) {
        stopped = false
        maker.execute {
            try {
                val engine = load(lang)
                val sid = if (lang == "hi") 33 else 9 // hm_omega, bm_george
                for (part in text.split(Regex("(?<=[.!?,;:\u0964])\\s+"))) {
                    if (stopped) break
                    if (part.isBlank()) continue
                    val audio = engine.generate(text = part, sid = sid, speed = 1.05f)
                    if (audio.samples.isNotEmpty()) player.execute { if (!stopped) play(audio.samples, audio.sampleRate) }
                }
                player.execute { promise.resolve(null) }
            } catch (e: Throwable) {
                promise.reject("voice", e.message, e)
            }
        }
    }

    @ReactMethod
    fun stop() { stopped = true }
}
