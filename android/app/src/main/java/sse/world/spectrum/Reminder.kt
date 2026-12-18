package sse.world.spectrum

import android.app.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.facebook.react.bridge.*

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val manager = c.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("reminders", "Reminders", NotificationManager.IMPORTANCE_HIGH))
        manager.notify(i.getIntExtra("id", 0), Notification.Builder(c, "reminders")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Spectrum reminder")
            .setContentText(i.getStringExtra("title"))
            .setAutoCancel(true).build())
    }
}

class ReminderModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Reminder"
    private val alarms get() = ctx.getSystemService(AlarmManager::class.java)
    private fun intent(id: Int, title: String) = PendingIntent.getBroadcast(ctx, id,
        Intent(ctx, ReminderReceiver::class.java).putExtra("id", id).putExtra("title", title),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    @ReactMethod
    fun schedule(id: Int, title: String, at: Double) =
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toLong(), intent(id, title))

    @ReactMethod
    fun cancel(id: Int) = alarms.cancel(intent(id, ""))
}
