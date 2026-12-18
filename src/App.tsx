import React, {useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import City from './components/City';
import Orb from './components/Orb';
import {useAssistant} from './useAssistant';
import {fmt, Item, load} from './services/reminders';
import {loadTasks, saveTasks} from './services/commands';

const TABS = ['Home', 'Chat', 'Plan', 'Clients'] as const;
const QUICK = ["What's my timetable?", 'What are my tasks?', 'Free slots tomorrow', 'Who has gone quiet?', 'Open YouTube', 'Open WhatsApp'];

export default function App() {
  const a = useAssistant();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Home');
  const [items, setItems] = useState<Item[]>([]);
  const [tasks, setTasks] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    load().then(x => setItems(x.filter(i => i.at > Date.now()).sort((p, q) => p.at - q.at)));
    loadTasks().then(setTasks);
  }, [tab, a.turns]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const card = (title: string, body: string, key?: string | number, press?: () => void) => (
    <Pressable key={key} style={s.card} onPress={press}>
      <Text style={s.small}>{title}</Text>
      <Text style={s.text}>{body}</Text>
    </Pressable>
  );
  const send = () => {
    if (a.phase !== 'idle' || !typed.trim()) return;
    a.ask(typed.trim());
    setTyped('');
  };

  return (
    <LinearGradient colors={['#0b1026', '#04060f']} style={s.page}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1026" />
      <View style={s.row}>
        <Text style={s.logo}>SPECTRUM</Text>
        <Pressable style={s.chip} onPress={() => a.phase === 'idle' && a.toggleLang()}>
          <Text style={s.small}>{a.lang === 'hi' ? 'हिंदी' : 'EN'}</Text>
        </Pressable>
        <Pressable style={[s.chip, a.wake && s.on]} onPress={a.toggleWake}>
          <Text style={s.small}>{a.wake ? '● Wake word on' : '○ Wake word off'}</Text>
        </Pressable>
      </View>

      {tab === 'Home' && (
        <ScrollView>
          <View style={s.row}>
            <Text style={s.title}>{greeting},</Text>
            <TextInput style={[s.title, s.flex]} value={a.name} onChangeText={a.setName} />
          </View>
          {a.cont && (
            <View style={[s.chip, s.on, {alignSelf: 'center'}]}>
              <Text style={s.small}>● COMMAND MODE · say “end” to stop</Text>
            </View>
          )}
          <Orb phase={a.phase} onPress={a.press} />
          <Text style={s.note}>{a.heard || a.note}</Text>
          {!!(a.reply || a.turns.length) && card('SPECTRUM', a.reply || a.turns[a.turns.length - 1].response, 'last', () => setTab('Chat'))}
          <View style={s.row}>
            <View style={s.flex}>{card('REMINDERS', String(items.length), 'r', () => setTab('Plan'))}</View>
            <View style={s.flex}>{card('TASKS', String(tasks.length), 't', () => setTab('Plan'))}</View>
          </View>
          <View style={s.wrap}>
            {QUICK.map(q => (
              <Pressable key={q} style={s.chip} onPress={() => a.phase === 'idle' && a.ask(q)}>
                <Text style={s.small}>{q}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}

      {tab === 'Chat' && (
        <View style={s.flex}>
          <ScrollView ref={scroll} style={s.flex} onContentSizeChange={() => scroll.current?.scrollToEnd()}>
            {a.turns.slice(-50).map((t, i) => (
              <View key={i}>
                <View style={[s.bubble, s.mine]}><Text style={s.small}>{t.caller}</Text><Text style={s.text}>{t.said}</Text></View>
                <View style={s.bubble}><Text style={s.small}>Response</Text><Text selectable style={s.text}>{t.response}</Text></View>
              </View>
            ))}
            {!!a.reply && <View style={s.bubble}><Text style={s.text}>{a.reply}</Text></View>}
          </ScrollView>
          <TextInput style={s.input} value={typed} onChangeText={setTyped} onSubmitEditing={send}
            placeholder="Type to Spectrum…" placeholderTextColor="#64748b" />
        </View>
      )}

      {tab === 'Plan' && (
        <ScrollView>
          <Text style={s.title}>Timetable</Text>
          {items.map(i => card(fmt(i.at), i.title, i.id))}
          {!items.length && <Text style={s.note}>Say “Remind me to study at 6 pm”.</Text>}
          <Text style={s.title}>Tasks</Text>
          {tasks.map((t, n) => card('Tap when done', t, t + n, () => {
            const left = tasks.filter((_, k) => k !== n);
            setTasks(left);
            saveTasks(left);
          }))}
          {!tasks.length && <Text style={s.note}>Say “Add task finish homework”.</Text>}
        </ScrollView>
      )}

      {tab === 'Clients' && (
        <View style={s.flex}>
          <City ask={q => {if (a.phase === 'idle') {setTab('Chat'); a.ask(q);}}} />
        </View>
      )}

      <View style={s.tabs}>
        {TABS.map(t => (
          <Pressable key={t} style={s.flex} onPress={() => setTab(t)}>
            <Text style={[s.tab, tab === t && s.active]}>{t}</Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  page: {flex: 1, paddingHorizontal: 20, paddingTop: 40},
  flex: {flex: 1},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  wrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  logo: {color: '#67e8f9', letterSpacing: 6, fontWeight: 'bold'},
  title: {color: '#f8fafc', fontSize: 24, marginVertical: 12, padding: 0},
  text: {color: '#f1f5f9', fontSize: 16},
  small: {color: '#94a3b8', fontSize: 12},
  note: {color: '#94a3b8', textAlign: 'center', marginBottom: 14},
  card: {backgroundColor: '#ffffff10', borderRadius: 18, padding: 14, marginBottom: 10},
  chip: {borderWidth: 1, borderColor: '#334155', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8},
  on: {borderColor: '#22d3ee', backgroundColor: '#22d3ee22'},
  bubble: {alignSelf: 'flex-start', maxWidth: '85%', backgroundColor: '#ffffff10', borderRadius: 18, padding: 12, marginTop: 8},
  mine: {alignSelf: 'flex-end', backgroundColor: '#3730a3'},
  input: {color: '#fff', backgroundColor: '#ffffff10', borderRadius: 24, paddingHorizontal: 18, marginTop: 8},
  tabs: {flexDirection: 'row', paddingVertical: 14},
  tab: {color: '#64748b', textAlign: 'center', fontWeight: 'bold'},
  active: {color: '#67e8f9'},
});
