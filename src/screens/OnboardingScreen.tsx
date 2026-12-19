import React, {useCallback, useEffect, useState} from 'react';
import {AppState, SafeAreaView, ScrollView, StatusBar, Text, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Button, Card, s} from '../components/ui';
import {allStatus, PERMS, PermId, requestPerm} from '../services/permissions';

const INTRO = [
  {title: 'Meet Spectrum', body: 'Your personal assistant that lives on this phone. Talk to it, ask questions, set reminders, manage clients and more.'},
  {title: 'Private by design',
    body: 'The speech, the voice and the brain all run on your phone. There are no accounts and no API keys. The internet is used only to download models and for live things like weather and news.'},
];

export default function OnboardingScreen({onDone, permissionsOnly}: {onDone: () => void; permissionsOnly?: boolean}) {
  const [page, setPage] = useState(permissionsOnly ? INTRO.length : 0);
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  const refresh = useCallback(() => {allStatus().then(setGranted);}, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', st => st === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const intro = INTRO[page];
  const micOk = !!granted.mic;
  return (
    <LinearGradient colors={['#0b1026', '#04060f']} style={{flex: 1}}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1026" />
      <SafeAreaView style={{flex: 1, paddingHorizontal: 22, paddingTop: 48}}>
        {intro ? (
          <View style={{flex: 1, justifyContent: 'center'}}>
            <Text style={{color: '#67e8f9', letterSpacing: 6, fontWeight: 'bold', marginBottom: 20}}>SPECTRUM</Text>
            <Text style={{color: '#f8fafc', fontSize: 30, marginBottom: 14}}>{intro.title}</Text>
            <Text style={[s.text, {lineHeight: 24}]}>{intro.body}</Text>
            <View style={{marginTop: 40}}><Button label="Continue" onPress={() => setPage(page + 1)} /></View>
          </View>
        ) : (
          <>
            <Text style={s.title}>Allow what you want to use</Text>
            <Text style={[s.small, {marginBottom: 10}]}>
              Each permission unlocks one group of features. Anything you skip stays locked until you allow it, and you can change this later in Settings.
            </Text>
            <ScrollView>
              {PERMS.map(p => (
                <Card key={p.id} title={`${p.title}${p.required ? ' · needed to talk' : ''}`}>
                  <Text style={s.text}>{p.why}</Text>
                  <Text style={[s.small, {marginVertical: 6}]}>{`Unlocks: ${p.unlocks}`}</Text>
                  {granted[p.id]
                    ? <Text style={{color: '#34d399', fontWeight: 'bold'}}>✓ Allowed</Text>
                    : <Button label={p.id === 'access' ? 'Open settings to allow' : 'Allow'}
                        onPress={async () => {await requestPerm(p.id as PermId); refresh();}} />}
                </Card>
              ))}
            </ScrollView>
            {!micOk && !permissionsOnly && (
              <Text style={[s.small, {textAlign: 'center', marginTop: 8}]}>Allow the microphone to start. The others are optional.</Text>
            )}
            <View style={{paddingVertical: 12}}>
              {permissionsOnly
                ? <Button label="Done" onPress={onDone} />
                : micOk ? <Button label="Start Spectrum" onPress={onDone} /> : null}
            </View>
          </>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}
