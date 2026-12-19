import {useEffect, useRef, useState} from 'react';
import {DeviceEventEmitter, NativeModules} from 'react-native';
import * as Haptics from 'expo-haptics';
import {activateKeepAwakeAsync, deactivateKeepAwake} from 'expo-keep-awake';
import RNFS from 'react-native-fs';
import {initLlama, LlamaContext} from 'llama.rn';
import {initCallMonitoring, saveCallNote} from './services/callNotes';
import {handleMemory, recall, wipeMemory} from './services/memory';
import {runCommand, wipeTasks} from './services/commands';
import {wipeClients} from './services/clients';
import {isOnline} from './services/net';
import {getNotificationsContext} from './services/notifications';
import {wipeReminders} from './services/reminders';
import {getLiveWebContext, needsWebSearch} from './services/webSearch';
import {initWhisper, WhisperContext} from 'whisper.rn';
import {LANGS} from './languages';
import {loadPacks, whisperFile} from './services/packs';
import {isGranted, PERMS, PermId} from './services/permissions';
import {DEFAULTS, LENGTH, loadSettings, PERSONAS, saveSettings, Settings} from './settings';

const {Voice, Wake, LiveSpeech, CallManager} = NativeModules;
const DIR = RNFS.DocumentDirectoryPath;
const BRAIN_URLS = [
  'https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf',
  'https://hf-mirror.com/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf',
];
const FILE = `${DIR}/Qwen3.5-0.8B-Q4_K_M.gguf`;
const COMMAND_NOTE = 'Command mode · say “end” to stop';
const IDLE_NOTE = 'Tap the orb to speak';
export type Turn = {caller: string; said: string; response: string};
export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';
export type DownloadState = {label: string; progress: number} | null;
const count = (s: string) => s.trim().split(/\s+/).length;
const wordSet = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9\u0900-\u097f]+/g) ?? []);

