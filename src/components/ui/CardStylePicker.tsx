import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import type {
  AccountCardColor,
  AccountCardIssuer,
  AccountCardPattern,
  AccountCardStyle,
} from '@/types/domain';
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
import {
  WalletCardPatternLayer,
  getWalletCard3DTokens,
  getWalletCardShadow,
} from './WalletCard';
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
    colors: ['obsidian', 'graphite', 'titanium', 'silver', 'porcelain', 'champagne', 'rosegold', 'bronze'],
  },
  {
    title: 'Banking Classics',
    colors: ['navy', 'slate', 'royal', 'sapphire', 'ocean', 'jade', 'forest', 'sage'],
  },
  {
    title: 'Executive',
    colors: ['crimson', 'cerise', 'rose', 'plum', 'amethyst', 'indigo', 'sunset', 'amber'],
  },
];

export interface CardStylePickerProps {
  value: AccountCardStyle;
  onChange: (next: AccountCardStyle) => void;
  collapsibleCustom?: boolean;
}

export function CardStylePicker({
  value,
  onChange,
  collapsibleCustom = false,
}: CardStylePickerProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isMobile = Platform.OS !== 'web';
  const [customExpanded, setCustomExpanded] = useState(false);
  const [previewPattern, setPreviewPattern] = useState<AccountCardPattern | null>(null);
  const selection = parseWalletCardStyle(value);
  const { color: selectedColor, pattern: selectedPattern, palette: activePalette, issuer: selectedIssuer } = selection;
  const showingCardFace = isWalletIssuerPreset(selection);
  const activePatternLabel =
    WALLET_CARD_PATTERNS.find((p) => p.pattern === selectedPattern)?.label ?? 'Guilloché';
  const previewPatternLabel = previewPattern
    ? (WALLET_CARD_PATTERNS.find((p) => p.pattern === previewPattern)?.label ?? '')
    : '';
  const miniShadow = getWalletCardShadow(isDark, true);
  const previewShadow = getWalletCardShadow(isDark, false);
  const activePalette3D = getWalletCard3DTokens(activePalette, null, isDark);
  const showCustomControls = !collapsibleCustom || customExpanded;
  const previewCardWidth = Math.min(windowWidth - 36, 380);
  const isPreviewSelected = !showingCardFace && previewPattern !== null && selectedPattern === previewPattern;
  const previewProgress = useSharedValue(0);

  useEffect(() => {
    if (previewPattern !== null) {
      if (reducedMotion) {
        previewProgress.value = 1;
      } else {
        previewProgress.value = 0;
        previewProgress.value = withTiming(1, {
          duration: 150,
          easing: Easing.out(Easing.cubic),
        });
      }
    } else {
      previewProgress.value = 0;
    }
  }, [previewPattern, previewProgress, reducedMotion]);

  const previewAnimStyle = useAnimatedStyle(() => ({
    opacity: previewProgress.value,
    transform: [{ scale: 0.94 + previewProgress.value * 0.06 }],
  }));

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
                  if (collapsibleCustom) {
                    haptics.selection();
                    if (issuer === null) {
                      if (active) {
                        setCustomExpanded((prev) => !prev);
                      } else {
                        onChange(selectWalletCardIssuer(value, null));
                        setCustomExpanded(true);
                      }
                      return;
                    }
                    setCustomExpanded(false);
                    if (!active || !showingCardFace) {
                      onChange(selectWalletCardIssuer(value, issuer));
                    }
                    return;
                  }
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
                {issuer ? (() => {
                  const issuer3D = getWalletCard3DTokens(activePalette, issuer, isDark);
                  return (
                    <View
                      style={[
                        styles.issuerChassis,
                        miniShadow,
                        {
                          backgroundColor: issuer3D.chassisBg,
                          borderTopColor: issuer3D.outerBorderTop,
                          borderLeftColor: issuer3D.outerBorderSide,
                          borderRightColor: issuer3D.outerBorderSide,
                          borderBottomColor: issuer3D.outerBorderBottom,
                        },
                      ]}
                    >
                      <View style={styles.issuerShell}>
                        <WalletIssuerArt issuer={issuer} fill />
                        <LinearGradient
                          pointerEvents="none"
                          colors={issuer3D.sheenColors}
                          locations={issuer3D.sheenLocations}
                          start={{ x: 0.06, y: 0 }}
                          end={{ x: 0.94, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        <View
                          pointerEvents="none"
                          style={[
                            StyleSheet.absoluteFill,
                            styles.miniInnerBevel,
                            {
                              borderRadius: 8,
                              borderTopColor: issuer3D.bevelTop,
                              borderLeftColor: issuer3D.bevelSide,
                              borderRightColor: issuer3D.bevelSide,
                              borderBottomColor: issuer3D.bevelBottom,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })() : (
                  <View
                    style={[
                      styles.issuerChassis,
                      miniShadow,
                      {
                        backgroundColor: activePalette3D.chassisBg,
                        borderTopColor: activePalette3D.outerBorderTop,
                        borderLeftColor: activePalette3D.outerBorderSide,
                        borderRightColor: activePalette3D.outerBorderSide,
                        borderBottomColor: activePalette3D.outerBorderBottom,
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={[activePalette.bg[0], activePalette.bg[1], activePalette.bg[2]]}
                      locations={[0, 0.55, 1]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.issuerShell}
                    >
                      <WalletCardPatternLayer pattern={selectedPattern} palette={activePalette} />
                      <LinearGradient
                        pointerEvents="none"
                        colors={activePalette3D.sheenColors}
                        locations={activePalette3D.sheenLocations}
                        start={{ x: 0.06, y: 0 }}
                        end={{ x: 0.94, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          styles.miniInnerBevel,
                          {
                            borderRadius: 8,
                            borderTopColor: activePalette3D.bevelTop,
                            borderLeftColor: activePalette3D.bevelSide,
                            borderRightColor: activePalette3D.bevelSide,
                            borderBottomColor: activePalette3D.bevelBottom,
                          },
                        ]}
                      />
                    </LinearGradient>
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
        {collapsibleCustom ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: customExpanded }}
            onPress={() => {
              haptics.selection();
              setCustomExpanded((prev) => !prev);
            }}
            style={({ pressed }) => [
              styles.expandRow,
              {
                backgroundColor: colors.background,
                borderColor: customExpanded ? colors.accent : colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <LinearGradient
              colors={[activePalette.bg[0], activePalette.bg[1], activePalette.bg[2]]}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.expandSwatch}
            />
            <View style={styles.expandCopy}>
              <Text style={[styles.expandTitle, { color: colors.textPrimary }]}>
                Customize finish & pattern
              </Text>
              <Text style={[styles.expandSub, { color: colors.textSecondary }]} numberOfLines={1}>
                {activePalette.label} · {activePatternLabel}
              </Text>
            </View>
            {customExpanded ? (
              <ChevronUp size={18} color={colors.textSecondary} strokeWidth={2} />
            ) : (
              <ChevronDown size={18} color={colors.textSecondary} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>

      {/* Card Finish Groups */}
      {showCustomControls ? (
      <>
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
                  const p3D = getWalletCard3DTokens(p, null, isDark);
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
                        <View
                          style={[
                            styles.swatchChassis,
                            miniShadow,
                            {
                              backgroundColor: p3D.chassisBg,
                              borderTopColor: p3D.outerBorderTop,
                              borderLeftColor: p3D.outerBorderSide,
                              borderRightColor: p3D.outerBorderSide,
                              borderBottomColor: p3D.outerBorderBottom,
                            },
                          ]}
                        >
                          <LinearGradient
                            colors={[p.bg[0], p.bg[1], p.bg[2]]}
                            locations={[0, 0.55, 1]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.swatchTile}
                          >
                            <View
                              pointerEvents="none"
                              style={[
                                StyleSheet.absoluteFill,
                                styles.miniInnerBevel,
                                {
                                  borderRadius: RADII.xs - 1,
                                  borderTopColor: p3D.bevelTop,
                                  borderLeftColor: p3D.bevelSide,
                                  borderRightColor: p3D.bevelSide,
                                  borderBottomColor: p3D.bevelBottom,
                                },
                              ]}
                            />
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

      {/* Card Design Patterns Grid */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleGroup}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>CARD DESIGN</Text>
            {isMobile ? (
              <Text style={[styles.previewHint, { color: colors.textTertiary }]}>
                · Hold to preview
              </Text>
            ) : null}
          </View>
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
                accessibilityHint={isMobile ? 'Hold to preview design at full size' : undefined}
                accessibilityState={{ selected: active }}
                delayLongPress={160}
                onPress={() => {
                  haptics.selection();
                  onChange(formatWalletCardStyle(selectedColor, item.pattern, selectedIssuer));
                }}
                onLongPress={
                  isMobile
                    ? () => {
                        haptics.medium();
                        setPreviewPattern(item.pattern);
                      }
                    : undefined
                }
                style={({ pressed }) => [styles.patternCell, pressed && { opacity: 0.82 }]}
              >
                <View
                  style={[
                    styles.patternRing,
                    { borderColor: active ? colors.accent : 'transparent' },
                  ]}
                >
                  <View
                    style={[
                      styles.patternChassis,
                      miniShadow,
                      {
                        backgroundColor: activePalette3D.chassisBg,
                        borderTopColor: activePalette3D.outerBorderTop,
                        borderLeftColor: activePalette3D.outerBorderSide,
                        borderRightColor: activePalette3D.outerBorderSide,
                        borderBottomColor: activePalette3D.outerBorderBottom,
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={[activePalette.bg[0], activePalette.bg[1], activePalette.bg[2]]}
                      locations={[0, 0.55, 1]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.patternPreview}
                    >
                      <WalletCardPatternLayer pattern={item.pattern} palette={activePalette} />
                      <LinearGradient
                        pointerEvents="none"
                        colors={activePalette3D.sheenColors}
                        locations={activePalette3D.sheenLocations}
                        start={{ x: 0.06, y: 0 }}
                        end={{ x: 0.94, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          styles.miniInnerBevel,
                          {
                            borderRadius: RADII.xs - 1,
                            borderTopColor: activePalette3D.bevelTop,
                            borderLeftColor: activePalette3D.bevelSide,
                            borderRightColor: activePalette3D.bevelSide,
                            borderBottomColor: activePalette3D.bevelBottom,
                          },
                        ]}
                      />
                    </LinearGradient>
                  </View>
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
      </>
      ) : null}

      {isMobile ? (
        <Modal
          visible={previewPattern !== null}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setPreviewPattern(null)}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss card design preview"
            onPress={() => setPreviewPattern(null)}
            style={styles.previewBackdrop}
          >
            {previewPattern ? (
              <Animated.View
                style={[styles.previewContent, { width: previewCardWidth }, previewAnimStyle]}
              >
                <Pressable onPress={(e) => e.stopPropagation()} style={styles.previewCardWrap}>
                  <View
                    style={[
                      styles.previewChassis,
                      previewShadow,
                      {
                        backgroundColor: activePalette3D.chassisBg,
                        borderTopColor: activePalette3D.outerBorderTop,
                        borderLeftColor: activePalette3D.outerBorderSide,
                        borderRightColor: activePalette3D.outerBorderSide,
                        borderBottomColor: activePalette3D.outerBorderBottom,
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={[activePalette.bg[0], activePalette.bg[1], activePalette.bg[2]]}
                      locations={[0, 0.55, 1]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.previewCardSurface}
                    >
                      <WalletCardPatternLayer pattern={previewPattern} palette={activePalette} />
                      <LinearGradient
                        pointerEvents="none"
                        colors={activePalette3D.sheenColors}
                        locations={activePalette3D.sheenLocations}
                        start={{ x: 0.06, y: 0 }}
                        end={{ x: 0.94, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          styles.previewInnerBevel,
                          {
                            borderTopColor: activePalette3D.bevelTop,
                            borderLeftColor: activePalette3D.bevelSide,
                            borderRightColor: activePalette3D.bevelSide,
                            borderBottomColor: activePalette3D.bevelBottom,
                          },
                        ]}
                      />
                    </LinearGradient>
                  </View>

                  <View
                    style={[
                      styles.previewFooter,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.previewMeta}>
                      <Text style={[styles.previewTitle, { color: colors.textPrimary }]}>
                        {previewPatternLabel}
                      </Text>
                      <Text style={[styles.previewSubtitle, { color: colors.textSecondary }]}>
                        {activePalette.label} finish
                      </Text>
                    </View>

                    <View style={styles.previewActions}>
                      {isPreviewSelected ? (
                        <View style={[styles.previewSelectedBadge, { backgroundColor: colors.accentSoft }]}>
                          <Check size={13} color={colors.accent} strokeWidth={2.6} />
                          <Text style={[styles.previewActionText, { color: colors.accent }]}>
                            Selected
                          </Text>
                        </View>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Apply ${previewPatternLabel} design`}
                          onPress={() => {
                            haptics.selection();
                            onChange(
                              formatWalletCardStyle(selectedColor, previewPattern, selectedIssuer),
                            );
                            setPreviewPattern(null);
                          }}
                          style={({ pressed }) => [
                            styles.previewApplyBtn,
                            {
                              backgroundColor: colors.accentSoft,
                              borderColor: colors.accent,
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <Text style={[styles.previewActionText, { color: colors.accent }]}>
                            Use Design
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </Pressable>
                <Text style={styles.previewDismissHint}>Tap anywhere outside to close</Text>
              </Animated.View>
            ) : null}
          </Pressable>
        </Modal>
      ) : null}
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
    gap: SPACING.xs,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  previewHint: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 14,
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
  issuerChassis: {
    width: '100%',
    borderRadius: 9,
    borderWidth: 1,
    paddingBottom: 1.5,
  },
  issuerShell: {
    width: '100%',
    aspectRatio: WALLET_CARD_ASPECT_RATIO,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  miniInnerBevel: {
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 1,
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
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    borderWidth: 1,
    marginTop: 2,
  },
  expandSwatch: {
    width: 30,
    height: 20,
    borderRadius: 5,
  },
  expandCopy: {
    flex: 1,
    gap: 1,
  },
  expandTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
  },
  expandSub: {
    fontSize: 11.5,
    lineHeight: 15,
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
  swatchChassis: {
    width: '100%',
    borderRadius: RADII.xs,
    borderWidth: 1,
    paddingBottom: 1.5,
  },
  swatchTile: {
    width: '100%',
    height: 30,
    borderRadius: RADII.xs - 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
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
  patternChassis: {
    width: '100%',
    borderRadius: RADII.xs,
    borderWidth: 1,
    paddingBottom: 1.5,
  },
  patternPreview: {
    width: '100%',
    height: 42,
    borderRadius: RADII.xs - 1,
    overflow: 'hidden',
    position: 'relative',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 7, 10, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  previewContent: {
    alignItems: 'center',
    gap: 12,
  },
  previewCardWrap: {
    width: '100%',
    gap: 12,
  },
  previewChassis: {
    width: '100%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    paddingBottom: 3,
  },
  previewCardSurface: {
    width: '100%',
    aspectRatio: WALLET_CARD_ASPECT_RATIO,
    borderRadius: RADII.lg - 1,
    overflow: 'hidden',
    position: 'relative',
  },
  previewInnerBevel: {
    borderRadius: RADII.lg - 1,
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 1,
  },
  previewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewMeta: {
    flex: 1,
    gap: 1,
  },
  previewTitle: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  previewSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewSelectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  previewApplyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  previewActionText: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  previewDismissHint: {
    color: 'rgba(255, 255, 255, 0.62)',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
});
