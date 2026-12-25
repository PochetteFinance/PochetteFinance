import React, { type ComponentProps } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type DerivedValue } from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { useTheme } from '@/theme';

interface SelectionLabelProps extends ComponentProps<typeof Text> {
  selected: boolean;
  interactiveEmphasis?: DerivedValue<number | null>;
  selectedStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}

const LABEL_FADE = { duration: 140, easing: Easing.out(Easing.quad) };

export function SelectionLabel({
  selected,
  interactiveEmphasis,
  style,
  selectedStyle,
  containerStyle,
  children,
  ...textProps
}: SelectionLabelProps) {
  const { reducedMotion } = useTheme();
  const emphasis = useSharedValue(selected ? 1 : 0);

  useAnimatedReaction(
    () => ({ target: selected ? 1 : 0, interactive: interactiveEmphasis?.value ?? null }),
    (current, previous) => {
      if (reducedMotion) {
        emphasis.set(current.target);
      } else if (current.interactive !== null) {
        emphasis.set(current.interactive);
      } else if (previous?.target !== current.target || previous.interactive !== null) {
        emphasis.set(withTiming(current.target, LABEL_FADE));
      }
    },
  );

  const baseLayer = useAnimatedStyle(() => ({ opacity: 1 - emphasis.value }));
  const selectedLayer = useAnimatedStyle(() => ({ opacity: emphasis.value }));

  return (
    <View pointerEvents="none" style={[styles.container, containerStyle]}>
      {/* The selected face sets the label width for both layers. */}
      <Animated.View style={selectedLayer}>
        <Text {...textProps} style={[style, selectedStyle]}>{children}</Text>
      </Animated.View>
      <Animated.View
        style={[StyleSheet.absoluteFill, baseLayer]}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text {...textProps} style={style}>{children}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ container: { maxWidth: '100%' } });
