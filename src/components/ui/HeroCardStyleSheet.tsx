import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet } from './BottomSheet';
import {
  HERO_CARD_PRESETS,
  HeroCard,
  getHeroCardPreset,
} from './HeroCard';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { HeroCardStyle } from '@/types/domain';
import { haptics } from '@/utils/haptics';

export interface HeroCardStyleSheetProps {
  visible: boolean;
  onClose: () => void;
  value: HeroCardStyle;
  onSelect: (next: HeroCardStyle) => void;
}

export function HeroCardStyleSheet({
  visible,
  onClose,
  value,
  onSelect,
}: HeroCardStyleSheetProps) {
  const { colors } = useTheme();
  const activePreset = getHeroCardPreset(value);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Card Finish"
      subtitle={activePreset.name}
      scrollable={false}
      maxHeightPct={0.56}
      scrimColor="rgba(0, 0, 0, 0.14)"
    >
      <View style={styles.grid}>
        {HERO_CARD_PRESETS.map((preset) => {
          const selected = preset.id === value;
          return (
            <View key={preset.id} style={styles.cellWrap}>
              <Pressable
                onPress={() => {
                  if (preset.id === value) return;
                  haptics.selection();
                  onSelect(preset.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${preset.name}, ${preset.subtitle}`}
                style={({ pressed }) => [
                  styles.cell,
                  { opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <View
                  style={[
                    styles.thumbFrame,
                    {
                      borderColor: selected ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <HeroCard
                    cardStyle={preset.id}
                    padding="none"
                    compact
                    style={styles.thumbCard}
                  >
                    <View style={styles.thumbInner}>
                      {selected ? (
                        <View style={[styles.checkBadge, { backgroundColor: colors.accent }]}>
                          <Check size={10} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      ) : null}
                    </View>
                  </HeroCard>
                </View>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    styles.boxLabel,
                    {
                      color: selected ? colors.accent : colors.textSecondary,
                      fontWeight: selected ? '600' : '500',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {preset.name}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -5,
    rowGap: SPACING.sm + 2,
    paddingBottom: SPACING.xs,
  },
  cellWrap: {
    width: '25%',
    paddingHorizontal: 5,
  },
  cell: {
    width: '100%',
    alignItems: 'center',
    gap: 5,
  },
  thumbFrame: {
    width: '100%',
    borderRadius: RADII.md + 1,
    borderWidth: 2,
    padding: 2,
  },
  thumbCard: {
    width: '100%',
  },
  thumbInner: {
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    padding: 4,
  },
  checkBadge: {
    width: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxLabel: {
    fontSize: 11,
    textAlign: 'center',
  },
});
