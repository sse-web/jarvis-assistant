import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import {Client, daysQuiet, loadClients} from '../services/clients';

export default function City({ask}: {ask: (q: string) => void}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [picked, setPicked] = useState<Client | null>(null);
  const [review, setReview] = useState('');
  useEffect(() => {loadClients().then(setClients);}, []);
  const white = {color: '#f1f5f9', marginVertical: 6};
  const button = (label: string, press: () => void) => (
    <Pressable onPress={press} style={{backgroundColor: '#3730a3', borderRadius: 16, padding: 12, marginVertical: 4}}>
      <Text style={{color: '#fff', textAlign: 'center'}}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView>
      <Text style={[white, {fontSize: 24}]}>Client city</Text>
      <Text style={white}>{clients.length ? 'Cyan: recent · Amber: cooling · Red: quiet' : 'Say “Add client Luna Bakery”.'}</Text>
      <View style={{flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8}}>
        {clients.map(c => (
          <Pressable key={c.name} onPress={() => setPicked(c)} style={{width: 60, alignItems: 'center'}}>
            <View style={{width: 34, height: 40 + Math.min(c.notes.length, 10) * 12, borderRadius: 6,
              backgroundColor: daysQuiet(c) > 30 ? '#b91c1c' : daysQuiet(c) > 7 ? '#f59e0b' : '#22d3ee'}} />
            <Text numberOfLines={1} style={{color: '#94a3b8', fontSize: 11}}>{c.name}</Text>
          </Pressable>
        ))}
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
