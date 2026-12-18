import React, {useRef, useState} from 'react';
import {KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {s} from '../components/ui';
import type {useAssistant} from '../useAssistant';

export default function ChatScreen({a}: {a: ReturnType<typeof useAssistant>}) {
  const [typed, setTyped] = useState('');
  const ref = useRef<ScrollView>(null);
  const busy = a.phase === 'thinking' || a.phase === 'speaking';

  const submit = () => {
    const q = typed.trim();
    if (!q || a.phase !== 'idle') return;
    a.ask(q);
    setTyped('');
  };

  const bubble = (who: string, text: string, mine: boolean, key: string) => (
    <View
      key={key}
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '85%',
        borderRadius: 18,
        padding: 12,
        marginTop: 8,
        backgroundColor: mine ? '#3730a3' : '#ffffff12',
      }}>
      <Text style={[s.small, {marginBottom: 2}]}>{who}</Text>
      <Text selectable style={s.text}>
        {text}
      </Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={ref}
        style={{flex: 1}}
        contentContainerStyle={{paddingBottom: 12}}
        onContentSizeChange={() => ref.current?.scrollToEnd({animated: true})}>
        {a.turns.length === 0 && !a.heard && !a.reply && (
          <Text style={[s.small, {textAlign: 'center', marginTop: 40, fontSize: 14}]}>
            Ask Spectrum anything or tap the orb on Home.
          </Text>
        )}
        {a.turns.slice(-60).map((t, i) => (
          <View key={i}>
            {bubble(t.caller, t.said, true, `u-${i}`)}
            {bubble('Spectrum', t.response, false, `r-${i}`)}
          </View>
        ))}
        {!!a.heard && bubble(a.name, a.heard, true, 'h')}
        {!!a.reply && bubble('Spectrum', a.reply, false, 'p')}
      </ScrollView>

      <View style={cs.bar}>
        <TextInput
          style={[s.input, cs.input]}
          value={typed}
          onChangeText={setTyped}
          placeholder="Type to Spectrum…"
          placeholderTextColor="#64748b"
          returnKeyType="send"
          onSubmitEditing={submit}
        />
        <Pressable
          style={[cs.btn, busy ? cs.stopBtn : !typed.trim() && {opacity: 0.45}]}
          onPress={busy ? a.press : submit}>
          <Text style={cs.btnText}>{busy ? 'Stop' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const cs = StyleSheet.create({
  bar: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6},
  input: {flex: 1, marginBottom: 0},
  btn: {
    backgroundColor: '#3730a3',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  stopBtn: {backgroundColor: '#be123c'},
  btnText: {color: '#fff', fontWeight: 'bold', fontSize: 13},
});
