package sse.world.spectrum

import android.app.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import com.facebook.react.bridge.*

// Alarms are saved as "at|daily|title" so they can be restored after a restart.
object Alarms {
    private fun prefs(c: Context) = c.getSharedPreferences("alarms", Context.MODE_PRIVATE)
    private fun intent(c: Context, id: Int) = PendingIntent.getBroadcast(c, id,
        Intent(c, ReminderReceiver::class.java).putExtra("id", id),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun set(c: Context, id: Int, at: Long, daily: Boolean, title: String) {
        prefs(c).edit().putString("$id", "$at|$daily|$title").apply()
        c.getSystemService(AlarmManager::class.java)
            .setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(c, id))
    }

    fun cancel(c: Context, id: Int) {
        prefs(c).edit().remove("$id").apply()
        c.getSystemService(AlarmManager::class.java).cancel(intent(c, id))
    }

    fun fire(c: Context, id: Int) {
        val (at, daily, title) = prefs(c).getString("$id", null)?.split("|", limit = 3) ?: return
        val manager = c.getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel("alarms", "Alarms", NotificationManager.IMPORTANCE_HIGH)
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        channel.enableVibration(true)
        manager.createNotificationChannel(channel)
        val note = Notification.Builder(c, "alarms")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Spectrum alarm")
            .setContentText(title)
            .setAutoCancel(true)
            .setTimeoutAfter(60000)
            .build()
        note.flags = note.flags or Notification.FLAG_INSISTENT
        manager.notify(id, note)
        if (daily == "true") set(c, id, at.toLong() + AlarmManager.INTERVAL_DAY, true, title)
        else prefs(c).edit().remove("$id").apply()
    }

    fun restore(c: Context) = prefs(c).all.forEach { (id, value) ->
        val (at, daily, title) = (value as String).split("|", limit = 3)
        var next = at.toLong()
        while (daily == "true" && next < System.currentTimeMillis()) next += AlarmManager.INTERVAL_DAY
        set(c, id.toInt(), next, daily == "true", title)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) = Alarms.fire(c, i.getIntExtra("id", 0))
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED) Alarms.restore(c)
    }
}

class ReminderModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "Reminder"

    @ReactMethod
    fun schedule(id: Int, title: String, at: Double, daily: Boolean) =
        Alarms.set(ctx, id, at.toLong(), daily, title)

    @ReactMethod
    fun cancel(id: Int) = Alarms.cancel(ctx, id)
}
