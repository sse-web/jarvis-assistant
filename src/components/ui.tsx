import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

export const C = {text: '#f1f5f9', dim: '#94a3b8', card: '#ffffff10', accent: '#22d3ee', line: '#334155', danger: '#ef4444'};

export const Card = ({title, children, onPress}: {title?: string; children: React.ReactNode; onPress?: () => void}) => (
  <Pressable style={s.card} onPress={onPress}>
    {!!title && <Text style={s.small}>{title}</Text>}
    {children}
  </Pressable>
);

export const Chip = ({label, on, onPress}: {label: string; on?: boolean; onPress?: () => void}) => (
  <Pressable style={[s.chip, on && s.on]} onPress={onPress}>
    <Text style={s.small}>{label}</Text>
  </Pressable>
);

export function Segment<T extends string | number | boolean>({value, options, onChange}:
  {value: T; options: [string, T][]; onChange: (v: T) => void}) {
  return (
    <View style={s.seg}>
      {options.map(([label, v]) => (
        <Pressable key={label} style={[s.chip, value === v && s.on]} onPress={() => onChange(v)}>
          <Text style={s.small}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const Button = ({label, onPress, danger}: {label: string; onPress: () => void; danger?: boolean}) => (
  <Pressable onPress={onPress} style={[s.button, danger && {backgroundColor: '#7f1d1d'}]}>
    <Text style={{color: '#fff', textAlign: 'center'}}>{label}</Text>
  </Pressable>
);

export const s = StyleSheet.create({
  card: {backgroundColor: C.card, borderRadius: 18, padding: 14, marginBottom: 10},
  chip: {borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8},
  on: {borderColor: C.accent, backgroundColor: '#22d3ee22'},
  seg: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
  small: {color: C.dim, fontSize: 12},
  text: {color: C.text, fontSize: 16},
  title: {color: C.text, fontSize: 24, marginVertical: 10},
  button: {backgroundColor: '#3730a3', borderRadius: 16, padding: 12, marginVertical: 4},
  input: {color: '#fff', backgroundColor: C.card, borderRadius: 24, paddingHorizontal: 18, marginVertical: 6},
});
