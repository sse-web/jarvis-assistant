import React, {useEffect, useRef, useState} from 'react';
import {DeviceEventEmitter, NativeModules, PermissionsAndroid, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput} from 'react-native';
import RNFS from 'react-native-fs';
import {initWhisper, WhisperContext} from 'whisper.rn';
import {handleReminder} from './reminders';
import {initLlama, LlamaContext} from 'llama.rn';

const HF = 'https://huggingface.co';
const EARS = `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin`;
const BRAIN = `${HF}/unsloth/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf`;
const DIR = RNFS.DocumentDirectoryPath;
const HISTORY = `${DIR}/history.json`;
type Turn = {caller: string; said: string; response: string};

export default function App() {
  const whisper = useRef<WhisperContext | null>(null);
  const llama = useRef<LlamaContext | null>(null);
  const stopRef = useRef<null | (() => void)>(null);
  const turnsRef = useRef<Turn[]>([]);
  const nameRef = useRef('User');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [name, setName] = useState('User');
  const [live, setLive] = useState(true);
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState('Tap Speak');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);

  const [wake, setWake] = useState(false);

  async function toggleWake() {
    if (wake) {
      NativeModules.Wake.stop();
      setWake(false);
      return;
    }
    const mic = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
    if (mic === PermissionsAndroid.RESULTS.GRANTED) {
      NativeModules.Wake.start();
      setWake(true);
    }
  }

  async function onWake() {
    setListening(true);
    setStatus('Listening…');
    stopRef.current = () => NativeModules.LiveSpeech.stop();
    await NativeModules.Voice.speak('Yes?').catch(() => {});
    NativeModules.LiveSpeech.start();
  }

  async function model(url: string) {
    const path = `${DIR}/${url.split('/').pop()}`;
    if (!(await RNFS.exists(path))) {
      const res = await RNFS.downloadFile({
        fromUrl: url,
        toFile: path + '.part',
        progressInterval: 500,
        progress: p => setStatus(`Downloading model ${Math.round((100 * p.bytesWritten) / p.contentLength)}%`),
      }).promise;
      if (res.statusCode !== 200) throw new Error(`Download failed (${res.statusCode})`);
      await RNFS.moveFile(path + '.part', path);
    }
    return path;
  }

  async function answer(said: string) {
    setListening(false);
    stopRef.current = null;
    if (!said) {
      setStatus('I heard nothing');
      NativeModules.Wake.resume();
      return;
    }
    setBusy(true);
    try {
      const done = await handleReminder(said);
      if (done) {
        turnsRef.current = [...turnsRef.current, {caller: nameRef.current, said, response: done}];
        setTurns(turnsRef.current);
        setHeard('');
        await RNFS.writeFile(HISTORY, JSON.stringify(turnsRef.current), 'utf8');
        setStatus('Speaking… (tap here to stop)');
        await NativeModules.Voice.speak(done);
        setStatus('Tap Speak');
        return;
      }
      if (!llama.current) {
        const path = await model(BRAIN);
        setStatus('Loading Qwen…');
        llama.current = await initLlama({model: path, n_ctx: 2048, n_threads: 4});
      }
      setStatus('Thinking…');
      const caller = nameRef.current.trim() || 'User';
      const past = turnsRef.current.slice(-4).flatMap(t => [
        {role: 'user', content: t.said},
        {role: 'assistant', content: t.response},
      ]);
      let out = '';
      const res = await llama.current.completion(
        {
          messages: [
            {role: 'system', content: `You are Spectrum, a voice assistant talking to ${caller}. Answer briefly in plain text. The app sets reminders itself; never claim that you set one.`},
            ...past,
            {role: 'user', content: said},
          ],
          jinja: true,
          enable_thinking: false,
          n_predict: 256,
          temperature: 0.7,
          stop: ['<|im_end|>', '<|endoftext|>'],
        },
        d => {
          out += d.token;
          setReply(out);
        },
      );
      const response = res.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      turnsRef.current = [...turnsRef.current, {caller, said, response}];
      setTurns(turnsRef.current);
      setHeard('');
      setReply('');
      await RNFS.writeFile(HISTORY, JSON.stringify(turnsRef.current), 'utf8');
      setStatus('Speaking… (tap here to stop)');
      await NativeModules.Voice.speak(response);
      setStatus('Tap Speak');
    } catch (e) {
      setStatus(String(e));
    } finally {
      NativeModules.Wake.resume();
      setBusy(false);
    }
  }

  useEffect(() => {
    RNFS.readFile(HISTORY, 'utf8')
      .then(t => {
        turnsRef.current = JSON.parse(t);
        setTurns(turnsRef.current);
      })
      .catch(() => {});
    const sub = DeviceEventEmitter.addListener('speech', e => {
      if (e.type === 'wake') onWake();
      if (e.type === 'partial') setHeard(e.text);
      if (e.type === 'final') {
        setHeard(e.text);
        answer(e.text.trim());
      }
      if (e.type === 'error') {
        setListening(false);
        stopRef.current = null;
        setStatus(e.text);
        NativeModules.Wake.resume();
      }
    });
    return () => sub.remove();
  }, []);

  async function toggle() {
    if (stopRef.current) {
      setStatus('Finishing…');
      stopRef.current();
      return;
    }
    setBusy(true);
    try {
      const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (ok !== PermissionsAndroid.RESULTS.GRANTED) {
        setStatus('Microphone permission is needed');
        return;
      }
      setHeard('');
      NativeModules.Wake.pause();
      if (live) {
        stopRef.current = () => NativeModules.LiveSpeech.stop();
        setListening(true);
        setStatus('Listening…');
        NativeModules.LiveSpeech.start();
        return;
      }
      if (!whisper.current) {
        const path = await model(EARS);
        whisper.current = await initWhisper({filePath: path});
      }
      const {stop, subscribe} = await whisper.current.transcribeRealtime({language: 'en', realtimeAudioSec: 30, maxThreads: 4});
      stopRef.current = stop;
      setListening(true);
      setStatus('Listening…');
      let last = '';
      let done = false;
      subscribe(({isCapturing, data, error}) => {
        if (data) {
          last = data.result.trim();
          setHeard(last);
        }
        if (error) setStatus(String(error));
        if (!isCapturing && !done) {
          done = true;
          answer(last);
        }
      });
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.page}>
      <Text style={s.title}>Spectrum</Text>
      <TextInput style={s.input} value={name} placeholder="Your name"
        onChangeText={v => {setName(v); nameRef.current = v;}} />
      <Pressable onPress={() => setLive(!live)} disabled={listening || busy}>
        <Text style={s.status}>Speech: {live ? 'Live (Android)' : 'Whisper'} · tap to change</Text>
      </Pressable>
      <Pressable onPress={toggleWake}>
        <Text style={s.status}>Wake word "Spectrum": {wake ? 'On' : 'Off'}</Text>
      </Pressable>
      <ScrollView style={s.box}>
        {turns.map((t, i) => (
          <Text key={i} style={s.text}>{`${t.caller}: ${t.said}\nResponse: ${t.response}\n`}</Text>
        ))}
        {!!heard && <Text style={s.text}>{`${name}: ${heard}`}</Text>}
        {!!reply && <Text style={s.text}>{`Response: ${reply}`}</Text>}
      </ScrollView>
      <Text style={s.status} onPress={() => NativeModules.Voice.stop()}>{status}</Text>
      <Pressable style={s.button} onPress={toggle} disabled={busy}>
        <Text style={s.label}>{listening ? 'Stop' : 'Speak'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#0b1220', padding: 24},
  title: {color: '#5eead4', fontSize: 32, marginTop: 24, textAlign: 'center'},
  input: {color: '#fff', borderBottomWidth: 1, borderColor: '#334155'},
  box: {flex: 1},
  text: {color: '#fff', fontSize: 18},
  status: {color: '#94a3b8', textAlign: 'center', marginVertical: 12},
  button: {backgroundColor: '#0f766e', borderRadius: 40, padding: 20, alignItems: 'center'},
  label: {color: '#fff', fontSize: 20},
});
