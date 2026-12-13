import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Keyboard, Mic, Square, Volume2 } from 'lucide-react-native';
import Animated, {
  FadeIn, useAnimatedStyle, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/theme';

const amplitudes = [0.24, 0.51, 0.85, 0.66, 1, 0.55, 0.77, 0.43, 0.19];

function Bar({ level, amplitude }: { level: SharedValue<number>; amplitude: number }) {
  const { colors } = useTheme();
  const motion = useAnimatedStyle(() => ({
    transform: [{ scaleY: withTiming(0.14 + amplitude * (0.12 + 0.74 * level.get()), { duration: 90 }) }],
  }));
  return <Animated.View style={[styles.bar, { backgroundColor: colors.onAccent }, motion]} />;
}

interface VoiceOrbProps {
  listening: boolean;
  speaking: boolean;
  busy: boolean;
  disabled: boolean;
  typedOnly: boolean;
  label: string;
  level: SharedValue<number>;
  onPress: () => void;
}

export function VoiceOrb({ listening, speaking, busy, disabled, typedOnly, label, level, onPress }: VoiceOrbProps) {
  const { colors, reducedMotion } = useTheme();
  const active = listening || speaking;
  const halo = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(listening && !reducedMotion ? 1.05 + 0.19 * level.get() : 1, { duration: 120 }) }],
  }));
  const ink = active ? colors.onAccent : colors.textInverse;
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.touch, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Animated.View style={[styles.halo, { backgroundColor: colors.accentSoft }, halo]} />
      <View style={[styles.disc, { backgroundColor: active ? colors.accent : colors.textPrimary }]}>
        {busy ? (
          <ActivityIndicator color={ink} />
        ) : listening && !reducedMotion ? (
          <Animated.View entering={FadeIn.duration(120)} style={styles.wave}>
            {amplitudes.map((amplitude, i) => <Bar key={i} level={level} amplitude={amplitude} />)}
          </Animated.View>
        ) : speaking ? (
          <Volume2 color={ink} size={34} />
        ) : listening ? (
          <Square color={ink} fill={ink} size={23} />
        ) : typedOnly ? (
          <Keyboard color={ink} size={36} />
        ) : (
          <Mic color={ink} size={37} strokeWidth={1.9} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { width: 142, height: 142, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  halo: { position: 'absolute', width: 114, height: 114, borderRadius: 57 },
  disc: { alignItems: 'center', justifyContent: 'center', width: 92, height: 92, borderRadius: 46 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bar: { width: 4, height: 44, borderRadius: 2 },
});
