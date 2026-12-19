import React, {useCallback, useEffect, useState} from 'react';
import {AppState, BackHandler, Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import RNFS from 'react-native-fs';
import {Chip} from './components/ui';
import OnboardingScreen from './screens/OnboardingScreen';
import HelpScreen from './screens/HelpScreen';
import MoreScreen, {MorePage} from './screens/MoreScreen';
import StoreScreen from './screens/StoreScreen';
import {allStatus, PERMS} from './services/permissions';
import ChatScreen from './screens/ChatScreen';
import ClientsScreen from './screens/ClientsScreen';
import HomeScreen from './screens/HomeScreen';
import SettingsScreen from './screens/SettingsScreen';
import TasksScreen from './screens/TasksScreen';
import {useAssistant} from './useAssistant';

const TABS = ['Home', 'Chat', 'Tasks', 'Clients', 'More'] as const;
const FLAG = `${RNFS.DocumentDirectoryPath}/onboarded.txt`;
type Tab = (typeof TABS)[number];

function TabIcon({tab, color}: {tab: Tab; color: string}) {
  if (tab === 'Home') {
    return (
      <View style={ic.box}>
        <View style={{width: 16, height: 16, borderRadius: 8, borderWidth: 1.8, borderColor: color, alignItems: 'center', justifyContent: 'center'}}>
          <View style={{width: 6, height: 6, borderRadius: 3, backgroundColor: color}} />
        </View>
      </View>
    );
  }
  if (tab === 'Chat') {
    return (
      <View style={ic.box}>
        <View style={{width: 17, height: 13, borderRadius: 4, borderWidth: 1.8, borderColor: color, justifyContent: 'center', alignItems: 'center', gap: 2}}>
          <View style={{width: 8, height: 1.6, backgroundColor: color, borderRadius: 1}} />
          <View style={{width: 5, height: 1.6, backgroundColor: color, borderRadius: 1}} />
        </View>
      </View>
    );
  }
  if (tab === 'Tasks') {
    return (
      <View style={ic.box}>
        <View style={{width: 16, height: 16, borderRadius: 4, borderWidth: 1.8, borderColor: color, justifyContent: 'center', paddingHorizontal: 3, gap: 2.5}}>
          <View style={{width: 7, height: 1.6, backgroundColor: color, borderRadius: 1}} />
          <View style={{width: 5, height: 1.6, backgroundColor: color, borderRadius: 1}} />
        </View>
      </View>
    );
  }
  if (tab === 'Clients') {
    return (
      <View style={ic.box}>
        <View style={{flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 15}}>
          <View style={{width: 4, height: 8, borderRadius: 1, backgroundColor: color}} />
          <View style={{width: 4, height: 14, borderRadius: 1, backgroundColor: color}} />
          <View style={{width: 4, height: 10, borderRadius: 1, backgroundColor: color}} />
        </View>
      </View>
    );
  }
  if (tab === 'More') {
    return (
      <View style={ic.box}>
        <View style={{flexDirection: 'row', gap: 3}}>
          {[0, 1, 2].map(k => <View key={k} style={{width: 4.5, height: 4.5, borderRadius: 2.25, backgroundColor: color}} />)}
        </View>
      </View>
    );
  }
  return (
    <View style={ic.box}>
      <View style={{gap: 3, width: 16}}>
        <View style={{flexDirection: 'row', alignItems: 'center'}}>
          <View style={{flex: 1, height: 1.8, backgroundColor: color}} />
          <View style={{width: 5, height: 5, borderRadius: 2.5, backgroundColor: color, marginHorizontal: 1}} />
          <View style={{width: 3, height: 1.8, backgroundColor: color}} />
        </View>
        <View style={{flexDirection: 'row', alignItems: 'center'}}>
          <View style={{width: 3, height: 1.8, backgroundColor: color}} />
          <View style={{width: 5, height: 5, borderRadius: 2.5, backgroundColor: color, marginHorizontal: 1}} />
          <View style={{flex: 1, height: 1.8, backgroundColor: color}} />
        </View>
      </View>
    </View>
  );
}

export default function App() {
  const a = useAssistant();
  const [tab, setTab] = useState<Tab>('Home');
  const refresh = `${tab}:${a.turns.length}`;
  const [ready, setReady] = useState<boolean | null>(null);
  const [setup, setSetup] = useState(false);
  const [page, setPage] = useState<MorePage | null>(null);
  const openPage = (p: MorePage) => {setTab('More'); setPage(p);};
  const PAGE_TITLE = {Store: 'Language store', Settings: 'Settings', Help: 'What can I say?'};
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {RNFS.exists(FLAG).then(setReady);}, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'More' && page) {setPage(null); return true;}
      return false;
    });
    return () => sub.remove();
  }, [tab, page]);
  const check = useCallback(() => {
    allStatus().then(st => setMissing(PERMS.filter(p => !st[p.id]).map(p => p.title)));
  }, []);
  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', x => x === 'active' && check());
    return () => sub.remove();
  }, [check, ready, setup]);

  if (ready === null) return null;
  if (!ready || setup) {
    return (
      <OnboardingScreen
        permissionsOnly={ready && setup}
        onDone={async () => {
          await RNFS.writeFile(FLAG, '1', 'utf8');
          setReady(true);
          setSetup(false);
          check();
        }}
      />
    );
  }

  return (
    <LinearGradient colors={['#0b1026', '#04060f']} style={s.page}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1026" />
      <SafeAreaView style={s.safe}>
        <View style={s.row}>
          <Text style={s.logo}>SPECTRUM</Text>
          <Chip label={a.wake ? '● Wake on' : '○ Wake off'} on={a.wake} onPress={a.toggleWake} />
        </View>

        {missing.length > 0 && (
          <Pressable style={s.lock} onPress={() => setSetup(true)}>
            <Text style={s.lockText}>{`Locked until allowed: ${missing.join(', ')}. Tap to set up.`}</Text>
          </Pressable>
        )}

        {a.download && (
          <View style={s.dlCard}>
            <View style={s.dlRow}>
              <Text style={s.dlText}>{a.download.label}</Text>
              <Text style={s.dlPct}>{`${a.download.progress}%`}</Text>
            </View>
            <View style={s.dlTrack}>
              <View style={[s.dlFill, {width: `${Math.max(4, Math.min(100, a.download.progress))}%`}]} />
            </View>
          </View>
        )}

        <View style={s.body}>
          <View style={[s.screen, tab !== 'Home' && s.hidden]}>
            <HomeScreen a={a} go={t => setTab(t as Tab)} />
          </View>
          <View style={[s.screen, tab !== 'Chat' && s.hidden]}>
            <ChatScreen a={a} />
          </View>
          <View style={[s.screen, tab !== 'Tasks' && s.hidden]}>
            <TasksScreen refresh={refresh} />
          </View>
          <View style={[s.screen, tab !== 'Clients' && s.hidden]}>
            <ClientsScreen a={a} go={t => setTab(t as Tab)} refresh={refresh} />
          </View>
          <View style={[s.screen, tab !== 'More' && s.hidden]}>
            {page && (
              <Pressable style={s.back} onPress={() => setPage(null)}>
                <Text style={s.backText}>{`‹  More  ·  ${PAGE_TITLE[page]}`}</Text>
              </Pressable>
            )}
            <View style={[s.screen, page !== null && s.hidden]}>
              <MoreScreen open={setPage} onSetup={() => setSetup(true)} locked={missing.length} />
            </View>
            <View style={[s.screen, page !== 'Store' && s.hidden]}>
              <StoreScreen a={a} refresh={refresh} />
            </View>
            <View style={[s.screen, page !== 'Settings' && s.hidden]}>
              <SettingsScreen a={a} refresh={refresh} onStore={() => openPage('Store')} onSetup={() => setSetup(true)} />
            </View>
            <View style={[s.screen, page !== 'Help' && s.hidden]}>
              <HelpScreen />
            </View>
          </View>
        </View>

        <View style={s.tabs}>
          {TABS.map(t => {
            const active = tab === t;
            const color = active ? '#67e8f9' : '#64748b';
            return (
              <Pressable key={t} style={s.tabBtn} onPress={() => setTab(t)}>
                <View style={[s.indicator, active && s.indicatorActive]} />
                <TabIcon tab={t} color={color} />
                <Text style={[s.tab, active && s.active]}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const ic = StyleSheet.create({
  box: {height: 20, width: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 3},
});

const s = StyleSheet.create({
  page: {flex: 1},
  safe: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 8 : 8,
  },
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10},
  logo: {color: '#67e8f9', letterSpacing: 6, fontWeight: 'bold', fontSize: 15},
  dlCard: {
    backgroundColor: '#ffffff0d',
    borderColor: '#67e8f944',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  dlRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6},
  dlText: {color: '#e2e8f0', fontSize: 12, fontWeight: '600'},
  dlPct: {color: '#67e8f9', fontSize: 12, fontWeight: 'bold'},
  dlTrack: {height: 5, borderRadius: 3, backgroundColor: '#ffffff1a', overflow: 'hidden'},
  dlFill: {height: '100%', backgroundColor: '#22d3ee', borderRadius: 3},
  lock: {backgroundColor: '#f59e0b22', borderColor: '#f59e0b66', borderWidth: 1, borderRadius: 12, padding: 8, marginBottom: 10},
  lockText: {color: '#fcd34d', fontSize: 12},
  back: {paddingVertical: 8, marginBottom: 4},
  backText: {color: '#67e8f9', fontSize: 14, fontWeight: '600'},
  body: {flex: 1},
  screen: {flex: 1},
  hidden: {display: 'none'},
  tabs: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#ffffff14',
    paddingTop: 4,
    paddingBottom: 12,
  },
  tabBtn: {flex: 1, alignItems: 'center', paddingVertical: 4},
  indicator: {width: 24, height: 3, borderRadius: 2, marginBottom: 5, backgroundColor: 'transparent'},
  indicatorActive: {backgroundColor: '#67e8f9'},
  tab: {color: '#64748b', textAlign: 'center', fontWeight: '600', fontSize: 11},
  active: {color: '#67e8f9', fontWeight: 'bold'},
});
