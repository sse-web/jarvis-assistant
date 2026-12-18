import {useEffect, useRef, useState} from 'react';
import {DeviceEventEmitter, NativeModules, PermissionsAndroid} from 'react-native';
import * as Haptics from 'expo-haptics';
import {activateKeepAwakeAsync, deactivateKeepAwake} from 'expo-keep-awake';
import RNFS from 'react-native-fs';
import {initLlama, LlamaContext} from 'llama.rn';
import {handleMemory, recall, wipeMemory} from './services/memory';
import {runCommand, wipeTasks} from './services/commands';
import {wipeClients} from './services/clients';
import {wipeReminders} from './services/reminders';
import {DEFAULTS, LENGTH, loadSettings, PERSONAS, saveSettings, Settings} from './settings';

const {Voice, Wake, LiveSpeech} = NativeModules;
const DIR = RNFS.DocumentDirectoryPath;
const BRAIN = 'https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf';
const FILE = `${DIR}/Qwen3.5-0.8B-Q4_K_M.gguf`;
const COMMAND_NOTE = 'Command mode · say “end” to stop';
const IDLE_NOTE = 'Tap the orb to speak';
export type Turn = {caller: string; said: string; response: string};
export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';
const count = (s: string) => s.trim().split(/\s+/).length;
const wordSet = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9\u0900-\u097f]+/g) ?? []);

