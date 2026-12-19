import React, {useEffect, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {WebView} from 'react-native-webview';
import {Client, daysQuiet, loadClients} from '../services/clients';

export default function City({
  ask,
  go,
  refresh,
}: {
  ask: (q: string) => void;
  go?: (t: string) => void;
  refresh?: string;
}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [picked, setPicked] = useState<Client | null>(null);
  const [review, setReview] = useState('');
  const webRef = useRef<WebView>(null);
  const ready = useRef(false);

  useEffect(() => {
    loadClients().then(setClients);
  }, [refresh]);

  const data = JSON.stringify(clients.map(c => ({name: c.name, notes: c.notes.length, days: daysQuiet(c)})));

  const syncCity = () => {
    if (!ready.current) return;
    webRef.current?.injectJavaScript(`window.setClients && window.setClients(${data}); true;`);
  };

  useEffect(() => {
    syncCity();
  }, [data]);

  const runDraft = (prompt: string) => {
    ask(prompt);
    go?.('Chat');
  };

  const button = (label: string, press: () => void) => (
    <Pressable onPress={press} style={cs.btn}>
      <Text style={cs.btnText}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
      <Text style={[cs.text, {fontSize: 22, fontWeight: 'bold'}]}>Client city</Text>
      <Text style={cs.sub}>
        {clients.length ? 'Cyan: recent · Amber: cooling · Red: quiet · Taller: more notes' : 'Say “Add client Luna Bakery”.'}
      </Text>

      <View style={cs.cityBox}>
        <WebView
          ref={webRef}
          source={{uri: 'file:///android_asset/city.html'}}
          originWhitelist={['*']}
          javaScriptEnabled
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          nestedScrollEnabled
          style={{backgroundColor: '#050914'}}
          onLoadEnd={() => {
            ready.current = true;
            syncCity();
          }}
          onMessage={e => setPicked(clients.find(c => c.name === e.nativeEvent.data) ?? null)}
        />
      </View>

      {picked && (
        <View style={cs.card}>
          <Text style={[cs.text, {fontWeight: 'bold', fontSize: 16}]}>{picked.name}</Text>
          <Text style={cs.sub}>{picked.notes.join('\n') || 'No notes yet'}</Text>
          {button('Draft follow-up', () =>
            runDraft(`Write a short friendly follow-up message to ${picked.name}. Notes: ${picked.notes.join('; ')}`),
          )}
          {button('Draft welcome', () => runDraft(`Write a short warm welcome message to ${picked.name}.`))}
        </View>
      )}

      <TextInput
        value={review}
        onChangeText={setReview}
        multiline
        placeholder="Paste a customer review…"
        placeholderTextColor="#64748b"
        style={cs.input}
      />
      {button('Draft review reply', () => {
        if (review.trim()) runDraft(`Write a warm, honest reply to this customer review: ${review.trim()}`);
      })}
    </ScrollView>
  );
}

const cs = StyleSheet.create({
  text: {color: '#f1f5f9', marginVertical: 4},
  sub: {color: '#94a3b8', fontSize: 13, marginBottom: 8},
  cityBox: {height: 300, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#ffffff14', marginBottom: 10},
  card: {backgroundColor: '#ffffff0d', borderRadius: 16, padding: 12, marginBottom: 10},
  input: {
    color: '#f1f5f9',
    backgroundColor: '#ffffff0d',
    borderColor: '#ffffff1f',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
    marginVertical: 8,
  },
  btn: {backgroundColor: '#3730a3', borderRadius: 14, padding: 12, marginVertical: 4},
  btnText: {color: '#fff', textAlign: 'center', fontWeight: '600'},
});
