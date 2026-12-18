package sse.world.spectrum

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.telecom.TelecomManager
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File

class CallModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val ui = Handler(Looper.getMainLooper())
    private var monitoring = false
    private var wakeWasPaused = false
    private var callStartTime = 0L
    private var telephonyCallback: TelephonyCallback? = null
    @Suppress("DEPRECATION")
    private var legacyListener: PhoneStateListener? = null

    override fun getName() = "CallManager"

    private fun emit(event: String, path: String? = null) {
        if (!ctx.hasActiveReactInstance()) return
        val map = Arguments.createMap()
        map.putString("state", event)
        if (path != null) map.putString("recordingPath", path)
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("call", map)
    }

    private fun onCallStateChanged(state: Int) {
        when (state) {
            TelephonyManager.CALL_STATE_RINGING -> {
                wakeWasPaused = WakeState.paused
                WakeState.paused = true
                emit("ringing")
            }
            TelephonyManager.CALL_STATE_OFFHOOK -> {
                if (callStartTime == 0L) {
                    wakeWasPaused = WakeState.paused
                    WakeState.paused = true
                    callStartTime = System.currentTimeMillis()
                }
                emit("offhook")
            }
            TelephonyManager.CALL_STATE_IDLE -> {
                val endedAt = System.currentTimeMillis()
                val hadCall = callStartTime > 0L
                val startedAt = callStartTime
                callStartTime = 0L

                // Restore WakeService after a short handoff delay
                ui.postDelayed({
                    if (!wakeWasPaused) WakeState.paused = false
                }, 400)

                emit("idle")

                // Wait 2.5s for the OEM dialer to finish flushing the call recording file
                if (hadCall) {
                    ui.postDelayed({
                        val rec = findLatestRecording(startedAt, endedAt + 15_000L)
                        if (rec != null) emit("recordingFound", rec.absolutePath)
                    }, 2500)
                }
            }
        }
    }

    private fun findLatestRecording(sinceMs: Long, untilMs: Long): File? {
        val root = Environment.getExternalStorageDirectory()
        val folders = listOf(
            "Recordings/Call",
            "Recordings/Call Recordings",
            "Music/Recordings/Call Recordings",
            "MIUI/sound_recorder/call_rec",
            "Call",
            "Record/Call",
            "Sounds/CallRecord"
        )
        val audioExts = setOf("m4a", "mp3", "amr", "aac", "wav", "ogg", "3gp")
        var newest: File? = null

        for (rel in folders) {
            val dir = File(root, rel)
            if (!dir.exists() || !dir.isDirectory) continue
            dir.listFiles()?.forEach { f ->
                if (f.isFile && f.extension.lowercase() in audioExts) {
                    val mod = f.lastModified()
                    if (mod in (sinceMs - 5_000L)..untilMs) {
                        if (newest == null || mod > newest!!.lastModified()) newest = f
                    }
                }
            }
        }
        return newest
    }

    @ReactMethod
    fun startMonitoring(promise: Promise) {
        if (monitoring) {
            promise.resolve(true)
            return
        }
        val granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_PHONE_STATE) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) {
            promise.reject("permission", "READ_PHONE_STATE permission is required.")
            return
        }

        val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
        if (Build.VERSION.SDK_INT >= 31) {
            val cb = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                override fun onCallStateChanged(state: Int) = this@CallModule.onCallStateChanged(state)
            }
            tm.registerTelephonyCallback(ctx.mainExecutor, cb)
            telephonyCallback = cb
        } else {
            @Suppress("DEPRECATION")
            val listener = object : PhoneStateListener() {
                @Deprecated("Deprecated in Java")
                override fun onCallStateChanged(state: Int, phoneNumber: String?) {
                    this@CallModule.onCallStateChanged(state)
                }
            }
            @Suppress("DEPRECATION")
            tm.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
            legacyListener = listener
        }
        monitoring = true
        promise.resolve(true)
    }

    @ReactMethod
    fun stopMonitoring() {
        if (!monitoring) return
        val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
        if (Build.VERSION.SDK_INT >= 31) {
            telephonyCallback?.let { tm.unregisterTelephonyCallback(it) }
            telephonyCallback = null
        } else {
            @Suppress("DEPRECATION")
            legacyListener?.let { tm.listen(it, PhoneStateListener.LISTEN_NONE) }
            legacyListener = null
        }
        monitoring = false
    }

    @ReactMethod
    fun acceptCall(promise: Promise) {
        if (Build.VERSION.SDK_INT < 26) {
            promise.reject("unsupported", "Accepting calls requires Android 8 or higher.")
            return
        }
        val granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ANSWER_PHONE_CALLS) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) {
            promise.reject("permission", "ANSWER_PHONE_CALLS permission is required.")
            return
        }
        try {
            val telecom = ctx.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            @Suppress("DEPRECATION")
            telecom.acceptRingingCall()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("call", e.message, e)
        }
    }

    @ReactMethod
    fun setSpeakerphone(on: Boolean) {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.mode = if (on) AudioManager.MODE_IN_COMMUNICATION else AudioManager.MODE_NORMAL
        @Suppress("DEPRECATION")
        am.isSpeakerphoneOn = on
    }
}
