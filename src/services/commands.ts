import {Linking} from 'react-native';
import RNFS from 'react-native-fs';
import {handleClient} from './clients';
import {handleReminder} from './reminders';

const TASKS = `${RNFS.DocumentDirectoryPath}/tasks.json`;
export const loadTasks = (): Promise<string[]> => RNFS.readFile(TASKS, 'utf8').then(JSON.parse).catch(() => []);
export const wipeTasks = () => RNFS.writeFile(TASKS, '[]', 'utf8');
export const saveTasks = (t: string[]) => RNFS.writeFile(TASKS, JSON.stringify(t), 'utf8');

const APPS: Record<string, string> = {
  youtube: 'https://www.youtube.com', whatsapp: 'whatsapp://send', maps: 'geo:0,0?q=',
  instagram: 'https://www.instagram.com', gmail: 'mailto:', google: 'https://www.google.com',
  spotify: 'https://open.spotify.com', dialer: 'tel:',
};

// Instant commands. Returns null when Qwen should answer instead.
export async function runCommand(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/[.?!]+$/, '').trim();
  const open = t.match(/^(?:please )?open (\w+)$/);
  if (open && APPS[open[1]]) {
    try {
      await Linking.openURL(APPS[open[1]]);
      return `✓ Opening ${open[1]}.`;
    } catch {
      return `I couldn't open ${open[1]}.`;
    }
  }
  const search = t.match(/^(?:search|google)(?: for)? (.+)/);
  if (search) {
    await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(search[1])}`);
    return `✓ Searching for ${search[1]}.`;
  }
  const add = t.match(/^add (?:a )?task (?:to )?(.+)/);
  if (add) {
    await saveTasks([...(await loadTasks()), add[1]]);
    return `✓ Added task: ${add[1]}.`;
  }
  if (/\bmy tasks\b/.test(t)) {
    const tasks = await loadTasks();
    return tasks.length ? `Your tasks: ${tasks.join(', ')}.` : 'You have no tasks.';
  }
  if (/^what('s| is) the time|^what time is it/.test(t)) return `It's ${new Date().toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'})}.`;
  return (await handleClient(said)) ?? handleReminder(said);
}
