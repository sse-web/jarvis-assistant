import React, {useRef, useState} from 'react';
import {PermissionsAndroid, Pressable, SafeAreaView, ScrollView, StyleSheet, Text} from 'react-native';
import RNFS from 'react-native-fs';
import {initWhisper, WhisperContext} from 'whisper.rn';

const URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin';
const PATH = `${RNFS.DocumentDirectoryPath}/ggml-tiny.en.bin`;

export default function App() {
  const whisper = useRef<WhisperContext | null>(null);
  const stopRef = useRef<null | (() => Promise<void>)>(null);
  const [status, setStatus] = useState('Tap to start');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);

  async function load() {
    if (whisper.current) return;
    if (!(await RNFS.exists(PATH))) {
      const part = PATH + '.part';
      const res = await RNFS.downloadFile({
        fromUrl: URL,
        toFile: part,
        progressInterval: 500,
        progress: p =>
          setStatus(`Downloading model ${Math.round((100 * p.bytesWritten) / p.contentLength)}%`),
      }).promise;
      if (res.statusCode !== 200) throw new Error(`Download failed (${res.statusCode})`);
      await RNFS.moveFile(part, PATH);
    }
    setStatus('Loading model…');
    whisper.current = await initWhisper({filePath: PATH});
  }

  async function toggle() {
    setBusy(true);
    try {
      if (stopRef.current) {
        setStatus('Finishing…');
        await stopRef.current();
        return;
      }
      const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (ok !== PermissionsAndroid.RESULTS.GRANTED) {
        setStatus('Microphone permission is needed');
        return;
      }
      await load();
      const {stop, subscribe} = await whisper.current!.transcribeRealtime({
        language: 'en',
        realtimeAudioSec: 30,
      });
      stopRef.current = stop;
      setListening(true);
      setStatus('Listening… (up to 30 seconds)');
      subscribe(({isCapturing, data, error}) => {
        if (data) setText(data.result.trim());
        if (error) setStatus(String(error));
        if (!isCapturing) {
          stopRef.current = null;
          setListening(false);
          setStatus('Tap to speak again');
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
      <Text style={s.title}>Jarvis</Text>
      <ScrollView style={s.box}>
        <Text style={s.text}>{text || 'Your words appear here.'}</Text>
      </ScrollView>
      <Text style={s.status}>{status}</Text>
      <Pressable style={s.button} onPress={toggle} disabled={busy}>
        <Text style={s.label}>{listening ? 'Stop' : 'Speak'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#0b1220', padding: 24},
  title: {color: '#5eead4', fontSize: 32, marginVertical: 24, textAlign: 'center'},
  box: {flex: 1},
  text: {color: '#fff', fontSize: 20},
  status: {color: '#94a3b8', textAlign: 'center', marginVertical: 12},
  button: {backgroundColor: '#0f766e', borderRadius: 40, padding: 20, alignItems: 'center'},
  label: {color: '#fff', fontSize: 20},
});
