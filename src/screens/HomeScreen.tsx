import React, {useEffect, useState} from 'react';
import {ScrollView, Text, View} from 'react-native';
import Orb from '../components/Orb';
import {Card, Chip, s} from '../components/ui';
import {loadClients} from '../services/clients';
import {loadTasks} from '../services/commands';
import {load} from '../services/reminders';
import type {useAssistant} from '../useAssistant';

const QUICK = ["What's my timetable?", 'Free slots tomorrow', 'My tasks', 'Open YouTube'];

export default function HomeScreen({a, go}: {a: ReturnType<typeof useAssistant>; go: (t: string) => void}) {
  const [n, setN] = useState({r: 0, t: 0, c: 0});

  useEffect(() => {
    Promise.all([load(), loadTasks(), loadClients()]).then(([r, t, c]) =>
      setN({r: r.length, t: t.length, c: c.length}),
    );
  }, [a.turns, a.phase]);

  const h = new Date().getHours();
  const last = a.reply || a.turns[a.turns.length - 1]?.response;
  const busy = a.phase !== 'idle';

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <Text style={s.title}>
        {`${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${a.name}`}
      </Text>
      {a.cont && (
        <View style={{alignSelf: 'center', marginBottom: 4}}>
          <Chip on label="● COMMAND MODE · say “end” to stop" />
        </View>
      )}
      <Orb phase={a.phase} rms={a.rms} onPress={a.press} />
      <Text style={[s.small, {textAlign: 'center', marginBottom: 14, fontSize: 14}]}>
        {a.heard || a.note}
      </Text>

      {!!last && (
        <Card title="SPECTRUM · TAP TO OPEN CHAT" onPress={() => go('Chat')}>
          <Text style={s.text} numberOfLines={4}>
            {last}
          </Text>
        </Card>
      )}

      <View style={{flexDirection: 'row', gap: 10}}>
        {([
          ['REMINDERS', n.r, 'Tasks'],
          ['TASKS', n.t, 'Tasks'],
          ['CLIENTS', n.c, 'Clients'],
        ] as const).map(([k, v, to]) => (
          <View key={k} style={{flex: 1}}>
            <Card title={k} onPress={() => go(to)}>
              <Text style={[s.text, {fontSize: 20, fontWeight: 'bold'}]}>{v}</Text>
            </Card>
          </View>
        ))}
      </View>

      <View style={[s.seg, busy && {opacity: 0.45}]}>
        {QUICK.map(q => (
          <Chip key={q} label={q} onPress={() => !busy && a.ask(q)} />
        ))}
      </View>
    </ScrollView>
  );
}
