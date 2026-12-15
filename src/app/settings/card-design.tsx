import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ScrubLineChart } from '@/components/charts';
import {
  AnimatedBalance,
  HERO_CARD_PRESETS,
  HeroCard,
  SegmentedControl,
  getHeroCardPreset,
  resolveHeroCardTone,
  type HeroCardPreset,
} from '@/components/ui';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { safeGoBack, useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { HeroCardStyle } from '@/types/domain';
import type { TimeSeriesPoint } from '@/types/analytics';
import { haptics } from '@/utils/haptics';

type PreviewBalanceMode = 'available' | 'net_worth';

const PREVIEW_MODE_OPTIONS: readonly { value: PreviewBalanceMode; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'net_worth', label: 'Net Worth' },
];

const PREVIEW_SPARKLINE: TimeSeriesPoint[] = [
  { key: '1', label: 'Week 1', dateIso: '2026-01-01', valueMinor: 1124000 },
  { key: '2', label: 'Week 2', dateIso: '2026-01-05', valueMinor: 1189500 },
  { key: '3', label: 'Week 3', dateIso: '2026-01-10', valueMinor: 1162000 },
  { key: '4', label: 'Week 4', dateIso: '2026-01-15', valueMinor: 1245000 },
  { key: '5', label: 'Week 5', dateIso: '2026-01-20', valueMinor: 1218000 },
  { key: '6', label: 'Week 6', dateIso: '2026-01-25', valueMinor: 1296000 },
  { key: '7', label: 'Today', dateIso: '2026-01-30', valueMinor: 1348500 },
];