export function useAssistant() {
  const llama = useRef<LlamaContext | null>(null);
  const loadedThreads = useRef(0);
  const turnsRef = useRef<Turn[]>([]);
  const nameRef = useRef('User');
  const setRef = useRef<Settings>(DEFAULTS);
  const phaseRef = useRef<Phase>('idle');
  const muted = useRef(false);
  const contRef = useRef(false);
  const idleCount = useRef(0);
  const askId = useRef(0);
  const bargeOn = useRef(false);
  const spoken = useRef('');
  const pendingReset = useRef(false);
  const awaitingName = useRef(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [name, setNameState] = useState('User');
  const [settings, setSettingsState] = useState<Settings>(DEFAULTS);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState(IDLE_NOTE);
  const [wake, setWake] = useState(false);
  const [cont, setCont] = useState(false);

  const code = () => (setRef.current.lang === 'hi' ? 'hi-IN' : 'en-IN');
  const busy = () => phaseRef.current === 'thinking' || phaseRef.current === 'speaking';
  const setPhase = (p: Phase) => {phaseRef.current = p; setPhaseState(p);};
  const voice = (lang = setRef.current.lang) => {
    const s = setRef.current;
    return {lang, speed: s.speed, threads: s.voiceThreads,
      sid: lang === 'hi' ? (s.female ? 31 : 33) : s.female ? 1 : 9};
  };

  const update = async (patch: Partial<Settings>) => {
    const next = {...setRef.current, ...patch};
    setRef.current = next;
    setSettingsState(next);
    await saveSettings(next);
    if ('qwenThreads' in patch && llama.current) {
      await llama.current.release();
      llama.current = null;
    }
    if ('lang' in patch || 'voiceThreads' in patch) Voice.warmup(voice());
  };

  const setName = (v: string) => {
    nameRef.current = v;
    setNameState(v);
    RNFS.writeFile(`${DIR}/name.txt`, v, 'utf8');
  };

  const finish = (message = IDLE_NOTE) => {
    setPhase('idle');
    bargeOn.current = false;
    if (contRef.current) {
      setNote(message === IDLE_NOTE ? COMMAND_NOTE : message);
      setTimeout(() => contRef.current && phaseRef.current === 'idle' && listen(), 450);
      return;
    }
    LiveSpeech.stop();
    setNote(message);
    Wake.resume();
  };

  // Command mode: after "Spectrum start", everything you say is handled with no wake word.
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
    loadedThreads.current = setRef.current.qwenThreads;
    llama.current = await initLlama({model: FILE, n_ctx: 2048, n_threads: loadedThreads.current, n_batch: 256});
  }

  // Qwen writes, Kokoro speaks the moment a few words are ready.
  async function think(said: string, id: number, speak: (s: string) => void) {
    await ensureBrain();
    const s = setRef.current;
    setNote('Thinking…');
    const memory = await recall(said, turnsRef.current, s.pastChats);
    let out = '';
    let done = 0;
    let first = true;
    const res = await llama.current!.completion(
      {
        messages: [
          {role: 'system', content:
            `You are Spectrum, a personal assistant who talks like a real person: ${PERSONAS[s.persona]}. Use natural contractions and short sentences. ` +
            `You are talking to ${nameRef.current}. Now: ${new Date().toString()}. ` +
            `${s.lang === 'hi' ? 'Always reply in simple Hindi written in Devanagari script. ' : ''}` +
            `Reply in one or two short plain sentences. If you don't know, say so. Never claim you did an action. ${memory}`},
          ...turnsRef.current.slice(-3).flatMap(t => [{role: 'user', content: t.said}, {role: 'assistant', content: t.response}]),
          {role: 'user', content: said},
        ],
        jinja: true, enable_thinking: false, n_predict: LENGTH[s.length], temperature: 0.6,
        stop: ['<|im_end|>', '<|endoftext|>'],
      },
      d => {
        if (id !== askId.current) return;
        out += d.token;
        spoken.current = out;
        setReply(out);
        const rest = out.slice(done);
        const m = rest.match(/^(.+?[.!?,;:\u0964])\s/s);
        if (m && count(m[1]) >= (first ? 3 : 4)) {
          speak(m[1]); done += m[0].length; first = false;
        } else if (/\s$/.test(rest) && count(rest) >= (first ? 7 : 14)) {
          speak(rest); done = out.length; first = false;
        }
      },
    );
    if (id === askId.current) speak(out.slice(done));
    return {text: res.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), partial: out};
  }

  async function say(message: string) {
    setPhase('speaking');
    setNote(message);
    await Voice.speak(message, voice()).catch(() => {});
    finish();
  }

  async function resetAll() {
    Voice.stop();
    await wipeReminders();
    await Promise.all([wipeMemory(), wipeClients(), wipeTasks(),
      ...['history.json', 'name.txt'].map(f => RNFS.unlink(`${DIR}/${f}`).catch(() => {}))]);
    turnsRef.current = [];
    setTurns([]);
    setName('User');
    const personas = ['friendly', 'professional', 'witty'] as const;
    await update({persona: personas[Math.floor(Math.random() * 3)]});
    awaitingName.current = true;
    await say("Hello. I'm brand new. What should I call you?");
  }

  async function clearChat() {
    turnsRef.current = [];
    setTurns([]);
    await RNFS.unlink(`${DIR}/history.json`).catch(() => {});
  }

  async function ask(said: string) {
    if (!said) {
      if (contRef.current && ++idleCount.current >= 4) return stopCont('Command mode ended: no speech heard');
      return finish(contRef.current ? COMMAND_NOTE : 'I heard nothing');
    }
    idleCount.current = 0;
    const id = ++askId.current;
    muted.current = false;
    const t = said.toLowerCase().replace(/[.,!?]/g, '').replace(/^(hey |ok |okay )?spectrum /, '').trim();
    if (/^(start|begin)( command mode| commands| mode)?$/.test(t)) return startCont();
    if (contRef.current && /^(end|stop|exit|quit)( command mode| commands| mode| listening)?$/.test(t)) return stopCont('Command mode ended');
    Wake.pause();
    setHeard(said);
    if (pendingReset.current) {
      pendingReset.current = false;
      return /\bconfirm\b/.test(t) ? resetAll() : say('Okay, I will keep everything.');
    }
    if (awaitingName.current) {
      awaitingName.current = false;
      const n = said.replace(/^(my name is|i am|i'm|call me|it's|it is)\s+/i, '').split(/\s+/).slice(0, 2).join(' ').replace(/[.,!?]/g, '');
      setName(n.replace(/\b\w/g, c => c.toUpperCase()));
      setHeard('');
      return say(`Nice to meet you, ${n}.`);
    }
    if (/^(reset|destroy|wipe|erase) (everything|yourself)|^(start over|new person)$/.test(t)) {
      pendingReset.current = true;
      setHeard('');
      return say('This erases everything I know about you. Say confirm to continue.');
    }
    setPhase('thinking');
    setNote('Thinking…');
    // Keep listening while thinking, so you can interrupt like in a real conversation.
    bargeOn.current = true;
    LiveSpeech.start(code());
    let queue: Promise<unknown> = Promise.resolve();
    const speak = (s: string, l = setRef.current.lang) => {
      if (!s.trim() || muted.current || id !== askId.current) return;
      if (phaseRef.current === 'thinking') {
        setPhase('speaking');
        if (!setRef.current.interrupt) {bargeOn.current = false; LiveSpeech.stop();}
      }
      queue = Voice.speak(s.trim(), voice(l)).catch(() => {});
    };
    const name = said.match(/^(?:my name is|call me) (\w+)/i);
    if (name) setName(name[1][0].toUpperCase() + name[1].slice(1));
    try {
      let response = (await handleMemory(said)) ?? (await runCommand(said));
      let partial = '';
      if (response) {
        if (response.startsWith('✓ ')) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else {spoken.current = response; speak(response, 'en');}
      } else {
        const r = await think(said, id, speak);
        response = r.text;
        partial = r.partial;
      }
      if (id !== askId.current) {
        // Interrupted: keep what was written, but do not say it.
        if (partial) {
          turnsRef.current = [...turnsRef.current, {caller: nameRef.current, said, response: partial.trim() + ' …'}];
          setTurns(turnsRef.current);
        }
        return;
      }
      turnsRef.current = [...turnsRef.current, {caller: nameRef.current, said, response}];
      setTurns(turnsRef.current);
      setHeard('');
      setReply('');
      await RNFS.writeFile(`${DIR}/history.json`, JSON.stringify(turnsRef.current.slice(-500)), 'utf8');
      await queue;
      if (id === askId.current) finish();
    } catch (e) {
      if (id === askId.current) finish(String(e));
    }
  }

  // The user started talking while Spectrum was thinking or speaking.
  function interrupt(text: string) {
    askId.current++;
    muted.current = true;
    Voice.stop();
    llama.current?.stopCompletion();
    bargeOn.current = false;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHeard(text);
    setReply('');
    setPhase('listening');
    setNote('Listening…');
  }

  // Ignore Spectrum's own voice coming back through the microphone.
  function canBarge(text: string) {
    if (phaseRef.current === 'speaking' && !setRef.current.interrupt) return false;
    if (phaseRef.current !== 'speaking') return true;
    const heardWords = [...wordSet(text)];
    const own = wordSet(spoken.current);
    return heardWords.length > 0 && heardWords.filter(w => own.has(w)).length / heardWords.length < 0.5;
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
    LiveSpeech.start(code());
  }

  function press() {
    if (contRef.current) {
      stopCont('Command mode ended');
      return;
    }
    if (phaseRef.current === 'idle') listen();
    else if (phaseRef.current === 'listening') LiveSpeech.stop();
    else {
      askId.current++;
      muted.current = true;
      Voice.stop();
      llama.current?.stopCompletion();
      finish();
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
    loadSettings().then(s => {
      setRef.current = s;
      setSettingsState(s);
      Voice.warmup(voice());
      ensureBrain().then(() => llama.current?.completion({messages: [{role: 'user', content: 'hi'}], n_predict: 1, jinja: true, enable_thinking: false}))
        .then(() => setNote(IDLE_NOTE)).catch(e => setNote(String(e)));
    });
    const sub = DeviceEventEmitter.addListener('speech', e => {
      if (e.type === 'wake') return listen(true);
      const p = phaseRef.current;
      const text = (e.text || '').trim();
      if (e.type === 'partial') {
        if (p === 'listening') setHeard(e.text);
        else if (busy() && bargeOn.current && canBarge(text)) interrupt(text);
      }
      if (e.type === 'final') {
        if (p === 'listening') ask(text);
        else if (busy() && bargeOn.current) {
          if (text && canBarge(text)) {interrupt(text); ask(text);}
          else setTimeout(() => busy() && bargeOn.current && LiveSpeech.start(code()), 300);
        }
      }
      if (e.type === 'error') {
        if (busy()) return;
        contRef.current = false;
        setCont(false);
        deactivateKeepAwake();
        finish(e.text);
      }
    });
    return () => sub.remove();
  }, []);

  return {turns, name, setName, settings, update, phase, heard, reply, note, wake, toggleWake, cont, press, ask, resetAll, clearChat};
}
