import {useEffect, useRef, useState} from 'react';
import {DeviceEventEmitter, NativeModules, PermissionsAndroid} from 'react-native';
import * as Haptics from 'expo-haptics';
import {activateKeepAwakeAsync, deactivateKeepAwake} from 'expo-keep-awake';
import RNFS from 'react-native-fs';
import {initLlama, LlamaContext} from 'llama.rn';
import {handleMemory, learn, recall} from './services/memory';
import {runCommand} from './services/commands';

const {Voice, Wake, LiveSpeech} = NativeModules;
const DIR = RNFS.DocumentDirectoryPath;
const BRAIN = 'https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf';
const FILE = `${DIR}/Qwen3.5-0.8B-Q4_K_M.gguf`;
export type Turn = {caller: string; said: string; response: string};
const COMMAND_NOTE = 'Command mode · say “end” to stop';
export type Lang = 'en' | 'hi';
export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

export function useAssistant() {
  const llama = useRef<LlamaContext | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const nameRef = useRef('User');
  const phaseRef = useRef<Phase>('idle');
  const muted = useRef(false);
  const contRef = useRef(false);
  const idleCount = useRef(0);
  const [cont, setCont] = useState(false);
  const langRef = useRef<Lang>('en');
  const [lang, setLangState] = useState<Lang>('en');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [name, setNameState] = useState('User');
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('Tap the orb to speak');
  const [wake, setWake] = useState(false);

  const setPhase = (p: Phase) => {phaseRef.current = p; setPhaseState(p);};
  const finish = (message = 'Tap the orb to speak') => {
    setPhase('idle');
    if (contRef.current) {
      setNote(message.startsWith('Tap') ? COMMAND_NOTE : message);
      setTimeout(() => contRef.current && phaseRef.current === 'idle' && listen(), 450);
      return;
    }
    setNote(message);
    Wake.resume();
  };
  // Command mode: after "Spectrum start" everything you say is handled, with no wake word.
  const startCont = () => {
    contRef.current = true;
    idleCount.current = 0;
    setCont(true);
    activateKeepAwakeAsync();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Wake.pause();
    setHeard('');
    finish();
  };
  const stopCont = (message: string) => {
    contRef.current = false;
    setCont(false);
    deactivateKeepAwake();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    finish(message);
  };
  const toggleLang = () => {
    const next: Lang = langRef.current === 'en' ? 'hi' : 'en';
    langRef.current = next;
    setLangState(next);
    RNFS.writeFile(`${DIR}/lang.txt`, next, 'utf8');
    Voice.warmup(next);
    setNote(next === 'hi' ? 'हिंदी चालू. Tap the orb.' : 'English on. Tap the orb.');
  };
  const setName = (v: string) => {
    nameRef.current = v;
    setNameState(v);
    RNFS.writeFile(`${DIR}/name.txt`, v, 'utf8');
  };

  async function ensureBrain() {
    if (llama.current) return;
    if (!(await RNFS.exists(FILE))) {
      const res = await RNFS.downloadFile({
        fromUrl: BRAIN, toFile: FILE + '.part', progressInterval: 500,
        progress: p => setNote(`Downloading brain ${Math.round((100 * p.bytesWritten) / p.contentLength)}%`),
      }).promise;
      if (res.statusCode !== 200) throw new Error(`Download failed (${res.statusCode})`);
      await RNFS.moveFile(FILE + '.part', FILE);
    }
    setNote('Waking up Qwen…');
    llama.current = await initLlama({model: FILE, n_ctx: 2048, n_threads: 4, n_batch: 256});
  }

  async function think(said: string, speak: (s: string) => void) {
    await ensureBrain();
    setNote('Thinking…');
    const memory = await recall(said, turnsRef.current);
    let out = '';
    let spoken = 0;
    const res = await llama.current.completion(
      {
        messages: [
          {role: 'system', content: `You are Spectrum, a warm, sharp voice assistant for ${nameRef.current}. Now: ${new Date().toString()}. ${langRef.current === 'hi' ? 'Always reply in simple Hindi written in Devanagari script.' : ''} Reply in one or two short plain sentences. Say so if you don't know. Never claim you did an action. ${memory}`},
          ...turnsRef.current.slice(-3).flatMap(t => [{role: 'user', content: t.said}, {role: 'assistant', content: t.response}]),
          {role: 'user', content: said},
        ],
        jinja: true, enable_thinking: false, n_predict: 110, temperature: 0.6,
        stop: ['<|im_end|>', '<|endoftext|>'],
      },
      d => {
        out += d.token;
        setReply(out);
        // Speak each finished sentence without waiting for the whole answer.
        const m = out.slice(spoken).match(/^(.+?[.!?,;:।])\s/s);
        if (m && m[1].split(/\s+/).length >= 4) {
          speak(m[1]);
          spoken += m[0].length;
        }
      },
    );
    speak(out.slice(spoken));
    return res.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }

  async function ask(said: string) {
    if (!said) {
      if (contRef.current && ++idleCount.current >= 4) return stopCont('Command mode ended: no speech heard');
      return finish(contRef.current ? COMMAND_NOTE : 'I heard nothing');
    }
    idleCount.current = 0;
    const t = said.toLowerCase().replace(/[.,!?]/g, '').replace(/^(hey |ok |okay )?spectrum /, '').trim();
    if (/^(start|begin)( command mode| commands| mode)?$/.test(t)) return startCont();
    if (contRef.current && /^(end|stop|exit|quit)( command mode| commands| mode| listening)?$/.test(t)) return stopCont('Command mode ended');
    Wake.pause();
    muted.current = false;
    setPhase('thinking');
    setHeard(said);
    let queue: Promise<unknown> = Promise.resolve();
    const speak = (s: string, l: Lang = langRef.current) => {
      if (s.trim() && !muted.current) queue = Voice.speak(s.trim(), l).catch(() => {});
    };
    try {
      const name = said.match(/^(?:my name is|call me) (\w+)/i);
      if (name) setName(name[1][0].toUpperCase() + name[1].slice(1));
      await learn(said);
      let response = (await handleMemory(said)) ?? (await runCommand(said));
      if (response) {
        if (response.startsWith('✓ ')) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else speak(response, 'en');
      } else response = await think(said, speak);
      turnsRef.current = [...turnsRef.current, {caller: nameRef.current, said, response}];
      setTurns(turnsRef.current);
      setHeard('');
      setReply('');
      await RNFS.writeFile(`${DIR}/history.json`, JSON.stringify(turnsRef.current.slice(-500)), 'utf8');
      setPhase('speaking');
      setNote('Tap the orb to stop');
      await queue;
      finish();
    } catch (e) {
      finish(String(e));
    }
  }

  async function allowMic() {
    const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return ok === PermissionsAndroid.RESULTS.GRANTED;
  }

  async function listen(fromWake = false) {
    if (!(await allowMic())) return setNote('Microphone permission is needed');
    Wake.pause();
    await new Promise(r => setTimeout(r, fromWake ? 150 : 350));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setPhase('listening');
    setHeard('');
    setNote('Listening…');
    LiveSpeech.start(langRef.current === 'hi' ? 'hi-IN' : 'en-IN');
  }

  function press() {
    if (contRef.current) {
      stopCont('Command mode ended');
      if (phaseRef.current === 'listening') LiveSpeech.stop();
      return;
    }
    if (phaseRef.current === 'idle') listen();
    else if (phaseRef.current === 'listening') LiveSpeech.stop();
    else {
      muted.current = true;
      Voice.stop();
    }
  }

  async function toggleWake() {
    if (wake) Wake.stop();
    else {
      if (!(await allowMic())) return;
      await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
      Wake.start();
    }
    setWake(!wake);
  }

  useEffect(() => {
    RNFS.readFile(`${DIR}/history.json`, 'utf8').then(t => {turnsRef.current = JSON.parse(t); setTurns(turnsRef.current);}).catch(() => {});
    RNFS.readFile(`${DIR}/name.txt`, 'utf8').then(v => {nameRef.current = v; setNameState(v);}).catch(() => {});
    RNFS.readFile(`${DIR}/lang.txt`, 'utf8').then(l => {langRef.current = l === 'hi' ? 'hi' : 'en'; setLangState(langRef.current);}).catch(() => {}).then(() => Voice.warmup(langRef.current));
    ensureBrain().then(() => llama.current?.completion({messages: [{role: 'user', content: 'hi'}], n_predict: 1, jinja: true, enable_thinking: false})).then(() => setNote('Tap the orb to speak')).catch(e => setNote(String(e)));
    const sub = DeviceEventEmitter.addListener('speech', e => {
      if (e.type === 'wake') listen(true);
      if (e.type === 'partial') setHeard(e.text);
      if (e.type === 'final') ask(e.text.trim());
      if (e.type === 'error') {
        contRef.current = false;
        setCont(false);
        deactivateKeepAwake();
        finish(e.text);
      }
    });
    return () => sub.remove();
  }, []);

  return {turns, name, setName, phase, heard, reply, note, wake, toggleWake, cont, lang, toggleLang, press, ask};
}
