import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {WebView} from 'react-native-webview';
import {Client, daysQuiet, loadClients} from '../services/clients';

export default function City({ask}: {ask: (q: string) => void}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [picked, setPicked] = useState<Client | null>(null);
  const [review, setReview] = useState('');
  useEffect(() => {loadClients().then(setClients);}, []);
  const white = {color: '#f1f5f9', marginVertical: 6};
  const data = JSON.stringify(clients.map(c => ({name: c.name, notes: c.notes.length, days: daysQuiet(c)})));
  const button = (label: string, press: () => void) => (
    <Pressable onPress={press} style={{backgroundColor: '#3730a3', borderRadius: 16, padding: 12, marginVertical: 4}}>
      <Text style={{color: '#fff', textAlign: 'center'}}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView>
      <Text style={[white, {fontSize: 24}]}>Client city</Text>
      <Text style={white}>{clients.length ? 'Cyan: recent · Amber: cooling · Red: quiet · Taller: more notes' : 'Say “Add client Luna Bakery”.'}</Text>
      <View style={{height: 320, borderRadius: 18, overflow: 'hidden'}}>
        <WebView
          source={{uri: 'file:///android_asset/city.html'}}
          originWhitelist={['*']}
          javaScriptEnabled
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          style={{backgroundColor: '#050914'}}
          onLoadEnd={() => {}}
          injectedJavaScript={`setTimeout(function(){window.setClients(${data});},300);true;`}
          key={data}
          onMessage={e => setPicked(clients.find(c => c.name === e.nativeEvent.data) ?? null)}
        />
      </View>
      {picked && (
        <View>
          <Text style={white}>{`${picked.name}\n${picked.notes.join('\n') || 'No notes yet'}`}</Text>
          {button('Draft follow-up', () => ask(`Write a short friendly follow-up message to ${picked.name}. Notes: ${picked.notes.join('; ')}`))}
          {button('Draft welcome', () => ask(`Write a short warm welcome message to ${picked.name}.`))}
        </View>
      )}
      <TextInput value={review} onChangeText={setReview} multiline placeholder="Paste a customer review" placeholderTextColor="#64748b" style={white} />
      {button('Draft review reply', () => review.trim() && ask(`Write a warm, honest reply to this customer review: ${review}`))}
    </ScrollView>
  );
}
