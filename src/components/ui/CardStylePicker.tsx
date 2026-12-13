import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import type { AccountCardStyle } from '@/types/domain';
import {
  RADII,
  TYPOGRAPHY,
  WALLET_CARD_COLORS,
  WALLET_CARD_PALETTES,
  WALLET_CARD_PATTERNS,
  formatWalletCardStyle,
  parseWalletCardStyle,
  useTheme,
} from '@/theme';
import { haptics } from '@/utils/haptics';
import { WalletCardPatternLayer } from './WalletCard';

export interface CardStylePickerProps {
  value: AccountCardStyle;
  onChange: (next: AccountCardStyle) => void;
}

export function CardStylePicker({ value, onChange }: CardStylePickerProps) {
  const { colors } = useTheme();
  const { color: selectedColor, pattern: selectedPattern, palette: activePalette } =
    parseWalletCardStyle(value);

  return (
    <View style={styles.root}>
      {/* Color Finish Swatches */}
      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Card Finish</Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            {activePalette.label}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.swatchRow}
        >
          {WALLET_CARD_COLORS.map((item) => {
            const p = WALLET_CARD_PALETTES[item.color];
            const active = selectedColor === item.color;
            return (
              <Pressable
                key={item.color}
                accessibilityRole="button"
                accessibilityLabel={`${item.label} card finish`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.selection();
                  onChange(formatWalletCardStyle(item.color, selectedPattern));
                }}
                style={styles.swatchItem}
              >
                <View
                  style={[
                    styles.swatchRing,
                    {
                      borderColor: active ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[p.bg[0], p.bg[1], p.bg[2]]}
                    locations={[0, 0.55, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[
                      styles.swatchTile,
                      { borderColor: p.isLight ? colors.borderStrong : p.border },
                    ]}
                  >
                    {active ? (
                      <View
                        style={[
                          styles.checkBadge,
                          {
                            backgroundColor: p.isLight
                              ? 'rgba(9,9,11,0.12)'
                              : 'rgba(255,255,255,0.22)',
                          },
                        ]}
                      >
                        <Check size={13} color={p.text} strokeWidth={2.8} />
                      </View>
                    ) : null}
                  </LinearGradient>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.swatchLabel,
                    {
                      color: active ? colors.accent : colors.textSecondary,
                      fontWeight: active ? '600' : '500',
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Card Design Patterns */}
      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Card Design</Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            {WALLET_CARD_PATTERNS.find((p) => p.pattern === selectedPattern)?.label ?? 'Guilloché'}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.patternRow}
        >
          {WALLET_CARD_PATTERNS.map((item) => {
            const active = selectedPattern === item.pattern;
            return (
              <Pressable
                key={item.pattern}
                accessibilityRole="button"
                accessibilityLabel={`${item.label} card design`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.selection();
                  onChange(formatWalletCardStyle(selectedColor, item.pattern));
                }}
                style={styles.patternItem}
              >
                <View
                  style={[
                    styles.patternRing,
                    {
                      borderColor: active ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[activePalette.bg[0], activePalette.bg[1], activePalette.bg[2]]}
                    locations={[0, 0.55, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[
                      styles.patternPreview,
                      {
                        borderColor: activePalette.isLight
                          ? colors.borderStrong
                          : activePalette.border,
                      },
                    ]}
                  >
                    <WalletCardPatternLayer pattern={item.pattern} palette={activePalette} />
                  </LinearGradient>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.swatchLabel,
                    {
                      color: active ? colors.accent : colors.textSecondary,
                      fontWeight: active ? '600' : '500',
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  section: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
    paddingRight: 8,
  },
  swatchItem: {
    alignItems: 'center',
    gap: 5,
    width: 58,
  },
  swatchRing: {
    padding: 2,
    borderRadius: RADII.sm + 2,
    borderWidth: 2,
  },
  swatchTile: {
    width: 48,
    height: 34,
    borderRadius: RADII.xs + 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  checkBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  patternRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
    paddingRight: 8,
  },
  patternItem: {
    alignItems: 'center',
    gap: 5,
    width: 78,
  },
  patternRing: {
    padding: 2,
    borderRadius: RADII.sm + 2,
    borderWidth: 2,
  },
  patternPreview: {
    width: 70,
    height: 44,
    borderRadius: RADII.xs + 2,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
});