export function useAssistant() {
  const llama = useRef<LlamaContext | null>(null);
  const whisper = useRef<{path: string; ctx: WhisperContext} | null>(null);
  const whisperStop = useRef<null | (() => void)>(null);
  const usedWhisper = useRef(false);
  const loadedThreads = useRef(0);
  const turnsRef = useRef<Turn[]>([]);
  const nameRef = useRef('User');
  const setRef = useRef<Settings>(DEFAULTS);
  const phaseRef = useRef<Phase>('idle');
  const muted = useRef(false);
  const contRef = useRef(false);
  const onCall = useRef(false);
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
  const [rms, setRms] = useState(0);
  const [download, setDownload] = useState<DownloadState>(null);

  const code = () => (LANGS[setRef.current.lang] ?? LANGS.en).stt;
  const busy = () => phaseRef.current === 'thinking' || phaseRef.current === 'speaking';
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
    if (p !== 'listening') setRms(0);
  };
  const voice = (lang: string = setRef.current.lang) => {
    const s = setRef.current;
    const L = LANGS[lang] ?? LANGS.en;
    return {lang: L.espeak, speed: s.speed, threads: s.voiceThreads, sid: s.female ? L.female : L.male};
  };

  const downloadVoice = (lang: string) => {
    setDownload({label: `Preparing ${(LANGS[lang] ?? LANGS.en).name} voice…`, progress: 0});
    Voice.warmup(voice(lang));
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
    if ('lang' in patch || 'voiceThreads' in patch) {
      if ('lang' in patch) {
        whisper.current?.ctx.release?.();
        whisper.current = null;
      }
      downloadVoice(next.lang);
    }
    if ('callNotes' in patch) {
      if (patch.callNotes) {
        const ok = await initCallMonitoring();
        if (!ok) {
          const reverted = {...setRef.current, callNotes: false};
          setRef.current = reverted;
          setSettingsState(reverted);
          await saveSettings(reverted);
        }
      } else {
        CallManager?.stopMonitoring?.();
        onCall.current = false;
      }
    }
  };

  const setName = (v: string) => {
    nameRef.current = v;
    setNameState(v);
    RNFS.writeFile(`${DIR}/name.txt`, v, 'utf8');
  };

  const finish = (message = IDLE_NOTE) => {
    setPhase('idle');
    bargeOn.current = false;
    LiveSpeech.stop();
    if (contRef.current) {
      setNote(message === IDLE_NOTE ? COMMAND_NOTE : message);
      setTimeout(() => contRef.current && phaseRef.current === 'idle' && listen(), 450);
      return;
    }
    setNote(message);
    setTimeout(() => {
      if (phaseRef.current === 'idle' && !contRef.current && !onCall.current) Wake.resume();
    }, 250);
  };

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
      if (!(await isOnline(3000))) {
        throw new Error('Connect to internet once to download Qwen brain');
      }
      setDownload({label: 'Downloading Qwen brain…', progress: 0});
      let downloaded = false;
      let lastErr: unknown = null;
      try {
        for (const url of BRAIN_URLS) {
          try {
            const res = await RNFS.downloadFile({
              fromUrl: url,
              toFile: FILE + '.part',
              progressInterval: 300,
              progress: p => {
                const pct = p.contentLength > 0 ? Math.round((100 * p.bytesWritten) / p.contentLength) : 0;
                setDownload({label: 'Downloading Qwen brain…', progress: pct});
                setNote(`Downloading brain ${pct}%`);
              },
            }).promise;
            if (res.statusCode === 200) {
              await RNFS.moveFile(FILE + '.part', FILE);
              downloaded = true;
              break;
            }
            lastErr = new Error(`Download failed (${res.statusCode})`);
          } catch (e) {
            lastErr = e;
          }
        }
        if (!downloaded) {
          throw lastErr || new Error('Could not download Qwen brain. Check internet connection.');
        }
      } finally {
        setDownload(null);
      }
    }
    setNote('Waking up Qwen…');
    loadedThreads.current = setRef.current.qwenThreads;
    llama.current = await initLlama({model: FILE, n_ctx: 2048, n_threads: loadedThreads.current, n_batch: 256});
  }

  async function think(said: string, id: number, speak: (s: string) => void) {
    let extraContext = '';

    if (/\b(notifications?|unread messages?|summarize.*messages?|read.*messages?)\b/i.test(said)) {
      setNote('Checking notifications…');
      const notif = await getNotificationsContext();
      if (notif.directReply) {
        if (id === askId.current) speak(notif.directReply);
        return {text: notif.directReply, partial: notif.directReply};
      }
      if (notif.context) extraContext += notif.context;
    }

    if (setRef.current.webLookups && needsWebSearch(said)) {
      setNote('Checking the web…');
      const web = await getLiveWebContext(said);
      if (web.offline) {
        const msg = "You're offline right now, so I can't check live information.";
        if (id === askId.current) speak(msg);
        return {text: msg, partial: msg};
      }
      if (web.reply) {
        if (id === askId.current) speak(web.reply);
        return {text: web.reply, partial: web.reply};
      }
      if (web.context) extraContext += `\nLive web info (use this to answer accurately): ${web.context}`;
    }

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
          {
            role: 'system',
            content:
              `You are Spectrum, a personal assistant who talks like a real person: ${PERSONAS[s.persona]}. Use natural contractions and short sentences. ` +
              `You are talking to ${nameRef.current}. Now: ${new Date().toString()}. ` +
              `${s.lang !== 'en' ? `Always reply in simple ${LANGS[s.lang]?.name ?? 'English'}${LANGS[s.lang]?.script ?? ''}. ` : ''}` +
              `Reply in one or two short plain sentences. If you don't know, say so. Never claim you did an action. ${memory}${extraContext}`,
          },
          ...turnsRef.current.slice(-3).flatMap(t => [{role: 'user', content: t.said}, {role: 'assistant', content: t.response}]),
          {role: 'user', content: said},
        ],
        jinja: true,
        enable_thinking: false,
        n_predict: LENGTH[s.length],
        temperature: 0.6,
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
          speak(m[1]);
          done += m[0].length;
          first = false;
        } else if (/\s$/.test(rest) && count(rest) >= (first ? 7 : 14)) {
          speak(rest);
          done = out.length;
          first = false;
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
    await Promise.all([
      wipeMemory(),
      wipeClients(),
      wipeTasks(),
      ...['history.json', 'name.txt'].map(f => RNFS.unlink(`${DIR}/${f}`).catch(() => {})),
    ]);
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

  async function ask(said: string, fromVoice = false) {
    if (!said) {
      if (contRef.current && ++idleCount.current >= 4) return stopCont('Command mode ended: no speech heard');
      return finish(contRef.current ? COMMAND_NOTE : 'I heard nothing');
    }
    idleCount.current = 0;
    const id = ++askId.current;
    muted.current = false;
    const t = said.toLowerCase().replace(/[.,!?]/g, '').replace(/^(hey |ok |okay )?spectrum /, '').trim();
    if (/^(start|begin)( command mode| commands| mode)?$/.test(t)) return startCont();
    if (contRef.current && /^(end|stop|exit|quit)( command mode| commands| mode| listening)?$/.test(t)) {
      return stopCont('Command mode ended');
    }
    Wake.pause();
    LiveSpeech.stop();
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

    const blocked = await gate(t);
    if (blocked) {
      setHeard('');
      return say(blocked);
    }

    setPhase('thinking');
    setNote('Thinking…');

    bargeOn.current = fromVoice && setRef.current.interrupt && !usedWhisper.current;
    if (bargeOn.current) {
      setTimeout(() => id === askId.current && bargeOn.current && LiveSpeech.start(code()), 250);
    }

    let queue: Promise<unknown> = Promise.resolve();
    const speak = (s: string, l = setRef.current.lang) => {
      if (!s.trim() || muted.current || id !== askId.current) return;
      if (phaseRef.current === 'thinking') {
        setPhase('speaking');
        if (!setRef.current.interrupt) {
          bargeOn.current = false;
          LiveSpeech.stop();
        }
      }
      queue = Voice.speak(s.trim(), voice(l)).catch(() => {});
    };

    const matchedName = said.match(/^(?:my name is|call me) (\w+)/i);
    if (matchedName) setName(matchedName[1][0].toUpperCase() + matchedName[1].slice(1));

    try {
      let response = (await handleMemory(said)) ?? (await runCommand(said));
      let partial = '';
      if (response) {
        if (response.startsWith('✓ ')) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        else {
          spoken.current = response;
          speak(response, 'en');
        }
      } else {
        const r = await think(said, id, speak);
        response = r.text;
        partial = r.partial;
      }
      if (id !== askId.current) {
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
    } catch (e: any) {
      if (id === askId.current) finish(e?.message || String(e));
    }
  }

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

  function canBarge(text: string) {
    if (!setRef.current.interrupt) return false;
    if (phaseRef.current !== 'speaking') return true;
    const heardWords = [...wordSet(text)];
    const own = wordSet(spoken.current);
    return heardWords.length > 0 && heardWords.filter(w => own.has(w)).length / heardWords.length < 0.5;
  }

  const LOCKED = 'Open Settings, then Permissions, to allow it.';
  async function allowMic() {
    return isGranted('mic');
  }

  // Features stay locked until their permission is granted in Setup.
  async function gate(t: string): Promise<string | null> {
    const lock = (what: string, id: PermId) => `${what} needs ${PERMS.find(p => p.id === id)!.title} access. ${LOCKED}`;
    if (/\b(remind me|set (a |an )?(reminder|alarm)|wake me|add .+ (to|in) (my )?(timetable|schedule))\b/.test(t)) {
      return (await isGranted('notify')) ? null : lock('Reminders and alarms', 'notify');
    }
    if (/\b(calendar|timetable|schedule|free slots?|meeting|event)\b/.test(t) && !(await isGranted('calendar'))) return lock('Your calendar', 'calendar');
    if (/\b(answer|accept|pick up)( the)? call\b|speakerphone/.test(t) && !(await isGranted('phone'))) return lock('Call control', 'phone');
    if (/\b(notifications?|unread messages?|summarize.*messages?|read.*messages?)\b/.test(t) && !(await isGranted('access'))) return lock('Reading notifications', 'access');
    return null;
  }

  async function listenWhisper(path: string) {
    try {
      if (!whisper.current || whisper.current.path !== path) {
        setNote('Loading speech model…');
        whisper.current = {path, ctx: await initWhisper({filePath: path})};
      }
      const {stop, subscribe} = await whisper.current.ctx.transcribeRealtime({
        language: (LANGS[setRef.current.lang] ?? LANGS.en).whisper, realtimeAudioSec: 30, maxThreads: 4,
      });
      let last = '';
      let done = false;
      let timer: any = null;
      whisperStop.current = () => stop();
      setNote('Listening…');
      subscribe(({isCapturing, data, error}: any) => {
        if (data?.result) {
          last = data.result.trim();
          setHeard(last);
          clearTimeout(timer);
          timer = setTimeout(() => stop(), 2500); // about 2.5 seconds of quiet ends the sentence
        }
        if (error) setNote(String(error));
        if (!isCapturing && !done) {
          done = true;
          clearTimeout(timer);
          whisperStop.current = null;
          ask(last, true);
        }
      });
    } catch (e: any) {
      whisperStop.current = null;
      finish(e?.message || String(e));
    }
  }

  async function listen(fromWake = false) {
    if (!(await allowMic())) return setNote(`Listening needs Microphone access. ${LOCKED}`);
    Wake.pause();
    await new Promise(r => setTimeout(r, fromWake ? 200 : 350));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setPhase('listening');
    setHeard('');
    setNote('Listening…');
    usedWhisper.current = false;
    if (setRef.current.lang !== 'en') {
      const file = await whisperFile();
      if (file) {
        usedWhisper.current = true;
        return listenWhisper(file);
      }
    }
    LiveSpeech.start(code());
  }

  function press() {
    if (contRef.current) {
      stopCont('Command mode ended');
      return;
    }
    if (phaseRef.current === 'idle') listen();
    else if (phaseRef.current === 'listening') (whisperStop.current ? whisperStop.current() : LiveSpeech.stop());
    else {
      askId.current++;
      muted.current = true;
      Voice.stop();
      llama.current?.stopCompletion();
      finish();
    }
  }

  async function toggleWake() {
    if (wake) {
      Wake.stop();
      setWake(false);
    } else {
      if (!(await allowMic())) return setNote(`The wake word needs Microphone access. ${LOCKED}`);
      if (!(await isGranted('notify'))) return setNote(`The wake word needs Notifications access. ${LOCKED}`);
      Wake.start();
      setWake(true);
    }
  }

  useEffect(() => {
    Wake.isRunning?.().then((on: boolean) => setWake(!!on)).catch(() => {});
    RNFS.readFile(`${DIR}/history.json`, 'utf8').then(t => {turnsRef.current = JSON.parse(t); setTurns(turnsRef.current);}).catch(() => {});
    RNFS.readFile(`${DIR}/name.txt`, 'utf8').then(v => {nameRef.current = v; setNameState(v);}).catch(() => {});
    loadSettings().then(s => {
      setRef.current = s;
      setSettingsState(s);
      isGranted('phone').then(ok => ok && s.callNotes && initCallMonitoring());
      Voice.warmup(voice(s.lang));
      ensureBrain()
        .then(() => llama.current?.completion({messages: [{role: 'user', content: 'hi'}], n_predict: 1, jinja: true, enable_thinking: false}))
        .then(() => setNote(IDLE_NOTE))
        .catch((e: any) => setNote(e?.message || String(e)));
    });

    const voiceSub = DeviceEventEmitter.addListener('voiceStatus', e => {
      const langLabel = Object.values(LANGS).find(l => l.espeak === e.lang)?.name ?? 'English';
      if (e.status === 'extracting') {
        setDownload({label: `Preparing ${langLabel} voice package…`, progress: e.progress ?? 0});
      } else if (e.status === 'loading') {
        setDownload({label: `Loading ${langLabel} voice…`, progress: e.progress ?? 95});
      } else if (e.status === 'ready' || e.status === 'error') {
        setDownload(null);
      }
    });

    const sub = DeviceEventEmitter.addListener('speech', e => {
      if (e.type === 'wake') return listen(true);
      if (e.type === 'rms' && phaseRef.current === 'listening') {
        setRms(Math.max(0, Math.min(1, ((e.rms ?? 0) + 2) / 12)));
        return;
      }
      const p = phaseRef.current;
      const text = (e.text || '').trim();
      if (e.type === 'partial') {
        if (p === 'listening') setHeard(e.text);
        else if (busy() && bargeOn.current && canBarge(text)) interrupt(text);
      }
      if (e.type === 'final') {
        if (p === 'listening') ask(text, true);
        else if (busy() && bargeOn.current) {
          if (text && canBarge(text)) {
            interrupt(text);
            ask(text, true);
          } else if (!text) {
            const activeId = askId.current;
            setTimeout(() => {
              if (askId.current === activeId && busy() && bargeOn.current) {
                LiveSpeech.start(code());
              }
            }, 300);
          }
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

    const callSub = DeviceEventEmitter.addListener('call', async e => {
      if (e.state === 'ringing') {
        onCall.current = true;
        Voice.stop();
        LiveSpeech.stop();
        setNote('Incoming call…');
      } else if (e.state === 'offhook') {
        onCall.current = true;
        setNote('On call · mic paused');
      } else if (e.state === 'idle') {
        onCall.current = false;
        setNote(IDLE_NOTE);
      } else if (e.state === 'recordingFound' && e.recordingPath) {
        await saveCallNote({
          id: String(Date.now()),
          date: new Date().toLocaleString('en-IN'),
          source: 'recording',
          recordingPath: e.recordingPath,
          transcript: '',
          summary: `Call recording saved: ${e.recordingPath.split('/').pop()}`,
        });
        setNote('Call recording detected & saved to notes');
      }
    });

    return () => {
      voiceSub.remove();
      sub.remove();
      callSub.remove();
    };
  }, []);

  return {
    turns,
    name,
    setName,
    settings,
    update,
    phase,
    heard,
    reply,
    note,
    wake,
    toggleWake,
    cont,
    rms,
    download,
    downloadVoice,
    press,
    ask,
    resetAll,
    clearChat,
  };
}
