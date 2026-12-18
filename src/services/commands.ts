import {Linking} from 'react-native';
import RNFS from 'react-native-fs';
import {acceptIncomingCall, toggleSpeakerphoneNotes} from './callNotes';
import {handleClient} from './clients';
import {clearStoredNotifications} from './notifications';
import {handleReminder} from './reminders';
import {handleSchedule} from './schedule';

const TASKS = `${RNFS.DocumentDirectoryPath}/tasks.json`;
export const loadTasks = (): Promise<string[]> => RNFS.readFile(TASKS, 'utf8').then(JSON.parse).catch(() => []);
export const wipeTasks = () => RNFS.writeFile(TASKS, '[]', 'utf8');
export const saveTasks = (t: string[]) => RNFS.writeFile(TASKS, JSON.stringify(t), 'utf8');

const APPS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  whatsapp: 'whatsapp://send',
  maps: 'geo:0,0?q=',
  'google maps': 'geo:0,0?q=',
  instagram: 'https://www.instagram.com',
  gmail: 'mailto:',
  google: 'https://www.google.com',
  spotify: 'https://open.spotify.com',
  dialer: 'tel:',
  phone: 'tel:',
  'play store': 'market://details?id=',
};

// Instant commands. Returns null when Qwen should answer instead.
export async function runCommand(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/[.?!]+$/, '').trim();

  // Notifications
  if (/^clear (?:my )?notifications$/.test(t)) {
    return clearStoredNotifications();
  }

  // Call commands
  if (/^(?:answer|accept|pick up)(?: the)? call$/.test(t)) {
    return acceptIncomingCall();
  }
  if (/^(?:turn on|enable) speakerphone$/.test(t)) {
    toggleSpeakerphoneNotes(true);
    return '✓ Speakerphone turned on.';
  }
  if (/^(?:turn off|disable) speakerphone$/.test(t)) {
    toggleSpeakerphoneNotes(false);
    return '✓ Speakerphone turned off.';
  }
  const dial = t.match(/^call (\+?[\d\s-]{7,15})$/);
  if (dial) {
    const num = dial[1].replace(/[\s-]/g, '');
    try {
      await Linking.openURL(`tel:${num}`);
      return `✓ Dialing ${num}.`;
    } catch {
      return `I couldn't dial ${num}.`;
    }
  }

  // Open app (supports multi-word names)
  const open = t.match(/^(?:please )?open (.+)$/);
  if (open && APPS[open[1]]) {
    try {
      await Linking.openURL(APPS[open[1]]);
      return `✓ Opening ${open[1]}.`;
    } catch {
      return `I couldn't open ${open[1]}.`;
    }
  }

  // Web search
  const search = t.match(/^(?:search|google)(?: for)? (.+)/);
  if (search) {
    try {
      await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(search[1])}`);
      return `✓ Searching for ${search[1]}.`;
    } catch {
      return `I couldn't search for ${search[1]}.`;
    }
  }

  // Tasks: add, complete/delete, list
  const add = t.match(/^add (?:a )?task (?:to )?(.+)/);
  if (add) {
    await saveTasks([...(await loadTasks()), add[1]]);
    return `✓ Added task: ${add[1]}.`;
  }
  const done = t.match(/^(?:complete|finish|remove|delete) task (.+)/);
  if (done) {
    const tasks = await loadTasks();
    const q = done[1];
    const next = tasks.filter(item => !item.toLowerCase().includes(q));
    if (next.length === tasks.length) return `I couldn't find a task matching ${q}.`;
    await saveTasks(next);
    return `✓ Removed task matching ${q}.`;
  }
  if (/\bmy tasks\b/.test(t)) {
    const tasks = await loadTasks();
    return tasks.length ? `Your tasks: ${tasks.join(', ')}.` : 'You have no tasks.';
  }

  if (/^what('s| is) the time|^what time is it/.test(t)) {
    return `It's ${new Date().toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'})}.`;
  }

  return (await handleSchedule(said)) ?? (await handleClient(said)) ?? handleReminder(said);
}
