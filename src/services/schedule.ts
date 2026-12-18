import RNFS from 'react-native-fs';

const SCHEDULE_FILE = `${RNFS.DocumentDirectoryPath}/schedule.json`;

export type ScheduleEvent = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  hour: number; // 0-23
  minute: number; // 0-59
};

export const loadSchedule = (): Promise<ScheduleEvent[]> =>
  RNFS.readFile(SCHEDULE_FILE, 'utf8').then(JSON.parse).catch(() => []);

export const saveSchedule = (events: ScheduleEvent[]) =>
  RNFS.writeFile(SCHEDULE_FILE, JSON.stringify(events), 'utf8');

export const wipeSchedule = () => RNFS.writeFile(SCHEDULE_FILE, '[]', 'utf8');

function dateKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  const min = minute ? `:${String(minute).padStart(2, '0')}` : '';
  return `${h12}${min} ${suffix}`;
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

function getFreeSlots(events: ScheduleEvent[]): string {
  const busyHours = new Set(events.map(e => e.hour));
  const free: number[] = [];
  for (let h = 9; h <= 20; h++) {
    if (!busyHours.has(h)) free.push(h);
  }
  if (!free.length) return 'You have no free slots between 9 AM and 9 PM.';

  // Group consecutive free hours into ranges
  const ranges: string[] = [];
  let start = free[0];
  let prev = free[0];
  for (let i = 1; i <= free.length; i++) {
    const cur = free[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(`${formatTime(start, 0)} to ${formatTime(prev + 1, 0)}`);
      start = cur;
      prev = cur;
    }
  }
  return `Free slots: ${ranges.join(', ')}.`;
}

export async function handleSchedule(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/[.?!]+$/, '').trim();

  // Add event: "schedule physics revision tomorrow at 6 pm" / "add event meeting at 4:30 pm"
  const addMatch = t.match(
    /^(?:schedule|add (?:an? )?(?:event|meeting|class)|add to (?:my )?timetable)\s+(.+?)\s+(?:(today|tomorrow)\s+)?at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)$/i,
  );
  if (addMatch) {
    const title = addMatch[1].replace(/\b(today|tomorrow)\b/gi, '').trim();
    const isTomorrow = addMatch[2] === 'tomorrow' || /\btomorrow\b/.test(t);
    const parsed = parseTime(addMatch[3]);
    if (!title || !parsed) return "I couldn't understand the time for that event.";

    const targetDate = dateKey(isTomorrow ? 1 : 0);
    const events = await loadSchedule();
    events.push({
      id: String(Date.now()),
      title: title.charAt(0).toUpperCase() + title.slice(1),
      date: targetDate,
      hour: parsed.hour,
      minute: parsed.minute,
    });
    events.sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour || a.minute - b.minute);
    await saveSchedule(events);
    return `✓ Scheduled ${title} for ${isTomorrow ? 'tomorrow' : 'today'} at ${formatTime(parsed.hour, parsed.minute)}.`;
  }

  // Cancel / remove event
  const delMatch = t.match(/^(?:cancel|remove|delete) (?:event|meeting|class) (.+)$/);
  if (delMatch) {
    const q = delMatch[1].trim();
    const events = await loadSchedule();
    const next = events.filter(e => !e.title.toLowerCase().includes(q));
    if (next.length === events.length) return `I couldn't find any scheduled event matching ${q}.`;
    await saveSchedule(next);
    return `✓ Removed event matching ${q}.`;
  }

  // Free slots
  if (/\bfree slots?\b/.test(t)) {
    const isTomorrow = /\btomorrow\b/.test(t);
    const targetDate = dateKey(isTomorrow ? 1 : 0);
    const events = (await loadSchedule()).filter(e => e.date === targetDate);
    return `${isTomorrow ? 'Tomorrow' : 'Today'} — ${getFreeSlots(events)}`;
  }

  // View timetable / schedule
  if (/\b(timetable|schedule|my events|my meetings)\b/.test(t)) {
    const isTomorrow = /\btomorrow\b/.test(t);
    const targetDate = dateKey(isTomorrow ? 1 : 0);
    const events = (await loadSchedule()).filter(e => e.date === targetDate);
    const label = isTomorrow ? 'tomorrow' : 'today';
    if (!events.length) return `Your schedule is completely free ${label}.`;
    const list = events.map(e => `${formatTime(e.hour, e.minute)} ${e.title}`).join(', ');
    return `Your schedule for ${label}: ${list}.`;
  }

  return null;
}
