import RNFS from 'react-native-fs';
import type {Turn} from '../useAssistant';

const FILE = `${RNFS.DocumentDirectoryPath}/memory.json`;
const STOP = new Set('the and for you what who how can are was this that with have has not but your about from they them tell please would could should'.split(' '));
const load = (): Promise<string[]> => RNFS.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []);
const save = (m: string[]) => RNFS.writeFile(FILE, JSON.stringify(m.slice(-60)), 'utf8');
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(w => !STOP.has(w)));

export async function remember(fact: string) {
  const all = await load();
  if (!all.includes(fact)) await save([...all, fact]);
}

// Quietly keeps personal statements so that Qwen can use them later.
export async function learn(said: string) {
  const t = said.trim().replace(/[.!?]+$/, '');
  if (/^(i (like|love|prefer|hate|study|work|live|am)\b|my .{2,30} (is|are) ).{3,}/i.test(t)) await remember(t);
}

export async function handleMemory(said: string): Promise<string | null> {
  const t = said.toLowerCase().replace(/[.!?]+$/, '').trim();
  let m;
  if ((m = said.match(/^remember(?: that)? (.+)/i))) {
    await remember(m[1].trim());
    return '✓ I will remember that.';
  }
  if (/^what do you (remember|know) about me/.test(t)) {
    const all = await load();
    return all.length ? `Here is what I remember. ${all.slice(-8).join('. ')}.` : 'I do not remember anything yet.';
  }
  if (/^forget everything/.test(t)) {
    await save([]);
    return '✓ Memory cleared.';
  }
  return null;
}

// Facts about the user, plus the past conversations that best match the question.
export async function recall(query: string, turns: Turn[]) {
  const facts = (await load()).slice(-10);
  const q = words(query);
  const hits = turns.slice(0, -2)
    .map((t, i) => {
      const w = words(`${t.said} ${t.response}`);
      return {t, score: [...q].filter(x => w.has(x)).length, i};
    })
    .filter(h => h.score > 0)
    .sort((a, b) => b.score - a.score || b.i - a.i)
    .slice(0, 3);
  let out = '';
  if (facts.length) out += `Facts about the user: ${facts.join('; ')}. `;
  if (hits.length) out += `Related past chats: ${hits.map(h => `"${h.t.said}" -> "${h.t.response.slice(0, 160)}"`).join(' | ')}.`;
  return out;
}
