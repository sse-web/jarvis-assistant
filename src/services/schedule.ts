import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {Item, load as loadReminders} from './reminders';

const {CalendarManager} = NativeModules;

export type CalendarEvent = {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
  allDay: boolean;
};

async function ensureCalendarPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const res = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_CALENDAR,
    PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR,
  ]);
  return (
    res[PermissionsAndroid.PERMISSIONS.READ_CALENDAR] === PermissionsAndroid.RESULTS.GRANTED &&
    res[PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR] === PermissionsAndroid.RESULTS.GRANTED
  );
}

function dayBoundsForDate(day: Date): {start: number; end: number} {
  const s = new Date(day);
  s.setHours(0, 0, 0, 0);
  const e = new Date(s);
  e.setHours(23, 59, 59, 999);
  return {start: s.getTime(), end: e.getTime()};
}

function dayBounds(offsetDays = 0): {start: number; end: number} {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return dayBoundsForDate(d);
}

export async function getCalendarEventsForDay(day: Date, requestPerm = false): Promise<CalendarEvent[]> {
  if (Platform.OS !== 'android' || !CalendarManager?.getEvents) return [];
  const hasPerm = requestPerm
    ? await ensureCalendarPermission()
    : await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALENDAR).catch(() => false);
  if (!hasPerm) return [];
  const {start, end} = dayBoundsForDate(day);
  return CalendarManager.getEvents(start, end).catch(() => []);
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'});
}

function formatHour(hour: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${h12} ${suffix}`;
}

function parseTime(raw: string): {hour: number; minute: number} | null {
  const m = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  const meridiem = m[3]?.toLowerCase();

  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return {hour, minute};
}

function getFreeSlots(events: CalendarEvent[], reminders: Item[]): string {
  const busyHours = new Set<number>();
  for (const ev of events) {
    if (ev.allDay) continue;
    const startH = new Date(ev.startMs).getHours();
    const endD = new Date(ev.endMs);
    const endH = endD.getHours() + (endD.getMinutes() > 0 ? 1 : 0);
    for (let h = startH; h < Math.max(startH + 1, endH); h++) {
      busyHours.add(h);
    }
  }
  for (const r of reminders) {
    busyHours.add(new Date(r.at).getHours());
  }

  const free: number[] = [];
  for (let h = 9; h <= 20; h++) {
    if (!busyHours.has(h)) free.push(h);
  }
  if (!free.length) return 'You have no free slots between 9 AM and 9 PM.';

  const ranges: string[] = [];
  let start = free[0];
  let prev = free[0];
  for (let i = 1; i <= free.length; i++) {
    const cur = free[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(`${formatHour(start)} to ${formatHour(prev + 1)}`);
      start = cur;
      prev = cur;
    }
  }
  return `Free slots: ${ranges.join(', ')}.`;
}

export async function handleSchedule(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/([ap])\.m\.?/g, '$1m').replace(/[.?!]+$/, '').trim();

  // Let handleReminder process reminder/alarm/timetable-add phrases
  if (/\b(remind me|set (?:a |an )?(?:reminder|alarm)|add .+ (?:to|in) (?:my )?(?:timetable|schedule)|wake me)\b/i.test(t)) {
    return null;
  }

  // Add calendar event: "schedule physics revision tomorrow at 6 pm" / "add meeting at 4:30 pm"
  const addMatch = t.match(
    /^(?:schedule|add (?:an? )?(?:event|meeting|class)|add to (?:my )?(?:timetable|calendar))\s+(.+?)\s+(?:(today|tomorrow)\s+)?at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)$/i,
  );
  if (addMatch) {
    if (!(await ensureCalendarPermission())) return 'Calendar permission is needed to add events.';
    const title = addMatch[1].replace(/\b(today|tomorrow)\b/gi, '').trim();
    const isTomorrow = addMatch[2] === 'tomorrow' || /\btomorrow\b/.test(t);
    const parsed = parseTime(addMatch[3]);
    if (!title || !parsed) return "I couldn't understand the time for that event.";

    const start = new Date();
    if (isTomorrow) start.setDate(start.getDate() + 1);
    start.setHours(parsed.hour, parsed.minute, 0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    try {
      const niceTitle = title.charAt(0).toUpperCase() + title.slice(1);
      await CalendarManager.addEvent(niceTitle, start.getTime(), end.getTime());
      return `✓ Added ${niceTitle} to your calendar for ${isTomorrow ? 'tomorrow' : 'today'} at ${formatTime(start.getTime())}.`;
    } catch (e: any) {
      return e?.message || "I couldn't add that event to your calendar.";
    }
  }

  // Cancel / remove event
  const delMatch = t.match(/^(?:cancel|remove|delete) (?:event|meeting|class) (.+)$/);
  if (delMatch) {
    if (!(await ensureCalendarPermission())) return 'Calendar permission is needed to delete events.';
    const q = delMatch[1].trim();
    const now = Date.now();
    const nextMonth = now + 30 * 24 * 60 * 60 * 1000;
    try {
      const deleted: boolean = await CalendarManager.deleteEventByTitle(q, now - 24 * 60 * 60 * 1000, nextMonth);
      return deleted ? `✓ Removed event matching ${q} from your calendar.` : `I couldn't find any upcoming event matching ${q}.`;
    } catch (e: any) {
      return e?.message || "I couldn't remove that event.";
    }
  }

  // Free slots (combines Android calendar + Spectrum reminders)
  if (/\bfree slots?\b/.test(t)) {
    const isTomorrow = /\btomorrow\b/.test(t);
    const day = new Date();
    if (isTomorrow) day.setDate(day.getDate() + 1);
    const {start, end} = dayBounds(isTomorrow ? 1 : 0);
    const [events, allReminders] = await Promise.all([
      getCalendarEventsForDay(day, true),
      loadReminders(),
    ]);
    const dayReminders = allReminders.filter(r => r.at >= start && r.at <= end);
    return `${isTomorrow ? 'Tomorrow' : 'Today'} — ${getFreeSlots(events, dayReminders)}`;
  }

  // View timetable / schedule / calendar (only matches questions or view requests)
  const isViewQuery =
    /^(?:what(?:'s| is)|show|check|read|list|view|tell me)\b.*\b(timetable|schedule|calendar|events|meetings)\b/i.test(t) ||
    /^(?:my )?(timetable|schedule|calendar)(?:\s+(?:today|tomorrow))?$/i.test(t);

  if (isViewQuery) {
    const isTomorrow = /\btomorrow\b/.test(t);
    const day = new Date();
    if (isTomorrow) day.setDate(day.getDate() + 1);
    const {start, end} = dayBounds(isTomorrow ? 1 : 0);
    const label = isTomorrow ? 'tomorrow' : 'today';

    const [events, allReminders] = await Promise.all([
      getCalendarEventsForDay(day, true),
      loadReminders(),
    ]);
    const dayReminders = allReminders.filter(r => r.at >= start && r.at <= end);

    const combined = [
      ...events.map(e => ({
        at: e.startMs,
        text: e.allDay ? `${e.title} (all day)` : `${formatTime(e.startMs)} ${e.title}`,
      })),
      ...dayReminders.map(r => ({
        at: r.at,
        text: `${formatTime(r.at)} ${r.title}`,
      })),
    ].sort((a, b) => a.at - b.at);

    if (!combined.length) return `Your schedule is completely free ${label}.`;
    return `Your schedule for ${label}: ${combined.map(x => x.text).join(', ')}.`;
  }

  return null;
}
