import React, {useEffect, useState} from 'react';
import {Alert, ScrollView, Text, TextInput} from 'react-native';
import {Button, Card, Segment, s} from '../components/ui';
import {LANGS} from '../languages';
import {loadPacks} from '../services/packs';
import type {useAssistant} from '../useAssistant';

export default function SettingsScreen({a, refresh, onStore, onSetup}: {
  a: ReturnType<typeof useAssistant>; refresh?: string; onStore?: () => void; onSetup?: () => void;
}) {
  const st = a.settings;
  const [installed, setInstalled] = useState<string[]>([]);
  useEffect(() => {loadPacks().then(p => setInstalled(p.langs));}, [refresh]);
  const row = (label: string, hint: string, control: React.ReactNode) => (
    <Card title={label}>
      {control}
      <Text style={s.small}>{hint}</Text>
    </Card>
  );
  return (
    <ScrollView>
      <Text style={s.title}>Settings</Text>
      {row(
        'Your name',
        'What Spectrum calls you.',
        <TextInput style={s.input} value={a.name} onChangeText={a.setName} />,
      )}
      {row(
        'Language',
        'Only installed languages are listed. Get more in the Store.',
        <Segment value={st.lang} onChange={v => a.update({lang: v})}
          options={['en', ...installed].filter(c => LANGS[c]).map(c => [LANGS[c].native, c] as [string, string])} />,
      )}
      {row(
        'Personality',
        'How Spectrum talks.',
        <Segment
          value={st.persona}
          onChange={v => a.update({persona: v})}
          options={[['Friendly', 'friendly'], ['Professional', 'professional'], ['Witty', 'witty']]}
        />,
      )}
      {row(
        'Voice',
        'Male or female voice, and how fast it speaks.',
        <>
          <Segment value={st.female} onChange={v => a.update({female: v})} options={[['Male', false], ['Female', true]]} />
          <Segment
            value={st.speed}
            onChange={v => a.update({speed: v})}
            options={[['Slow', 0.9], ['Normal', 1.05], ['Fast', 1.2]]}
          />
        </>,
      )}
      {row(
        'Reply length',
        'Shorter replies are faster.',
        <Segment
          value={st.length}
          onChange={v => a.update({length: v})}
          options={[['Short', 'short'], ['Medium', 'medium'], ['Long', 'long']]}
        />,
      )}
      {row(
        'Interrupting',
        'Talk while Spectrum is speaking and it stops to listen. Headphones work best.',
        <Segment value={st.interrupt} onChange={v => a.update({interrupt: v})} options={[['On', true], ['Off', false]]} />,
      )}
      {row(
        'Use past chats',
        'Lets Spectrum use related old conversations when answering.',
        <Segment value={st.pastChats} onChange={v => a.update({pastChats: v})} options={[['On', true], ['Off', false]]} />,
      )}
      {row(
        'Web lookups',
        'Check live weather, news, scores and explicit web searches when online.',
        <Segment value={st.webLookups} onChange={v => a.update({webLookups: v})} options={[['On', true], ['Off', false]]} />,
      )}
      {row(
        'Call notes',
        'Pause wake word on calls and save detected call recordings. Requests phone permissions.',
        <Segment value={st.callNotes} onChange={v => a.update({callNotes: v})} options={[['On', true], ['Off', false]]} />,
      )}
      {row(
        'Speed tuning',
        'CPU threads for the brain and for the voice. If speech pauses, try other values.',
        <>
          <Text style={s.small}>Brain</Text>
          <Segment
            value={st.qwenThreads}
            onChange={v => a.update({qwenThreads: v})}
            options={[['2', 2], ['3', 3], ['4', 4], ['6', 6]]}
          />
          <Text style={s.small}>Voice</Text>
          <Segment
            value={st.voiceThreads}
            onChange={v => a.update({voiceThreads: v})}
            options={[['2', 2], ['3', 3], ['4', 4]]}
          />
        </>,
      )}
      {onStore && <Button label="Open the language store" onPress={onStore} />}
      {onSetup && <Button label="Permissions and setup" onPress={onSetup} />}
      <Button label="Clear chat history" onPress={a.clearChat} />
      <Button
        danger
        label="Destroy everything and start as a new person"
        onPress={() =>
          Alert.alert('Erase everything?', 'Chats, memory, clients, tasks and reminders will be deleted.', [
            {text: 'Cancel', style: 'cancel'},
            {text: 'Erase', style: 'destructive', onPress: a.resetAll},
          ])
        }
      />
      <Text style={[s.small, {marginVertical: 16, textAlign: 'center'}]}>
        You can also say “reset everything”, then “confirm”. Spectrum 1.0 · everything runs on this phone.
      </Text>
    </ScrollView>
  );
}
