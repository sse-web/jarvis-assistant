import React, {useState} from 'react';
import {Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import {Chip} from './components/ui';
import ChatScreen from './screens/ChatScreen';
import ClientsScreen from './screens/ClientsScreen';
import HomeScreen from './screens/HomeScreen';
import SettingsScreen from './screens/SettingsScreen';
import TasksScreen from './screens/TasksScreen';
import {useAssistant} from './useAssistant';

const TABS = ['Home', 'Chat', 'Tasks', 'Clients', 'Settings'] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const a = useAssistant();
  const [tab, setTab] = useState<Tab>('Home');

  return (
    <LinearGradient colors={['#0b1026', '#04060f']} style={s.page}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1026" />
      <SafeAreaView style={s.safe}>
        <View style={s.row}>
          <Text style={s.logo}>SPECTRUM</Text>
          <Chip label={a.wake ? '● Wake on' : '○ Wake off'} on={a.wake} onPress={a.toggleWake} />
        </View>

        <View style={s.body}>
          <View style={[s.screen, tab !== 'Home' && s.hidden]}>
            <HomeScreen a={a} go={t => setTab(t as Tab)} />
          </View>
          <View style={[s.screen, tab !== 'Chat' && s.hidden]}>
            <ChatScreen a={a} />
          </View>
          <View style={[s.screen, tab !== 'Tasks' && s.hidden]}>
            <TasksScreen />
          </View>
          <View style={[s.screen, tab !== 'Clients' && s.hidden]}>
            <ClientsScreen a={a} go={t => setTab(t as Tab)} />
          </View>
          <View style={[s.screen, tab !== 'Settings' && s.hidden]}>
            <SettingsScreen a={a} />
          </View>
        </View>

        <View style={s.tabs}>
          {TABS.map(t => {
            const active = tab === t;
            return (
              <Pressable key={t} style={s.tabBtn} onPress={() => setTab(t)}>
                <View style={[s.indicator, active && s.indicatorActive]} />
                <Text style={[s.tab, active && s.active]}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  page: {flex: 1},
  safe: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 8 : 8,
  },
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10},
  logo: {color: '#67e8f9', letterSpacing: 6, fontWeight: 'bold', fontSize: 15},
  body: {flex: 1},
  screen: {flex: 1},
  hidden: {display: 'none'},
  tabs: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#ffffff14',
    paddingTop: 6,
    paddingBottom: 14,
  },
  tabBtn: {flex: 1, alignItems: 'center', paddingVertical: 6},
  indicator: {width: 24, height: 3, borderRadius: 2, marginBottom: 6, backgroundColor: 'transparent'},
  indicatorActive: {backgroundColor: '#67e8f9'},
  tab: {color: '#64748b', textAlign: 'center', fontWeight: '600', fontSize: 12},
  active: {color: '#67e8f9', fontWeight: 'bold'},
});
