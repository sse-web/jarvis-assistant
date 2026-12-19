package sse.world.spectrum

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.k2fsa.sherpa.onnx.*
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue

class VoiceModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private class Chunk(val epoch: Int, val samples: FloatArray?, val promise: Promise?)

    private val maker = Executors.newSingleThreadExecutor()
    private val queue = LinkedBlockingQueue<Chunk>()
    private val trackLock = Any()
    private var tts: OfflineTts? = null
    private var ttsKey = ""
    @Volatile private var epoch = 0
    @Volatile private var track: AudioTrack? = null
    @Volatile private var written = 0L
    private var focusReq: AudioFocusRequest? = null
    override fun getName() = "Voice"

    init {
        Thread { player() }.apply { isDaemon = true; start() }
    }

    private fun emitStatus(lang: String, status: String, progress: Int) {
        if (!ctx.hasActiveReactInstance()) return
        val map = Arguments.createMap()
        map.putString("lang", lang)
        map.putString("status", status)
        map.putInt("progress", progress)
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("voiceStatus", map)
    }

    private fun audioManager() = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private fun requestFocus() {
        val am = audioManager()
        if (Build.VERSION.SDK_INT >= 26) {
            if (focusReq == null) {
                focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANT)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    ).build()
            }
            am.requestAudioFocus(focusReq!!)
        } else {
            @Suppress("DEPRECATION")
            am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        }
    }

    private fun abandonFocus() {
        val am = audioManager()
        if (Build.VERSION.SDK_INT >= 26) {
            focusReq?.let { am.abandonAudioFocusRequest(it) }
        } else {
            @Suppress("DEPRECATION")
            am.abandonAudioFocus(null)
        }
    }

    private fun listAssetFiles(asset: String, out: MutableList<String>) {
        val children = ctx.assets.list(asset) ?: emptyArray()
        if (children.isEmpty()) {
            out.add(asset)
        } else {
            children.forEach { listAssetFiles("$asset/$it", out) }
        }
    }

    private fun folder(name: String, lang: String): String {
        val dir = File(ctx.filesDir, name)
        val ready = File(dir, ".ready")
        if (!ready.exists()) {
            emitStatus(lang, "extracting", 0)
            val files = ArrayList<String>()
            listAssetFiles(name, files)
            val total = maxOf(files.size, 1)
            var lastPct = -1
            files.forEachIndexed { idx, assetPath ->
                val rel = assetPath.removePrefix("$name/")
                val outFile = if (rel == assetPath) File(dir, File(assetPath).name) else File(dir, rel)
                outFile.parentFile?.mkdirs()
                ctx.assets.open(assetPath).use { i -> outFile.outputStream().use { i.copyTo(it) } }
                val pct = ((idx + 1) * 90) / total
                if (pct != lastPct) {
                    lastPct = pct
                    emitStatus(lang, "extracting", pct)
                }
            }
            ready.createNewFile()
        }
        return dir.absolutePath
    }

    private fun load(lang: String, threads: Int): OfflineTts {
        val key = "$lang$threads"
        if (tts != null && ttsKey == key) return tts!!
        tts?.release()
        tts = null
        try {
            // One shared Kokoro 1.0 pack for every language (old English and Hindi folders are removed).
            File(ctx.filesDir, "kokoro").deleteRecursively()
            File(ctx.filesDir, "kokoro-hi").deleteRecursively()
            val p = folder("kokoro2", lang)
            emitStatus(lang, "loading", 92)
            val kokoro = if (lang != "en") {
                OfflineTtsKokoroModelConfig(
                    model = "$p/model.int8.onnx", voices = "$p/voices.bin",
                    tokens = "$p/tokens.txt", dataDir = "$p/espeak-ng-data", lang = lang
                )
            } else {
                OfflineTtsKokoroModelConfig(
                    model = "$p/model.int8.onnx", voices = "$p/voices.bin",
                    tokens = "$p/tokens.txt", dataDir = "$p/espeak-ng-data",
                    lexicon = "$p/lexicon-us-en.txt"
                )
            }
            ttsKey = key
            val engine = OfflineTts(
                config = OfflineTtsConfig(model = OfflineTtsModelConfig(kokoro = kokoro, numThreads = threads))
            ).also { tts = it }
            emitStatus(lang, "ready", 100)
            return engine
        } catch (e: Throwable) {
            emitStatus(lang, "error", 0)
            throw e
        }
    }

    private fun makeTrack(): AudioTrack {
        val buffer = AudioTrack.getMinBufferSize(24000, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
        return AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                    .setSampleRate(24000)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(buffer * 4)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
    }

    private fun player() {
        while (true) {
            val c = queue.take()
            try {
                if (c.epoch != epoch) {
                    c.promise?.resolve(null)
                    continue
                }
                val s = c.samples
                if (s != null) {
                    val t = synchronized(trackLock) {
                        if (c.epoch != epoch) null
                        else track ?: makeTrack().also {
                            requestFocus()
                            track = it
                            written = 0L
                        }
                    } ?: continue

                    if (t.playState != AudioTrack.PLAYSTATE_PLAYING) t.play()
                    t.write(s, 0, s.size, AudioTrack.WRITE_BLOCKING)
                    written += s.size
                } else {
                    while (c.epoch == epoch) {
                        val t = synchronized(trackLock) { track } ?: break
                        if (t.playbackHeadPosition >= written) break
                        Thread.sleep(30)
                    }
                    if (queue.isEmpty()) abandonFocus()
                    c.promise?.resolve(null)
                }
            } catch (_: Throwable) {
                c.promise?.resolve(null)
            }
        }
    }

    @ReactMethod
    fun warmup(opts: ReadableMap) {
        maker.execute {
            try {
                load(opts.getString("lang") ?: "en", opts.getInt("threads"))
            } catch (_: Throwable) {}
        }
    }

    @ReactMethod
    fun speak(text: String, opts: ReadableMap, promise: Promise) {
        val mine = epoch
        maker.execute {
            try {
                if (mine != epoch) {
                    promise.resolve(null)
                    return@execute
                }
                val engine = load(opts.getString("lang") ?: "en", opts.getInt("threads"))
                val sid = opts.getInt("sid")
                val speed = opts.getDouble("speed").toFloat()
                for (part in text.split(Regex("(?<=[.!?,;:\u0964])\\s+"))) {
                    if (mine != epoch) break
                    if (part.isBlank()) continue
                    val audio = engine.generate(text = part, sid = sid, speed = speed)
                    if (audio.samples.isNotEmpty()) queue.put(Chunk(mine, audio.samples, null))
                }
                queue.put(Chunk(mine, null, promise))
            } catch (e: Throwable) {
                promise.reject("voice", e.message, e)
            }
        }
    }

    @ReactMethod
    fun stop() {
        epoch++
        val pending = ArrayList<Chunk>()
        queue.drainTo(pending)
        pending.forEach { it.promise?.resolve(null) }
        synchronized(trackLock) {
            track?.let {
                try {
                    it.pause()
                    it.flush()
                    it.release()
                } catch (_: Throwable) {}
            }
            track = null
            written = 0L
        }
        abandonFocus()
    }
}
