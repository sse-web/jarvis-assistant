package sse.world.spectrum

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.k2fsa.sherpa.onnx.*

object WakeState {
    @Volatile var running = false
    @Volatile var paused = false
    var onWake: (() -> Unit)? = null
}

class WakeService : Service() {
    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, flags: Int, startId: Int): Int {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel("wake", "Wake word", NotificationManager.IMPORTANCE_LOW))
        val note = Notification.Builder(this, "wake")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Say \"Spectrum\"").build()
        if (Build.VERSION.SDK_INT >= 30) startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        else startForeground(1, note)
        if (!WakeState.running) {
            WakeState.running = true
            Thread { listen() }.start()
        }
        return START_NOT_STICKY
    }

    private fun listen() {
        val spotter = KeywordSpotter(assets, KeywordSpotterConfig(
            modelConfig = OnlineModelConfig(
                transducer = OnlineTransducerModelConfig("kws/encoder.onnx", "kws/decoder.onnx", "kws/joiner.onnx"),
                tokens = "kws/tokens.txt", modelType = "zipformer2"),
            keywordsFile = "kws/keywords.txt"))
        var stream = spotter.createStream()
        var mic: AudioRecord? = null
        val buf = ShortArray(1600)
        while (WakeState.running) {
            if (WakeState.paused) {
                mic?.release(); mic = null
                Thread.sleep(100)
                continue
            }
            val m = mic ?: AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, 32000)
                .also { it.startRecording(); mic = it; stream.release(); stream = spotter.createStream() }
            val n = m.read(buf, 0, buf.size)
            if (n <= 0) { Thread.sleep(50); continue }
            stream.acceptWaveform(FloatArray(n) { buf[it] / 32768f }, 16000)
            while (spotter.isReady(stream)) {
                spotter.decode(stream)
                if (spotter.getResult(stream).keyword.isNotEmpty()) {
                    spotter.reset(stream)
                    WakeState.paused = true
                    WakeState.onWake?.invoke()
                    break
                }
            }
        }
        mic?.release()
        stream.release()
        spotter.release()
    }

    override fun onDestroy() { WakeState.running = false }
}

class WakeModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Wake"

    @ReactMethod
    fun start() {
        WakeState.paused = false
        WakeState.onWake = {
            val map = Arguments.createMap()
            map.putString("type", "wake")
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("speech", map)
        }
        ctx.startForegroundService(Intent(ctx, WakeService::class.java))
    }

    @ReactMethod
    fun stop() { WakeState.running = false; ctx.stopService(Intent(ctx, WakeService::class.java)) }

    @ReactMethod
    fun pause() { WakeState.paused = true }

    @ReactMethod
    fun resume() { WakeState.paused = false }
}
