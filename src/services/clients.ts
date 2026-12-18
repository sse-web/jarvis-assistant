import RNFS from 'react-native-fs';
import {handleReminder, load} from './reminders';
import {getCalendarEventsForDay} from './schedule';

const FILE = `${RNFS.DocumentDirectoryPath}/clients.json`;
export type Client = {name: string; notes: string[]; last: number};
export const loadClients = (): Promise<Client[]> => RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []);
export const saveClients = (c: Client[]) => RNFS.writeFile(FILE, JSON.stringify(c), 'utf8');
export const wipeClients = () => saveClients([]);
export const daysQuiet = (c: Client) => Math.floor((Date.now() - c.last) / 86400000);
const title = (n: string) => n.trim().replace(/\b\w/g, ch => ch.toUpperCase());
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function addClients(names: string[]) {
  const clients = await loadClients();
  const added = names.map(title).filter(n => n && !clients.some(c => same(c.name, n)));
  await saveClients([...clients, ...added.map(name => ({name, notes: [], last: Date.now()}))]);
  return added;
}

async function freeSlots(day: Date) {
  const [items, events] = await Promise.all([load(), getCalendarEventsForDay(day, false)]);
  return [10, 11, 12, 14, 15, 16, 17].filter(h => {
    const slotStart = new Date(day).setHours(h, 0, 0, 0);
    const slotEnd = slotStart + 3600000;
    if (slotStart <= Date.now()) return false;
    const hasReminder = items.some(i => Math.abs(i.at - slotStart) < 3600000);
    const hasEvent = events.some(e => !e.allDay && e.startMs < slotEnd && e.endMs > slotStart);
    return !hasReminder && !hasEvent;
  });
}
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export async function handleClient(said: string): Promise<string | null> {
  const raw = said.trim().replace(/[.!?]+$/, '');
  const t = raw.toLowerCase().replace(/([ap])\.m\.?/g, '$1m');
  const clients = await loadClients();
  const find = (n: string) => clients.find(c => same(c.name, n));
  let m;
  // "add client Ravi", "add new clients Ravi, Sita and Arjun", "add Ravi as a client"
  m =
    raw.match(/^(?:please )?(?:add|create|register|new)(?: a| an| the)?(?: new)? clients?(?: named| called| name)? (.+)$/i) ??
    raw.match(/^(?:please )?add (.+?) (?:as|to)(?: a| my)?(?: new)? clients?(?: list)?$/i);
  if (m) {
    const names = m[1].split(/\s*(?:,|\band\b)\s*/i);
    const added = await addClients(names);
    return added.length ? `✓ Added ${added.join(', ')}.` : 'They are already clients.';
  }
  if (/^(please )?(add|new|create)\b.*\bclients?\b/i.test(raw)) return 'Say it like this: add client, then the name.';
  if ((m = t.match(/^(?:add )?(?:a )?note (?:for|to) (.+?)(?: that|:|,) (.+)/))) {
    const c = find(m[1]);
    if (!c) return `I don't have a client called ${m[1]}.`;
    c.notes.push(m[2]);
    c.last = Date.now();
    await saveClients(clients);
    return '✓ Note saved.';
  }
  if ((m = t.match(/^(?:i )?contacted (.+)/)) && find(m[1])) {
    find(m[1])!.last = Date.now();
    await saveClients(clients);
    return '✓ Marked as contacted today.';
  }
  if (/quiet clients|who.*gone quiet/.test(t)) {
    const quiet = clients.filter(c => daysQuiet(c) > 30).map(c => c.name);
    return quiet.length ? `Quiet for over a month: ${quiet.join(', ')}.` : 'Nobody has gone quiet.';
  }
  const day = new Date();
  if (t.includes('tomorrow')) day.setDate(day.getDate() + 1);
  if (/free (slots?|time)/.test(t)) {
    const free = await freeSlots(day);
    return free.length ? `You're free at ${free.map(clock).join(', ')}.` : 'There are no free slots.';
  }
  if ((m = t.match(/^book (.+?) (?:(?:today|tomorrow) )?at (\d{1,2}) ?(am|pm)/))) {
    const h = (Number(m[2]) % 12) + (m[3] === 'pm' ? 12 : 0);
    if (!(await freeSlots(day)).includes(h)) return 'That time is not free. Ask me for free slots.';
    return handleReminder(`remind me to call ${m[1]} ${t.includes('tomorrow') ? 'tomorrow ' : ''}at ${m[2]} ${m[3]}`);
  }
  return null;
}
