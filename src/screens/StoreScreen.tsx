import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ScrollView, Text, View} from 'react-native';
import {Button, Card, Segment, s} from '../components/ui';
import {LANGS} from '../languages';
import {fmtSize, installedBytes, installLanguage, loadPacks, Packs, remoteSize, removeLanguage, WHISPER, WhisperSize} from '../services/packs';
import type {useAssistant} from '../useAssistant';

export default function StoreScreen({a, refresh}: {a: ReturnType<typeof useAssistant>; refresh: string}) {
  const [packs, setPacks] = useState<Packs>({langs: [], size: null});
  const [size, setSize] = useState<WhisperSize>('base');
  const [sizes, setSizes] = useState<Record<string, number>>({tiny: WHISPER.tiny.approx, base: WHISPER.base.approx});
  const [used, setUsed] = useState(0);
  const [busy, setBusy] = useState<{code: string; pct: number} | null>(null);
  const [error, setError] = useState('');
  const job = useRef<{cancel: () => void} | null>(null);

  const reload = useCallback(() => {
    loadPacks().then(p => {setPacks(p); if (p.size) setSize(p.size);});
    installedBytes().then(setUsed);
  }, []);
  useEffect(reload, [reload, refresh]);
  useEffect(() => {
    (['tiny', 'base'] as WhisperSize[]).forEach(k => remoteSize(k).then(n => setSizes(x => ({...x, [k]: n}))));
  }, []);

  const install = (code: string) => {
    setError('');
    setBusy({code, pct: 0});
    const j = installLanguage(code, size, pct => setBusy({code, pct}));
    job.current = j;
    j.promise
      .then(() => a.update({lang: code}))
      .catch(e => e.message !== 'cancelled' && setError(e.message || String(e)))
      .finally(() => {setBusy(null); job.current = null; reload();});
  };
  const remove = async (code: string) => {
    await removeLanguage(code);
    if (a.settings.lang === code) await a.update({lang: 'en'});
    reload();
  };

  const modelReady = packs.size !== null;
  return (
    <ScrollView>
      <Text style={s.title}>Language store</Text>
      <Text style={[s.small, {marginBottom: 10}]}>
        English is built in. Each extra language adds speech recognition with Whisper and Spectrum’s Kokoro voice for that language. All languages share one Whisper model, so the first one costs the download and the rest cost nothing extra.
      </Text>

      <Card title="Speech model quality">
        <Segment value={size} onChange={setSize}
          options={(['tiny', 'base'] as WhisperSize[]).map(k => [`${WHISPER[k].label} · ${fmtSize(sizes[k])}`, k] as [string, WhisperSize])} />
        <Text style={s.small}>{modelReady ? `Installed: ${WHISPER[packs.size!].label}. Delete all languages to change it.` : 'Balanced is more accurate. Fast uses less space.'}</Text>
      </Card>

      <Card title="English">
        <Text style={s.text}>Built in · speech, voice and brain on this phone</Text>
        {a.settings.lang !== 'en' && <Button label="Use English" onPress={() => a.update({lang: 'en'})} />}
        {a.settings.lang === 'en' && <Text style={{color: '#34d399', marginTop: 4}}>✓ In use</Text>}
      </Card>

      {Object.entries(LANGS).filter(([c]) => c !== 'en').map(([code, L]) => {
        const has = packs.langs.includes(code);
        const here = busy?.code === code;
        const cost = modelReady ? 'No extra download (uses the Whisper model already on your phone)' : `Download about ${fmtSize(sizes[size])}`;
        return (
          <Card key={code} title={`${L.name} · ${L.native}`}>
            <Text style={s.text}>{has ? 'Installed' : cost}</Text>
            {here && (
              <View style={{marginVertical: 8}}>
                <View style={{height: 6, borderRadius: 3, backgroundColor: '#ffffff1a', overflow: 'hidden'}}>
                  <View style={{height: '100%', width: `${Math.max(3, busy!.pct)}%`, backgroundColor: '#22d3ee'}} />
                </View>
                <Text style={s.small}>{`${busy!.pct}%`}</Text>
                <Button label="Cancel" onPress={() => job.current?.cancel()} />
              </View>
            )}
            {!here && !has && <Button label={modelReady ? 'Add language' : 'Download'} onPress={() => !busy && install(code)} />}
            {!here && has && (
              <>
                {a.settings.lang === code
                  ? <Text style={{color: '#34d399', marginTop: 4}}>✓ In use</Text>
                  : <Button label={`Use ${L.name}`} onPress={() => a.update({lang: code})} />}
                <Button danger label="Delete" onPress={() => remove(code)} />
              </>
            )}
          </Card>
        );
      })}
      {!!error && <Text style={{color: '#fca5a5', marginVertical: 8}}>{error}</Text>}
      <Text style={[s.small, {marginVertical: 14, textAlign: 'center'}]}>
        {`Storage used by downloads: ${fmtSize(used)}. Voices other than English are experimental, and Qwen answers best in English.`}
      </Text>
    </ScrollView>
  );
}
