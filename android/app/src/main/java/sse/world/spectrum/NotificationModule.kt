package sse.world.spectrum

import android.app.Notification
import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.facebook.react.bridge.*
import java.util.concurrent.CopyOnWriteArrayList

data class CapturedNote(
    val key: String,
    val app: String,
    val title: String,
    val text: String,
    val time: Long
)

object NotificationStore {
    val items = CopyOnWriteArrayList<CapturedNote>()
    private val trackedApps = mapOf(
        "com.whatsapp" to "WhatsApp",
        "com.whatsapp.w4b" to "WhatsApp Business",
        "com.google.android.gm" to "Gmail",
        "com.google.android.apps.messaging" to "Messages",
        "com.samsung.android.messaging" to "Messages",
        "org.telegram.messenger" to "Telegram",
        "com.instagram.android" to "Instagram",
        "com.discord" to "Discord"
    )

    fun add(sbn: StatusBarNotification) {
        val appName = trackedApps[sbn.packageName] ?: return
        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()

        if (title.isEmpty() && text.isEmpty()) return
        if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

        items.removeAll { it.key == sbn.key }
        items.add(0, CapturedNote(sbn.key, appName, title, text, sbn.postTime))
        while (items.size > 30) items.removeAt(items.size - 1)
    }

    fun remove(key: String) {
        items.removeAll { it.key == key }
    }
}

class SpectrumNotificationService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null) NotificationStore.add(sbn)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn != null) NotificationStore.remove(sbn.key)
    }
}

class NotificationModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Notifications"

    @ReactMethod
    fun isEnabled(promise: Promise) {
        val flat = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners").orEmpty()
        val cn = ComponentName(ctx, SpectrumNotificationService::class.java).flattenToString()
        promise.resolve(flat.contains(cn) || flat.contains(ctx.packageName))
    }

    @ReactMethod
    fun openSettings() {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ctx.startActivity(intent)
    }

    @ReactMethod
    fun getNotifications(promise: Promise) {
        val arr = Arguments.createArray()
        for (n in NotificationStore.items) {
            val map = Arguments.createMap()
            map.putString("app", n.app)
            map.putString("title", n.title)
            map.putString("text", n.text)
            map.putDouble("time", n.time.toDouble())
            arr.pushMap(map)
        }
        promise.resolve(arr)
    }

    @ReactMethod
    fun clearNotifications() {
        NotificationStore.items.clear()
    }
}
