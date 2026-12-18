import {NativeModules} from 'react-native';
import RNFS from 'react-native-fs';

const FILE = `${RNFS.DocumentDirectoryPath}/reminders.json`;
export type Item = {id: number; title: string; at: number; daily?: boolean};
export const load = async (): Promise<Item[]> => {
  const all: Item[] = await RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []);
  all.forEach(i => {
    while (i.daily && i.at <= Date.now()) i.at += 86400000;
  });
  return all.filter(i => i.at > Date.now());
};
export const fmt = (t: number) => new Date(t).toLocaleString('en-IN', {weekday: 'short', hour: 'numeric', minute: '2-digit'});

// Returns a spoken reply for reminder commands, or null so that Qwen answers.
export async function handleReminder(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/([ap])\.m\.?/g, '$1m').replace(/[.?!]+$/, '');
  const items = (await load()).filter(i => i.at > Date.now());
  if (/\b(cancel|delete|clear)\b.*\b(reminders|timetable|schedule)\b/.test(t)) {
    items.forEach(i => NativeModules.Reminder.cancel(i.id));
    await RNFS.writeFile(FILE, '[]', 'utf8');
    return '✓ I cleared all your reminders.';
  }
  const wants = /\b(remind me|set (a |an )?(reminder|alarm)|add .* (timetable|schedule)|wake me)/.test(t);
  if (!wants) {
    if (!/\b(my|the) (timetable|schedule|reminders)\b/.test(t)) return null;
    if (!items.length) return 'You have nothing coming up.';
    return items.sort((a, b) => a.at - b.at).map(i => `${i.title}, ${fmt(i.at)}.`).join(' ');
  }
  const rel = t.match(/\bin (\d+) (second|minute|hour)s?\b/);
  const abs = t.match(/\b(?:at|for) (\d{1,2})(?::(\d{2}))? ?(am|pm)?\b/);
  const d = new Date();
  if (rel) {
    const unit = {second: 1000, minute: 60000, hour: 3600000}[rel[2] as 'second' | 'minute' | 'hour'];
    d.setTime(Date.now() + Number(rel[1]) * unit);
  } else if (abs && Number(abs[1]) < 24 && Number(abs[2] || 0) < 60) {
    let h = Number(abs[1]);
    if (abs[3]) h = (h % 12) + (abs[3] === 'pm' ? 12 : 0);
    d.setHours(h, Number(abs[2] || 0), 0, 0);
    if (t.includes('tomorrow')) d.setDate(d.getDate() + 1);
    // Without am or pm, take whichever comes next.
    while (d.getTime() <= Date.now()) d.setHours(d.getHours() + (!abs[3] && h <= 12 ? 12 : 24));
  } else {
    return 'Please say the whole request with a time, like remind me to study at 6 pm.';
  }
  const title = t
    .replace(rel?.[0] ?? abs![0], '')
    .replace(/\b(every ?day|daily)\b/, '')
    .replace(/.*?\b(remind me|reminder|alarm|wake me up|wake me|add)\b/, '')
    .replace(/\b(to my|in my) (timetable|schedule)\b|\b(today|tomorrow)\b/g, '')
    .replace(/^\s*(to|for)\b/, '')
    .trim() || 'Alarm';
  const item = {id: Date.now() % 2000000000, title, at: d.getTime(), daily: /\b(every ?day|daily)\b/.test(t)};
  NativeModules.Reminder.schedule(item.id, title, item.at, item.daily);
  await RNFS.writeFile(FILE, JSON.stringify([...items, item]), 'utf8');
  return `✓ Done. ${title}, ${fmt(item.at)}${item.daily ? ', every day' : ''}.`;
}

const raw = (): Promise<Item[]> => RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []);
export async function removeReminder(id: number) {
  NativeModules.Reminder.cancel(id);
  await RNFS.writeFile(FILE, JSON.stringify((await raw()).filter(i => i.id !== id)), 'utf8');
}
export async function wipeReminders() {
  (await raw()).forEach(i => NativeModules.Reminder.cancel(i.id));
  await RNFS.writeFile(FILE, '[]', 'utf8');
}
