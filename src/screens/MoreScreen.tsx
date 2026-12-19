import React from 'react';
import {Pressable, ScrollView, Text, View} from 'react-native';
import {s} from '../components/ui';

export type MorePage = 'Store' | 'Settings' | 'Help';

export default function MoreScreen({open, onSetup, locked}: {open: (p: MorePage) => void; onSetup: () => void; locked: number}) {
  const rows: {title: string; sub: string; press: () => void; badge?: string}[] = [
    {title: 'Language store', sub: 'Download languages, speech models and voices', press: () => open('Store')},
    {title: 'Settings', sub: 'Name, voice, personality, speed and privacy', press: () => open('Settings')},
    {title: 'Permissions and setup', sub: 'Choose what Spectrum is allowed to use', press: onSetup,
      badge: locked ? `${locked} locked` : undefined},
    {title: 'What can I say?', sub: 'Example commands to try', press: () => open('Help')},
  ];
  return (
    <ScrollView>
      <Text style={s.title}>More</Text>
      {rows.map(r => (
        <Pressable key={r.title} style={[s.card, {flexDirection: 'row', alignItems: 'center'}]} onPress={r.press}>
          <View style={{flex: 1}}>
            <Text style={s.text}>{r.title}</Text>
            <Text style={s.small}>{r.sub}</Text>
          </View>
          {!!r.badge && <Text style={{color: '#fcd34d', fontSize: 12, marginRight: 10}}>{r.badge}</Text>}
          <Text style={{color: '#64748b', fontSize: 22}}>›</Text>
        </Pressable>
      ))}
      <Text style={[s.small, {textAlign: 'center', marginVertical: 16}]}>Spectrum 1.0 · everything runs on this phone</Text>
    </ScrollView>
  );
}
