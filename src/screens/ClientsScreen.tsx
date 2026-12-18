import React, {useState} from 'react';
import {ScrollView, TextInput} from 'react-native';
import City from '../components/City';
import {Button, s} from '../components/ui';
import {addClients} from '../services/clients';
import type {useAssistant} from '../useAssistant';

export default function ClientsScreen({
  a,
  go,
  refresh,
}: {
  a: ReturnType<typeof useAssistant>;
  go: (t: string) => void;
  refresh?: string;
}) {
  const [typed, setTyped] = useState('');
  const [version, setVersion] = useState(0);
  const add = async () => {
    if (!typed.trim()) return;
    await addClients(typed.split(/\s*(?:,|\band\b)\s*/i));
    setTyped('');
    setVersion(v => v + 1);
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <TextInput
        style={s.input}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={add}
        placeholder="Add clients (names, comma separated)"
        placeholderTextColor="#64748b"
      />
      <Button label="Add" onPress={add} />
      <City
        refresh={`${refresh ?? ''}:${version}`}
        go={go}
        ask={q => {
          if (a.phase === 'idle') {
            go('Chat');
            a.ask(q);
          }
        }}
      />
    </ScrollView>
  );
}
