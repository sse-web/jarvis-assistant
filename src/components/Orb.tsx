import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import type {Phase} from '../useAssistant';

const COLORS: Record<Phase, [string, string]> = {
  idle: ['#22d3ee', '#4f46e5'], listening: ['#34d399', '#06b6d4'],
  thinking: ['#c084fc', '#6366f1'], speaking: ['#f472b6', '#8b5cf6'],
};

export default function Orb({phase, onPress}: {phase: Phase; onPress: () => void}) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, {toValue: 1, duration: phase === 'idle' ? 9000 : 1800, easing: Easing.linear, useNativeDriver: true}));
    loop.start();
    return () => loop.stop();
  }, [phase, spin]);
  const rotate = spin.interpolate({inputRange: [0, 1], outputRange: ['0deg', '360deg']});
  const scale = spin.interpolate({inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 1]});

  return (
    <Pressable style={s.area} onPress={onPress} accessibilityLabel="Talk to Spectrum">
      {[200, 164].map((size, i) => (
        <Animated.View key={size} style={{position: 'absolute', width: size, height: size, borderRadius: size * 0.44,
          borderWidth: 1.5, borderColor: COLORS[phase][i], transform: [{rotate}, {scale}]}} />
      ))}
      <LinearGradient colors={COLORS[phase]} style={s.core}>
        <Text style={s.label}>{phase === 'idle' ? 'TALK' : phase.toUpperCase()}</Text>
      </LinearGradient>
    </Pressable>
  );
}

const s = StyleSheet.create({
  area: {height: 230, alignItems: 'center', justifyContent: 'center'},
  core: {width: 126, height: 126, borderRadius: 63, alignItems: 'center', justifyContent: 'center'},
  label: {color: '#fff', fontWeight: 'bold', letterSpacing: 2, fontSize: 12},
});
