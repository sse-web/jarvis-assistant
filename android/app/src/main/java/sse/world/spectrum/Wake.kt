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
            NotificationChannel("wake", "Wake word", NotificationManager.IMPORTANCE_LOW)
        )
        val note = Notification.Builder(this, "wake")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Say \"Spectrum\"")
            .build()
        if (Build.VERSION.SDK_INT >= 30) {
            startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(1, note)
        }
        if (!WakeState.running) {
            WakeState.running = true
            Thread { listen() }.start()
        }
        return START_NOT_STICKY
    }

    private fun releaseMic(mic: AudioRecord?) {
        try {
            if (mic?.recordingState == AudioRecord.RECORDSTATE_RECORDING) mic.stop()
        } catch (_: Exception) {}
        try {
            mic?.release()
        } catch (_: Exception) {}
    }

    private fun openMic(): AudioRecord? {
        return try {
            val minBuf = AudioRecord.getMinBufferSize(
                16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
            )
            val rec = AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                16000,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                maxOf(minBuf * 2, 32000)
            )
            if (rec.state != AudioRecord.STATE_INITIALIZED) {
                rec.release()
                null
            } else {
                rec.startRecording()
                rec
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun listen() {
        val spotter = try {
            KeywordSpotter(
                assets,
                KeywordSpotterConfig(
                    modelConfig = OnlineModelConfig(
                        transducer = OnlineTransducerModelConfig(
                            "kws/encoder.onnx", "kws/decoder.onnx", "kws/joiner.onnx"
                        ),
                        tokens = "kws/tokens.txt",
                        modelType = "zipformer2"
                    ),
                    keywordsFile = "kws/keywords.txt"
                )
            )
        } catch (_: Throwable) {
            WakeState.running = false
            return
        }

        var stream = spotter.createStream()
        var mic: AudioRecord? = null
        val buf = ShortArray(1600)

        try {
            while (WakeState.running) {
                if (WakeState.paused) {
                    if (mic != null) {
                        releaseMic(mic)
                        mic = null
                    }
                    Thread.sleep(80)
                    continue
                }

                val m = mic ?: openMic()?.also {
                    mic = it
                    stream.release()
                    stream = spotter.createStream()
                }
                if (m == null) {
                    Thread.sleep(300)
                    continue
                }

                val n = try {
                    m.read(buf, 0, buf.size)
                } catch (_: Exception) {
                    -1
                }
                if (n <= 0) {
                    releaseMic(mic)
                    mic = null
                    Thread.sleep(150)
                    continue
                }

                stream.acceptWaveform(FloatArray(n) { buf[it] / 32768f }, 16000)
                while (spotter.isReady(stream)) {
                    spotter.decode(stream)
                    if (spotter.getResult(stream).keyword.isNotEmpty()) {
                        spotter.reset(stream)
                        WakeState.paused = true
                        // Release mic BEFORE notifying JS so SpeechRecognizer gets a clean handoff
                        releaseMic(mic)
                        mic = null
                        WakeState.onWake?.invoke()
                        break
                    }
                }
            }
        } finally {
            releaseMic(mic)
            stream.release()
            spotter.release()
        }
    }

    override fun onDestroy() {
        WakeState.running = false
    }
}

class WakeModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Wake"

    @ReactMethod
    fun start() {
        WakeState.paused = false
        WakeState.onWake = {
            if (ctx.hasActiveReactInstance()) {
                val map = Arguments.createMap()
                map.putString("type", "wake")
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("speech", map)
            }
        }
        ctx.startForegroundService(Intent(ctx, WakeService::class.java))
    }

    @ReactMethod
    fun stop() {
        WakeState.running = false
        ctx.stopService(Intent(ctx, WakeService::class.java))
    }

    @ReactMethod
    fun pause() {
        WakeState.paused = true
    }

    @ReactMethod
    fun resume() {
        WakeState.paused = false
    }

    @ReactMethod
    fun isRunning(promise: Promise) {
        promise.resolve(WakeState.running)
    }
}
