import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import { SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

/** Restrained institutional 3D satin gradient palette (top-lit highlight -> rich mid -> deep sculpted base) */
export const ANALYTICS_TREEMAP_GRADIENTS: readonly [string, string, string][] = [
  ['#37967F', '#276F5E', '#1B4D42'], // Obsidian Emerald
  ['#4B84BE', '#336194', '#224267'], // Cobalt Steel
  ['#D9A742', '#B78424', '#855D14'], // Champagne Gold
  ['#7D6EC4', '#5D4FA0', '#413673'], // Royal Slate Indigo
  ['#5D6B7E', '#434E5E', '#2D3541'], // Gunmetal Graphite
  ['#CB7060', '#A45042', '#75362C'], // Burnished Copper
  ['#49A0A0', '#337B7B', '#215656'], // Deep Petrol Teal
  ['#7C8591', '#5D6570', '#414750'], // Brushed Zinc
];

export const ANALYTICS_TREEMAP_PALETTE: readonly string[] = ANALYTICS_TREEMAP_GRADIENTS.map(
  (g) => g[1],
);

export function getAnalyticsTileColor(index: number): string {
  return ANALYTICS_TREEMAP_PALETTE[index % ANALYTICS_TREEMAP_PALETTE.length];
}

function resolveTileGradient(color: string): [string, string, string] {
  const match = ANALYTICS_TREEMAP_GRADIENTS.find(
    (g) => g[1].toLowerCase() === color.toLowerCase(),
  );
  if (match) return match;
  // Derive subtle 3D lighting stops for any custom hex color
  const clean = color.replace('#', '').trim();
  if (clean.length !== 6) return [color, color, color];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [color, color, color];
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (rr: number, gg: number, bb: number) =>
    `#${clamp(rr).toString(16).padStart(2, '0')}${clamp(gg).toString(16).padStart(2, '0')}${clamp(bb).toString(16).padStart(2, '0')}`;
  return [
    toHex(r + (255 - r) * 0.16, g + (255 - g) * 0.16, b + (255 - b) * 0.16),
    color,
    toHex(r * 0.68, g * 0.68, b * 0.68),
  ];
}

export interface TreemapItem {
  key: string;
  label: string;
  valueLabel: string;
  sharePct: number;
  color: string;
  onPress?: () => void;
}

export interface AllocationTreemapProps {
  items: readonly TreemapItem[];
  height?: number;
  gap?: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlacedTile {
  item: TreemapItem;
  rect: Rect;
}

/** Determine readable foreground ink (dark vs light) from a hex background color */
function getContrastInk(hex: string): '#0B0D10' | '#FFFFFF' {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '#FFFFFF';
  // Perceived relative luminance (ITU-R BT.709)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.58 ? '#0B0D10' : '#FFFFFF';
}

function worstAspectRatio(row: number[], sideLength: number): number {
  if (row.length === 0 || sideLength <= 0) return Infinity;
  const sum = row.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return Infinity;
  const max = Math.max(...row);
  const min = Math.min(...row);
  const s2 = sideLength * sideLength;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

/** Standard squarified treemap layout for clean, readable proportional tiles */
function computeSquarifiedLayout(
  items: readonly TreemapItem[],
  width: number,
  height: number,
): PlacedTile[] {
  if (width <= 0 || height <= 0 || items.length === 0) return [];

  const positive = items
    .filter((i) => i.sharePct > 0)
    .sort((a, b) => b.sharePct - a.sharePct);
  if (positive.length === 0) return [];

  const totalShare = positive.reduce((acc, i) => acc + i.sharePct, 0);
  const totalArea = width * height;
  const minFloor = positive.length <= 8 ? 0.025 : 0.015;
  const weighted = positive.map((item) => ({
    item,
    area: Math.max((item.sharePct / totalShare) * totalArea, totalArea * minFloor),
  }));

  // Renormalize areas to match exact totalArea
  const areaSum = weighted.reduce((acc, entry) => acc + entry.area, 0);
  const scale = totalArea / areaSum;
  for (const entry of weighted) {
    entry.area *= scale;
  }

  const placed: PlacedTile[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let idx = 0;

  while (idx < weighted.length) {
    const horizontalSplit = w >= h;
    const side = horizontalSplit ? h : w;

    const row: typeof weighted = [weighted[idx]];
    let rowAreas = [weighted[idx].area];
    idx += 1;

    while (idx < weighted.length) {
      const next = weighted[idx];
      const candidateAreas = [...rowAreas, next.area];
      if (worstAspectRatio(candidateAreas, side) <= worstAspectRatio(rowAreas, side)) {
        row.push(next);
        rowAreas = candidateAreas;
        idx += 1;
      } else {
        break;
      }
    }

    const rowAreaSum = rowAreas.reduce((acc, a) => acc + a, 0);
    const stripThickness = side > 0 ? rowAreaSum / side : 0;

    if (horizontalSplit) {
      let cursorY = y;
      for (const entry of row) {
        const tileH = stripThickness > 0 ? entry.area / stripThickness : 0;
        placed.push({
          item: entry.item,
          rect: { x, y: cursorY, w: stripThickness, h: tileH },
        });
        cursorY += tileH;
      }
      x += stripThickness;
      w = Math.max(0, w - stripThickness);
    } else {
      let cursorX = x;
      for (const entry of row) {
        const tileW = stripThickness > 0 ? entry.area / stripThickness : 0;
        placed.push({
          item: entry.item,
          rect: { x: cursorX, y, w: tileW, h: stripThickness },
        });
        cursorX += tileW;
      }
      y += stripThickness;
      h = Math.max(0, h - stripThickness);
    }
  }

  return placed;
}

export function AllocationTreemap({
  items,
  height = 264,
  gap = 6,
}: AllocationTreemapProps) {
  const { colors } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    if (nextW > 0 && nextW !== containerWidth) {
      setContainerWidth(nextW);
    }
  };

  const sortedItems = useMemo(
    () =>
      items
        .filter((i) => i.sharePct > 0)
        .sort((a, b) => b.sharePct - a.sharePct),
    [items],
  );

  const tiles = useMemo(
    () => computeSquarifiedLayout(sortedItems, containerWidth, height),
    [sortedItems, containerWidth, height],
  );

  const formatPct = (sharePct: number) =>
    sharePct >= 0.1 ? `${sharePct.toFixed(1)}%` : '<0.1%';

  const halfGap = gap / 2;

  return (
    <View style={styles.wrapper}>
      <View style={[styles.root, { height }]} onLayout={handleLayout}>
        {tiles.map(({ item, rect }) => {
          const tileW = Math.max(0, rect.w - gap);
          const tileH = Math.max(0, rect.h - gap);
          if (tileW < 14 || tileH < 14) return null;

          const ink = getContrastInk(item.color);
          const gradientStops = resolveTileGradient(item.color);
          const isLarge = tileW >= 148 && tileH >= 92;
          const isLargeRow = isLarge && tileW >= 186;
          const isMedium = !isLarge && tileW >= 96 && tileH >= 74;
          const isCompact = !isLarge && !isMedium && tileW >= 54 && tileH >= 44;
          const isMicro = !isLarge && !isMedium && !isCompact && tileW >= 36 && tileH >= 26;
          const pctText = formatPct(item.sharePct);

          const tilePadding = isLarge ? 10 : isMedium ? 8 : isCompact ? 5 : 3;

          const content = (
            <View style={[styles.tileChassis, { backgroundColor: gradientStops[2] }]}>
              <LinearGradient
                colors={gradientStops}
                locations={[0, 0.54, 1]}
                start={{ x: 0.08, y: 0 }}
                end={{ x: 0.92, y: 1 }}
                style={[styles.tileInner, { padding: tilePadding }]}
              >
                {/* Subtle top-left studio specular sheen */}
                <LinearGradient
                  pointerEvents="none"
                  colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.02)', 'rgba(0,0,0,0.14)']}
                  locations={[0, 0.42, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0.85, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />

                {isLarge ? (
                  <>
                    <View style={styles.topLabelRow}>
                      <View
                        style={[
                          styles.labelDot,
                          {
                            backgroundColor:
                              ink === '#FFFFFF' ? 'rgba(255,255,255,0.88)' : 'rgba(11,13,16,0.78)',
                          },
                        ]}
                      />
                      <Text
                        style={[styles.tileLabel, { color: ink }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {item.label}
                      </Text>
                    </View>

                    {isLargeRow ? (
                      <View style={styles.bottomRow}>
                        <Text
                          style={[styles.tileValueLg, TABULAR_NUMS, { color: ink }]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          adjustsFontSizeToFit
                          minimumFontScale={0.72}
                        >
                          {item.valueLabel}
                        </Text>
                        <View style={styles.pctBadge}>
                          <Text style={[styles.pctBadgeText, TABULAR_NUMS]} numberOfLines={1}>
                            {pctText}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.bottomStack}>
                        <Text
                          style={[styles.tileValueLgCompact, TABULAR_NUMS, { color: ink }]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          adjustsFontSizeToFit
                          minimumFontScale={0.72}
                        >
                          {item.valueLabel}
                        </Text>
                        <View style={[styles.pctBadge, { alignSelf: 'flex-start' }]}>
                          <Text style={[styles.pctBadgeText, TABULAR_NUMS]} numberOfLines={1}>
                            {pctText}
                          </Text>
                        </View>
                      </View>
                    )}
                  </>
                ) : isMedium ? (
                  <>
                    <Text
                      style={[styles.tileLabelSm, { color: ink }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {item.label}
                    </Text>
                    <View style={styles.bottomStack}>
                      <Text
                        style={[styles.tileValueMd, TABULAR_NUMS, { color: ink }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {item.valueLabel}
                      </Text>
                      <View style={[styles.pctBadgeSm, { alignSelf: 'flex-start' }]}>
                        <Text style={[styles.pctBadgeTextSm, TABULAR_NUMS]} numberOfLines={1}>
                          {pctText}
                        </Text>
                      </View>
                    </View>
                  </>
                ) : isCompact ? (
                  <View style={styles.compactCenter}>
                    <Text
                      style={[styles.tileLabelXs, { color: ink }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {item.label}
                    </Text>
                    <Text
                      style={[styles.tilePctXs, TABULAR_NUMS, { color: ink }]}
                      numberOfLines={1}
                    >
                      {pctText}
                    </Text>
                  </View>
                ) : isMicro ? (
                  <View style={styles.compactCenter}>
                    <Text
                      style={[styles.tilePctXs, TABULAR_NUMS, { color: ink }]}
                      numberOfLines={1}
                    >
                      {item.label.length <= 4 && tileW >= 42 ? item.label : pctText}
                    </Text>
                  </View>
                ) : null}

                {/* Sculpted 3D inner bevel rim */}
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tileBevel]} />
              </LinearGradient>
            </View>
          );

          return (
            <View
              key={item.key}
              style={[
                styles.tilePos,
                {
                  left: rect.x + halfGap,
                  top: rect.y + halfGap,
                  width: tileW,
                  height: tileH,
                },
              ]}
            >
              {item.onPress ? (
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    item.onPress?.();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}, ${item.valueLabel}, ${pctText}`}
                  style={({ pressed }) => [
                    StyleSheet.absoluteFill,
                    pressed && { opacity: 0.86, transform: [{ scale: 0.985 }] },
                  ]}
                >
                  {content}
                </Pressable>
              ) : (
                content
              )}
            </View>
          );
        })}
        {tiles.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: colors.surfaceSubtle }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
              No allocation data yet
            </Text>
          </View>
        ) : null}
      </View>

      {sortedItems.length > 0 ? (
        <View style={styles.legendList}>
          {sortedItems.map((item) => {
            const pctText = formatPct(item.sharePct);
            const rowBody = (
              <View style={styles.legendRow}>
                <View style={styles.legendLeft}>
                  <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                  <Text
                    style={[TYPOGRAPHY.caption, styles.legendLabel, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {item.label}
                  </Text>
                </View>
                <View style={styles.legendRight}>
                  <Text
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.valueLabel}
                  </Text>
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      TABULAR_NUMS,
                      styles.legendPct,
                      { color: colors.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {pctText}
                  </Text>
                </View>
              </View>
            );

            if (item.onPress) {
              return (
                <Pressable
                  key={`legend-${item.key}`}
                  onPress={() => {
                    haptics.selection();
                    item.onPress?.();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}, ${item.valueLabel}, ${pctText}`}
                  style={({ pressed }) => pressed && { opacity: 0.7 }}
                >
                  {rowBody}
                </Pressable>
              );
            }
            return <View key={`legend-${item.key}`}>{rowBody}</View>;
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: SPACING.sm + 2,
  },
  root: {
    width: '100%',
    position: 'relative',
  },
  tilePos: {
    position: 'absolute',
  },
  tileChassis: {
    flex: 1,
    borderRadius: 11,
    paddingBottom: 2.5,
    ...Platform.select({
      web: {
        boxShadow: '0 6px 14px rgba(0, 0, 0, 0.28), 0 1px 2px rgba(0, 0, 0, 0.22)',
      } as object,
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.26,
        shadowRadius: 7,
        elevation: 4,
      },
    }),
  },
  tileInner: {
    flex: 1,
    borderRadius: 10,
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  tileBevel: {
    borderRadius: 10,
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.26)',
    borderLeftColor: 'rgba(255, 255, 255, 0.12)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomColor: 'rgba(0, 0, 0, 0.30)',
  },
  topLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  labelDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tileLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.15,
    flex: 1,
    minWidth: 0,
  },
  tileLabelSm: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  tileLabelXs: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.1,
    textAlign: 'center',
    maxWidth: '100%',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  bottomStack: {
    gap: 3,
    minWidth: 0,
  },
  tileValueLg: {
    fontFamily: 'DMSansBold',
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: -0.3,
    flex: 1,
    minWidth: 0,
  },
  tileValueLgCompact: {
    fontFamily: 'DMSansBold',
    fontSize: 15,
    lineHeight: 19,
    letterSpacing: -0.25,
  },
  tileValueMd: {
    fontFamily: 'DMSansBold',
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: -0.2,
  },
  pctBadge: {
    backgroundColor: 'rgba(9, 9, 11, 0.48)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexShrink: 0,
  },
  pctBadgeSm: {
    backgroundColor: 'rgba(9, 9, 11, 0.48)',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexShrink: 0,
  },
  pctBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  pctBadgeTextSm: {
    color: '#FFFFFF',
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
  },
  compactCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minWidth: 0,
  },
  tilePctXs: {
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
    opacity: 0.9,
  },
  legendList: {
    gap: 6,
    paddingTop: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  legendLabel: {
    fontWeight: '600',
    flexShrink: 1,
  },
  legendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexShrink: 0,
  },
  legendPct: {
    fontWeight: '700',
    minWidth: 42,
    textAlign: 'right',
  },
  emptyBox: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
  },
});
