import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text} from 'react-native';
import {LinearGradient} from 'expo-linear-gradient';
import type {Phase} from '../useAssistant';

const COLORS: Record<Phase, [string, string]> = {
  idle: ['#22d3ee', '#4f46e5'],
  listening: ['#34d399', '#06b6d4'],
  thinking: ['#c084fc', '#6366f1'],
  speaking: ['#f472b6', '#8b5cf6'],
};

const LABELS: Record<Phase, string> = {
  idle: 'TALK',
  listening: 'LISTENING',
  thinking: 'STOP',
  speaking: 'STOP',
};

export default function Orb({phase, rms = 0, onPress}: {phase: Phase; rms?: number; onPress: () => void}) {
  const spin = useRef(new Animated.Value(0)).current;
  const voiceScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: phase === 'idle' ? 9000 : 1800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, spin]);

  useEffect(() => {
    const target = phase === 'listening' ? 1 + rms * 0.28 : 1;
    Animated.timing(voiceScale, {
      toValue: target,
      duration: 80,
      useNativeDriver: true,
    }).start();
  }, [rms, phase, voiceScale]);

  const rotate = spin.interpolate({inputRange: [0, 1], outputRange: ['0deg', '360deg']});
  const idleScale = spin.interpolate({inputRange: [0, 0.5, 1], outputRange: [1, 1.07, 1]});

  return (
    <Pressable
      style={({pressed}) => [s.area, pressed && {transform: [{scale: 0.94}], opacity: 0.9}]}
      onPress={onPress}
      accessibilityLabel="Talk to Spectrum">
      {[200, 164].map((size, i) => (
        <Animated.View
          key={size}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size * 0.44,
            borderWidth: 1.5,
            borderColor: COLORS[phase][i],
            transform: [{rotate}, {scale: phase === 'listening' ? voiceScale : idleScale}],
          }}
        />
      ))}
      <Animated.View style={{transform: [{scale: voiceScale}]}}>
        <LinearGradient colors={COLORS[phase]} style={s.core}>
          <Text style={s.label}>{LABELS[phase]}</Text>
        </LinearGradient>
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  area: {height: 230, alignItems: 'center', justifyContent: 'center'},
  core: {width: 126, height: 126, borderRadius: 63, alignItems: 'center', justifyContent: 'center'},
  label: {color: '#fff', fontWeight: 'bold', letterSpacing: 2, fontSize: 12},
});
