import RNFS from 'react-native-fs';
import {handleReminder, load} from './reminders';

const FILE = `${RNFS.DocumentDirectoryPath}/clients.json`;
export type Client = {name: string; notes: string[]; last: number};
export const loadClients = (): Promise<Client[]> => RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []);
const save = (c: Client[]) => RNFS.writeFile(FILE, JSON.stringify(c), 'utf8');
export const daysQuiet = (c: Client) => Math.floor((Date.now() - c.last) / 86400000);

async function freeSlots(day: Date) {
  const items = await load();
  return [10, 11, 12, 14, 15, 16, 17].filter(h => {
    const at = new Date(day).setHours(h, 0, 0, 0);
    return at > Date.now() && !items.some(i => Math.abs(i.at - at) < 3600000);
  });
}
const clock = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export async function handleClient(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/([ap])\.m\.?/g, '$1m').replace(/[.?!]+$/, '');
  const clients = await loadClients();
  const find = (n: string) => clients.find(c => c.name === n.trim());
  let m;
  if ((m = t.match(/^add (?:a )?client (.+)/))) {
    if (find(m[1])) return `${m[1]} is already a client.`;
    await save([...clients, {name: m[1], notes: [], last: Date.now()}]);
    return `✓ Added ${m[1]}.`;
  }
  if ((m = t.match(/^(?:add )?(?:a )?note (?:for|to) (.+?)(?: that|:|,) (.+)/))) {
    const c = find(m[1]);
    if (!c) return `I don't have a client called ${m[1]}.`;
    c.notes.push(m[2]);
    c.last = Date.now();
    await save(clients);
    return '✓ Note saved.';
  }
  if ((m = t.match(/^(?:i )?contacted (.+)/)) && find(m[1])) {
    find(m[1])!.last = Date.now();
    await save(clients);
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
