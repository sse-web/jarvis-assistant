package sse.world.spectrum

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import java.util.TimeZone

class CalendarModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "CalendarManager"

    private fun hasPerm(perm: String): Boolean =
        ContextCompat.checkSelfPermission(ctx, perm) == PackageManager.PERMISSION_GRANTED

    private fun getPrimaryCalendarId(): Long? {
        val projection = arrayOf(
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.IS_PRIMARY,
            CalendarContract.Calendars.VISIBLE,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
        )
        val selection = "${CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL} >= ?"
        val selectionArgs = arrayOf(CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR.toString())

        var fallbackId: Long? = null
        ctx.contentResolver.query(
            CalendarContract.Calendars.CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            null
        )?.use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val isPrimary = c.getInt(1) == 1
                val visible = c.getInt(2) == 1
                if (isPrimary && visible) return id
                if (fallbackId == null && visible) fallbackId = id
                if (fallbackId == null) fallbackId = id
            }
        }
        return fallbackId
    }

    @ReactMethod
    fun getEvents(startMs: Double, endMs: Double, promise: Promise) {
        if (!hasPerm(Manifest.permission.READ_CALENDAR)) {
            promise.reject("permission", "Calendar read permission is required.")
            return
        }
        try {
            val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
            ContentUris.appendId(builder, startMs.toLong())
            ContentUris.appendId(builder, endMs.toLong())

            val projection = arrayOf(
                CalendarContract.Instances.EVENT_ID,
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY
            )

            val arr = Arguments.createArray()
            ctx.contentResolver.query(
                builder.build(),
                projection,
                null,
                null,
                "${CalendarContract.Instances.BEGIN} ASC"
            )?.use { c ->
                while (c.moveToNext()) {
                    val map = Arguments.createMap()
                    map.putString("id", c.getLong(0).toString())
                    map.putString("title", c.getString(1) ?: "Untitled")
                    map.putDouble("startMs", c.getLong(2).toDouble())
                    map.putDouble("endMs", c.getLong(3).toDouble())
                    map.putBoolean("allDay", c.getInt(4) == 1)
                    arr.pushMap(map)
                }
            }
            promise.resolve(arr)
        } catch (e: Exception) {
            promise.reject("calendar", e.message, e)
        }
    }

    @ReactMethod
    fun addEvent(title: String, startMs: Double, endMs: Double, promise: Promise) {
        if (!hasPerm(Manifest.permission.WRITE_CALENDAR) || !hasPerm(Manifest.permission.READ_CALENDAR)) {
            promise.reject("permission", "Calendar permission is required.")
            return
        }
        try {
            val calId = getPrimaryCalendarId()
            if (calId == null) {
                promise.reject("no_calendar", "No writable calendar found on this phone.")
                return
            }
            val values = ContentValues().apply {
                put(CalendarContract.Events.CALENDAR_ID, calId)
                put(CalendarContract.Events.TITLE, title)
                put(CalendarContract.Events.DTSTART, startMs.toLong())
                put(CalendarContract.Events.DTEND, endMs.toLong())
                put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().id)
            }
            val uri = ctx.contentResolver.insert(CalendarContract.Events.CONTENT_URI, values)
            val eventId = uri?.lastPathSegment
            if (eventId != null) {
                promise.resolve(eventId)
            } else {
                promise.reject("insert_failed", "Could not add event to calendar.")
            }
        } catch (e: Exception) {
            promise.reject("calendar", e.message, e)
        }
    }

    @ReactMethod
    fun deleteEventByTitle(query: String, startMs: Double, endMs: Double, promise: Promise) {
        if (!hasPerm(Manifest.permission.WRITE_CALENDAR) || !hasPerm(Manifest.permission.READ_CALENDAR)) {
            promise.reject("permission", "Calendar permission is required.")
            return
        }
        try {
            val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
            ContentUris.appendId(builder, startMs.toLong())
            ContentUris.appendId(builder, endMs.toLong())

            val projection = arrayOf(
                CalendarContract.Instances.EVENT_ID,
                CalendarContract.Instances.TITLE
            )

            var targetEventId: Long? = null
            val q = query.lowercase()
            ctx.contentResolver.query(builder.build(), projection, null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val title = c.getString(1)?.lowercase().orEmpty()
                    if (title.contains(q)) {
                        targetEventId = c.getLong(0)
                        break
                    }
                }
            }

            if (targetEventId == null) {
                promise.resolve(false)
                return
            }

            val deleteUri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, targetEventId!!)
            val rows = ctx.contentResolver.delete(deleteUri, null, null)
            promise.resolve(rows > 0)
        } catch (e: Exception) {
            promise.reject("calendar", e.message, e)
        }
    }
}
