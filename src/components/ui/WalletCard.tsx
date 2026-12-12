import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import Svg, { Path, Rect } from 'react-native-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { Account, AccountType } from '@/types/domain';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY, WALLET_CARD_PALETTES, getElevation } from '@/theme';
import { formatMoney } from '@/utils/money';
import { AppIcon } from '@/utils/icons';
import { haptics } from '@/utils/haptics';

// A single vector path keeps the engraving inexpensive in scrolling lists.
const engraving = Array.from({ length: 32 }, (_, i) =>
  'M' + (124 + i * 7) + ' 240 C410 120 ' + (42 + i * 8) + ' 96 388 ' + (-70 + i * 6)
).join(' ');

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  debit: 'Debit',
  credit_card: 'Credit Card',
  savings: 'Savings',
  investment: 'Investment',
  asset: 'Asset',
  loan: 'Loan',
  other: 'Account',
};

export interface WalletCardProps {
  account: Account;
  masked?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  compact?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function WalletCard({
  account,
  masked = false,
  onPress,
  onLongPress,
  compact = false,
  fullWidth = false,
  style,
}: WalletCardProps) {
  const { isDark, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const palette = WALLET_CARD_PALETTES[account.cardStyle] ?? WALLET_CARD_PALETTES.obsidian;

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isCreditCard = account.type === 'credit_card';
  const creditLimit = account.creditLimitMinor ?? 0;
  const usedMinor = isCreditCard ? Math.max(0, -account.currentBalanceMinor) : 0;
  const utilizationPct =
    isCreditCard && creditLimit > 0 ? Math.min(100, Math.round((usedMinor / creditLimit) * 100)) : null;

  const cardBody = (
    <LinearGradient
      colors={[palette.bg[0], palette.bg[1]]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.card,
        compact ? styles.cardCompact : styles.cardStandard,
        fullWidth && styles.cardFullWidth,
        { borderColor: palette.border },
        getElevation(2, isDark),
      ]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 340 208" preserveAspectRatio="none">
          <Path d={engraving} fill="none" stroke={palette.text} strokeOpacity={0.17} strokeWidth={0.7} />
        </Svg>
      </View>

      {/* Top Row: Icon + Type badge + Currency */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor:
                account.cardStyle === 'porcelain'
                  ? 'rgba(9,9,11,0.06)'
                  : 'rgba(255,255,255,0.10)',
            },
          ]}
        >
          <AppIcon name={account.icon} size={17} color={palette.text} />
        </View>

        <View style={styles.topMeta}>
          <Text style={[styles.typeLabel, { color: palette.muted }]} numberOfLines={1}>
            {ACCOUNT_TYPE_LABELS[account.type]}
          </Text>
          <View
            style={[
              styles.currencyTag,
              {
                borderColor: palette.border,
                backgroundColor:
                  account.cardStyle === 'porcelain'
                    ? 'rgba(9,9,11,0.04)'
                    : 'rgba(255,255,255,0.07)',
              },
            ]}
          >
            <Text style={[styles.currencyText, { color: palette.text }]}>
              {account.currencyCode.toUpperCase()}
            </Text>
          </View>
        </View>
      </View>

      {!compact && ['credit_card', 'bank', 'debit'].includes(account.type) && (
        <Svg width={40} height={30} viewBox="0 0 40 30" style={{ marginTop: 16 }}>
          <Rect width={40} height={30} rx={6} fill="#E7C991" />
          <Path d="M12 0v7q0 3 3 3h10q3 0 3-3V0M12 30v-7q0-3 3-3h10q3 0 3 3v7M0 10h15v10H0M40 10H25v10h15" stroke="#87662D" strokeWidth={0.85} fill="none" />
        </Svg>
      )}

      {/* Middle / Bottom: Account Name + Tabular Balance */}
      <View style={styles.bottomSection}>
        <Text style={[styles.name, { color: palette.muted }]} numberOfLines={1}>
          {account.name}
        </Text>
        <Text
          style={[
            compact ? TYPOGRAPHY.amountLg : styles.balanceText,
            { color: palette.text, fontVariant: ['tabular-nums'] },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {formatMoney(account.currentBalanceMinor, account.currencyCode, { masked })}
        </Text>

        {utilizationPct !== null ? (
          <View style={styles.creditBarWrap}>
            <View style={styles.creditLabels}>
              <Text style={[styles.creditCaption, { color: palette.muted }]}>
                Credit used
              </Text>
              <Text
                style={[
                  styles.creditCaption,
                  { color: palette.text, fontVariant: ['tabular-nums'] },
                ]}
              >
                {masked ? '••%' : `${utilizationPct}%`}
              </Text>
            </View>
            <View
              style={[
                styles.creditTrack,
                {
                  backgroundColor:
                    account.cardStyle === 'porcelain'
                      ? 'rgba(9,9,11,0.10)'
                      : 'rgba(255,255,255,0.16)',
                },
              ]}
            >
              <View
                style={[
                  styles.creditFill,
                  {
                    width: `${utilizationPct}%`,
                    backgroundColor:
                      utilizationPct >= 80
                        ? '#F06464'
                        : utilizationPct >= 50
                          ? '#E8AD38'
                          : '#34C796',
                  },
                ]}
              />
            </View>
          </View>
        ) : null}
      </View>
    </LinearGradient>
  );

  if (!onPress && !onLongPress) {
    return <View style={style}>{cardBody}</View>;
  }

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        onPress={() => {
          haptics.selection();
          onPress?.();
        }}
        onLongPress={() => {
          if (onLongPress) {
            haptics.medium();
            onLongPress();
          }
        }}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.set(withSpring(0.975, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={`${account.name} ${ACCOUNT_TYPE_LABELS[account.type]} account`}
      >
        {cardBody}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  cardStandard: {
    width: 314,
    minHeight: 198,
    padding: SPACING.lg,
  },
  cardCompact: {
    width: 212,
    minHeight: 126,
  },
  cardFullWidth: {
    width: '100%',
    minHeight: 214,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  currencyTag: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  currencyText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  bottomSection: {
    marginTop: SPACING.md,
    gap: 3,
  },
  name: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  balanceText: {
    fontFamily: 'DMSansBold',
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.6,
  },
  creditBarWrap: {
    marginTop: 8,
    gap: 4,
  },
  creditLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  creditCaption: {
    fontSize: 11,
    fontWeight: '500',
  },
  creditTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  creditFill: {
    height: '100%',
    borderRadius: 2,
  },
});
