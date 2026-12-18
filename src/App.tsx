import React, {useState} from 'react';
import {Pressable, StatusBar, StyleSheet, Text, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Chip} from './components/ui';
import ChatScreen from './screens/ChatScreen';
import ClientsScreen from './screens/ClientsScreen';
import HomeScreen from './screens/HomeScreen';
import SettingsScreen from './screens/SettingsScreen';
import TasksScreen from './screens/TasksScreen';
import {useAssistant} from './useAssistant';

const TABS = ['Home', 'Chat', 'Tasks', 'Clients', 'Settings'] as const;

export default function App() {
  const a = useAssistant();
  const [tab, setTab] = useState<string>('Home');
  return (
    <LinearGradient colors={['#0b1026', '#04060f']} style={s.page}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1026" />
      <View style={s.row}>
        <Text style={s.logo}>SPECTRUM</Text>
        <Chip label={a.wake ? '● Wake word on' : '○ Wake word off'} on={a.wake} onPress={a.toggleWake} />
      </View>
      <View style={{flex: 1}}>
        {tab === 'Home' && <HomeScreen a={a} go={setTab} />}
        {tab === 'Chat' && <ChatScreen a={a} />}
        {tab === 'Tasks' && <TasksScreen />}
        {tab === 'Clients' && <ClientsScreen a={a} go={setTab} />}
        {tab === 'Settings' && <SettingsScreen a={a} />}
      </View>
      <View style={s.tabs}>
        {TABS.map(t => (
          <Pressable key={t} style={{flex: 1}} onPress={() => setTab(t)}>
            <Text style={[s.tab, tab === t && s.active]}>{t}</Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  page: {flex: 1, paddingHorizontal: 20, paddingTop: 40},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6},
  logo: {color: '#67e8f9', letterSpacing: 6, fontWeight: 'bold'},
  tabs: {flexDirection: 'row', paddingVertical: 14},
  tab: {color: '#64748b', textAlign: 'center', fontWeight: 'bold', fontSize: 12},
  active: {color: '#67e8f9'},
});
