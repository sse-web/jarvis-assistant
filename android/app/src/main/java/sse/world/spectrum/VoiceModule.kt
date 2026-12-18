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

    private fun load(): OfflineTts {
        tts?.let { return it }
        val dir = File(ctx.filesDir, "kokoro")
        val ready = File(dir, ".ready")
        if (!ready.exists()) { copy("kokoro", dir); ready.createNewFile() }
        val p = dir.absolutePath
        val kokoro = OfflineTtsKokoroModelConfig(
            model = "$p/model.int8.onnx", voices = "$p/voices.bin",
            tokens = "$p/tokens.txt", dataDir = "$p/espeak-ng-data")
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
    fun warmup() { maker.execute { try { load() } catch (_: Throwable) {} } }

    // One thread makes the next sentence while another plays the current one.
    @ReactMethod
    fun speak(text: String, promise: Promise) {
        stopped = false
        maker.execute {
            try {
                val engine = load()
                for (part in text.split(Regex("(?<=[.!?,;:])\\s+"))) {
                    if (stopped) break
                    if (part.isBlank()) continue
                    val audio = engine.generate(text = part, sid = 9, speed = 1.1f)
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
