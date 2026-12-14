import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, Wallet } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import type { AccountCardColor, AccountCardIssuer, AccountCardStyle } from '@/types/domain';
import {
  RADII,
  SPACING,
  TYPOGRAPHY,
  WALLET_CARD_ASPECT_RATIO,
  WALLET_CARD_ISSUERS,
  WALLET_CARD_PALETTES,
  WALLET_CARD_PATTERNS,
  formatWalletCardStyle,
  isWalletIssuerPreset,
  parseWalletCardStyle,
  selectWalletCardIssuer,
  useTheme,
} from '@/theme';
import { haptics } from '@/utils/haptics';
import { WalletCardPatternLayer } from './WalletCard';
import { WalletIssuerArt } from './WalletIssuerArt';

const ISSUER_CHOICES: readonly { issuer: AccountCardIssuer | null; label: string }[] = [
  { issuer: null, label: 'Custom' },
  ...(Object.keys(WALLET_CARD_ISSUERS) as AccountCardIssuer[]).map(issuer => ({
    issuer,
    label: WALLET_CARD_ISSUERS[issuer].label,
  })),
];

const FINISH_GROUPS: readonly {
  title: string;
  colors: readonly AccountCardColor[];
}[] = [
  {
    title: 'Metals & Neutrals',
    colors: ['obsidian', 'graphite', 'silver', 'porcelain', 'champagne', 'bronze'],
  },
  {
    title: 'Banking Classics',
    colors: ['slate', 'royal', 'jade', 'ocean'],
  },
  {
    title: 'Executive',
    colors: ['crimson', 'cerise', 'rose', 'amethyst', 'sunset'],
  },
];

export interface CardStylePickerProps {
  value: AccountCardStyle;
  onChange: (next: AccountCardStyle) => void;
}

export function CardStylePicker({ value, onChange }: CardStylePickerProps) {
  const { colors } = useTheme();
  const selection = parseWalletCardStyle(value);
  const { color: selectedColor, pattern: selectedPattern, palette: activePalette, issuer: selectedIssuer } = selection;
  const showingCardFace = isWalletIssuerPreset(selection);
  const activePatternLabel =
    WALLET_CARD_PATTERNS.find((p) => p.pattern === selectedPattern)?.label ?? 'Guilloché';

  return (
    <View style={styles.root}>
      <View style={[styles.sectionCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
        <Text style={[styles.issuerHeading, { color: colors.textPrimary }]}>Card issuer</Text>
        <View accessibilityRole="radiogroup" style={styles.issuerGrid}>
          {ISSUER_CHOICES.map(({ issuer, label }) => {
            const active = selectedIssuer === issuer;
            return (
              <Pressable
                key={issuer ?? 'custom'}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: active }}
                onPress={() => {
                  if (active && (!issuer || showingCardFace)) return;
                  haptics.selection();
                  onChange(selectWalletCardIssuer(value, issuer));
                }}
                style={({ pressed }) => [
                  styles.issuerOption,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.background,
                    borderColor: active ? colors.accent : colors.border,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                {issuer ? (
                  <WalletIssuerArt issuer={issuer} />
                ) : (
                  <View style={[styles.customFace, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                    <Wallet size={22} color={colors.textSecondary} />
                  </View>
                )}
                <View style={styles.issuerCaption}>
                  <Text style={[styles.issuerLabel, { color: colors.textPrimary }]}>{label}</Text>
                  {active && <Check size={13} color={colors.accent} strokeWidth={2.5} />}
                </View>
              </Pressable>
            );
          })}
        </View>
        {selectedIssuer && !showingCardFace ? (
          <Text style={[styles.issuerHint, { color: colors.textSecondary }]}>
            Tap {WALLET_CARD_ISSUERS[selectedIssuer].label} again to restore its card face.
          </Text>
        ) : null}
      </View>

      {/* Card Finish Groups */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <View style={styles.sectionHeader}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>CARD FINISH</Text>
          {!showingCardFace && (
            <View style={[styles.activePill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.activePillText, { color: colors.accent }]}>
                {activePalette.label}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.groupsWrap}>
          {FINISH_GROUPS.map((group, groupIdx) => (
            <View
              key={group.title}
              style={[
                styles.groupBlock,
                groupIdx > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.hairline,
                  paddingTop: SPACING.sm,
                },
              ]}
            >
              <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
                {group.title}
              </Text>
              <View style={styles.swatchGrid}>
                {group.colors.map((colorKey) => {
                  const p = WALLET_CARD_PALETTES[colorKey];
                  const active = !showingCardFace && selectedColor === colorKey;
                  return (
                    <Pressable
                      key={colorKey}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.label} card finish`}
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        haptics.selection();
                        onChange(formatWalletCardStyle(colorKey, selectedPattern, selectedIssuer));
                      }}
                      style={styles.swatchCell}
                    >
                      <View
                        style={[
                          styles.swatchRing,
                          { borderColor: active ? colors.accent : 'transparent' },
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
                              <Check size={12} color={p.text} strokeWidth={2.8} />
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
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Card Design Patterns Grid (4 columns × 2 rows) */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <View style={styles.sectionHeader}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>CARD DESIGN</Text>
          {!showingCardFace && (
            <View style={[styles.activePill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.activePillText, { color: colors.accent }]}>
                {activePatternLabel}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.patternGrid}>
          {WALLET_CARD_PATTERNS.map((item) => {
            const active = !showingCardFace && selectedPattern === item.pattern;
            return (
              <Pressable
                key={item.pattern}
                accessibilityRole="button"
                accessibilityLabel={`${item.label} card design`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  haptics.selection();
                  onChange(formatWalletCardStyle(selectedColor, item.pattern, selectedIssuer));
                }}
                style={styles.patternCell}
              >
                <View
                  style={[
                    styles.patternRing,
                    { borderColor: active ? colors.accent : 'transparent' },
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
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: SPACING.sm,
  },
  sectionCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  issuerHeading: {
    fontSize: 15,
    fontWeight: '700',
  },
  issuerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  issuerOption: {
    flexBasis: '46%',
    flexGrow: 1,
    gap: 5,
    padding: 6,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  customFace: {
    width: '100%',
    aspectRatio: WALLET_CARD_ASPECT_RATIO,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  issuerCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingHorizontal: 2,
  },
  issuerLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    minWidth: 0,
  },
  issuerHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  activePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  activePillText: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 14,
  },
  groupsWrap: {
    gap: SPACING.sm,
  },
  groupBlock: {
    gap: 8,
  },
  groupTitle: {
    fontSize: 11.5,
    fontWeight: '500',
    lineHeight: 15,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  swatchCell: {
    width: '22.8%',
    minWidth: 64,
    alignItems: 'center',
    gap: 4,
  },
  swatchRing: {
    width: '100%',
    padding: 2,
    borderRadius: RADII.sm,
    borderWidth: 2,
  },
  swatchTile: {
    width: '100%',
    height: 32,
    borderRadius: RADII.xs,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  checkBadge: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  patternGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  patternCell: {
    width: '22.8%',
    minWidth: 64,
    alignItems: 'center',
    gap: 4,
  },
  patternRing: {
    width: '100%',
    padding: 2,
    borderRadius: RADII.sm,
    borderWidth: 2,
  },
  patternPreview: {
    width: '100%',
    height: 44,
    borderRadius: RADII.xs,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
});
