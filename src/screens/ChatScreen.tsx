import React, {useRef, useState} from 'react';
import {ScrollView, Text, TextInput, View} from 'react-native';
import {s} from '../components/ui';
import type {useAssistant} from '../useAssistant';

export default function ChatScreen({a}: {a: ReturnType<typeof useAssistant>}) {
  const [typed, setTyped] = useState('');
  const ref = useRef<ScrollView>(null);
  const bubble = (who: string, text: string, mine: boolean, key: string) => (
    <View key={key} style={{alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', borderRadius: 18, padding: 12,
      marginTop: 8, backgroundColor: mine ? '#3730a3' : '#ffffff10'}}>
      <Text style={s.small}>{who}</Text>
      <Text selectable style={s.text}>{text}</Text>
    </View>
  );
  return (
    <View style={{flex: 1}}>
      <ScrollView ref={ref} style={{flex: 1}} onContentSizeChange={() => ref.current?.scrollToEnd()}>
        {a.turns.slice(-60).map((t, i) => (
          <View key={i}>{bubble(t.caller, t.said, true, 'u')}{bubble('Response', t.response, false, 'r')}</View>
        ))}
        {!!a.heard && bubble(a.name, a.heard, true, 'h')}
        {!!a.reply && bubble('Response', a.reply, false, 'p')}
      </ScrollView>
      <TextInput style={s.input} value={typed} onChangeText={setTyped} placeholder="Type to Spectrum…" placeholderTextColor="#64748b"
        onSubmitEditing={() => {if (typed.trim() && a.phase === 'idle') {a.ask(typed.trim()); setTyped('');}}} />
    </View>
  );
}