export default function CardDesignScreen() {
  const { colors, isDark } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);

  const settings = useFinanceStore((s) => s.settings);
  const accounts = useFinanceStore((s) => s.accounts);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [previewMode, setPreviewMode] = useState<PreviewBalanceMode>('available');

  const selectedStyle: HeroCardStyle = settings.heroCardStyle ?? 'carbon_classic';
  const activePreset = getHeroCardPreset(selectedStyle);
  const activeTone = resolveHeroCardTone(selectedStyle, isDark);
  const heroIsDark = activeTone === 'dark';
  const heroIsLightFixed = activePreset.surfaceTone === 'light';

  const previewAmountMinor = useMemo(() => {
    const activeAccounts = accounts.filter((a) => !a.isArchived && a.deletedAt == null);
    if (activeAccounts.length === 0) return 1348500;
    const total = activeAccounts
      .filter((a) => (previewMode === 'net_worth' ? a.includeInNetWorth : true))
      .reduce((sum, a) => sum + a.currentBalanceMinor, 0);
    return total;
  }, [accounts, previewMode]);

  const sparklineColor =
    previewMode === 'net_worth'
      ? activePreset.surfaceTone === 'theme'
        ? colors.income
        : activePreset.netWorthLineColor
      : activePreset.surfaceTone === 'theme'
        ? colors.textPrimary
        : activePreset.spendingLineColor;

  const handleSelect = async (preset: HeroCardPreset) => {
    if (preset.id === selectedStyle) return;
    haptics.selection();
    await updateSettings({ heroCardStyle: preset.id });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Overview Card" backFallback="/settings" maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Overview Card</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={isDesktop}
      >
        {/* Live Hero Card Preview */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Live Preview · {activePreset.name}
        </Text>

        <HeroCard cardStyle={selectedStyle} padding="lg">
          <View style={styles.previewTopRow}>
            <View style={{ width: 176, maxWidth: '100%' }}>
              <SegmentedControl
                options={PREVIEW_MODE_OPTIONS}
                value={previewMode}
                onChange={setPreviewMode}
                size="sm"
                onDarkSurface={heroIsDark}
                onLightSurface={heroIsLightFixed}
              />
            </View>
            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: heroIsDark
                    ? 'rgba(255, 255, 255, 0.72)'
                    : heroIsLightFixed
                      ? 'rgba(18, 20, 25, 0.72)'
                      : colors.textSecondary,
                },
              ]}
            >
              This Month
            </Text>
          </View>

          <View style={{ marginTop: SPACING.md }}>
            <AnimatedBalance
              amountMinor={previewAmountMinor}
              currencyCode={settings.baseCurrency}
              masked={settings.hideBalances}
              size="hero"
              onDarkSurface={heroIsDark}
              onLightSurface={heroIsLightFixed}
            />
          </View>

          <View style={styles.previewSparkline}>
            <ScrubLineChart
              data={PREVIEW_SPARKLINE}
              currencyCode={settings.baseCurrency}
              height={76}
              compact
              showGrid={false}
              showHeaderReadout={false}
              hideBalances={settings.hideBalances}
              onDarkSurface={heroIsDark}
              onLightSurface={heroIsLightFixed}
              fadeEdges
              lineColor={sparklineColor}
            />
          </View>
        </HeroCard>

        {/* Material Gallery */}
        <Text
          style={[
            TYPOGRAPHY.eyebrow,
            styles.sectionLabel,
            { color: colors.textTertiary, marginTop: SPACING.lg },
          ]}
        >
          Card Finishes ({HERO_CARD_PRESETS.length})
        </Text>

        <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
          {HERO_CARD_PRESETS.map((preset) => {
            const selected = preset.id === selectedStyle;
            const tone = resolveHeroCardTone(preset.id, isDark);
            const swatchIsDark = tone === 'dark';

            return (
              <Pressable
                key={preset.id}
                onPress={() => handleSelect(preset)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${preset.name}, ${preset.subtitle}`}
                style={({ pressed }) => [
                  styles.tile,
                  isDesktop && styles.tileDesktop,
                  {
                    backgroundColor: colors.surface,
                    borderColor: selected ? colors.accent : colors.border,
                    borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <HeroCard cardStyle={preset.id} padding="none" compact style={styles.swatchCard}>
                  <View style={styles.swatchInner}>
                    {/* Subtle miniature card chrome to convey scale & material contrast */}
                    <View style={styles.swatchTop}>
                      <View
                        style={[
                          styles.swatchPill,
                          {
                            backgroundColor: swatchIsDark
                              ? 'rgba(255, 255, 255, 0.16)'
                              : 'rgba(18, 20, 25, 0.12)',
                          },
                        ]}
                      />
                      {selected ? (
                        <View style={[styles.checkBadge, { backgroundColor: colors.accent }]}>
                          <Check size={11} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.swatchBottom}>
                      <View
                        style={[
                          styles.swatchLineLg,
                          {
                            backgroundColor: swatchIsDark
                              ? 'rgba(255, 255, 255, 0.85)'
                              : 'rgba(18, 20, 25, 0.78)',
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.swatchLineSm,
                          {
                            backgroundColor: swatchIsDark
                              ? 'rgba(255, 255, 255, 0.36)'
                              : 'rgba(18, 20, 25, 0.34)',
                          },
                        ]}
                      />
                    </View>
                  </View>
                </HeroCard>

                <View style={styles.tileMeta}>
                  <Text
                    style={[
                      TYPOGRAPHY.callout,
                      {
                        color: selected ? colors.accent : colors.textPrimary,
                        fontWeight: selected ? '600' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {preset.name}
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {preset.subtitle}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSpacer: { width: 36 },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  sectionLabel: {
    marginBottom: SPACING.xs + 2,
    marginLeft: 2,
  },
  previewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  previewSparkline: {
    marginTop: SPACING.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  gridDesktop: {
    gap: SPACING.md,
  },
  tile: {
    width: '48.5%',
    flexGrow: 1,
    borderRadius: RADII.lg,
    padding: SPACING.xs + 2,
  },
  tileDesktop: {
    width: '31.5%',
    maxWidth: '32.2%',
  },
  swatchCard: {
    width: '100%',
  },
  swatchInner: {
    aspectRatio: 1.58,
    padding: 10,
    justifyContent: 'space-between',
  },
  swatchTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swatchPill: {
    width: 34,
    height: 8,
    borderRadius: 99,
  },
  checkBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchBottom: {
    gap: 5,
  },
  swatchLineLg: {
    width: '58%',
    height: 7,
    borderRadius: 4,
  },
  swatchLineSm: {
    width: '36%',
    height: 4,
    borderRadius: 3,
  },
  tileMeta: {
    paddingHorizontal: 4,
    paddingTop: SPACING.xs + 2,
    paddingBottom: 2,
    gap: 1,
  },
});
