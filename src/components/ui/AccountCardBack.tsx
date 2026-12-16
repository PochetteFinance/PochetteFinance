import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import type { Account, AccountCardIssuer, AccountType } from '@/types/domain';
import {
  useTheme,
  RADII,
  WALLET_CARD_ISSUERS,
  isWalletIssuerPreset,
  parseWalletCardStyle,
} from '@/theme';
import { formatMoney } from '@/utils/money';
import { getWalletCard3DTokens } from './WalletCard';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'CASH',
  bank: 'BANK',
  debit: 'DEBIT',
  credit_card: 'CREDIT',
  savings: 'SAVINGS',
  investment: 'INVESTMENT',
  asset: 'ASSET',
  loan: 'LOAN',
  other: 'ACCOUNT',
};

const ISSUER_BACK_GRADIENTS: Record<AccountCardIssuer, readonly [string, string, string]> = {
  whish: ['#520322', '#7E0534', '#380217'],
  blom: ['#002D57', '#004E8F', '#001E3A'],
  'bank-audi': ['#101246', '#1C2074', '#090A2B'],
  byblos: ['#4A4A48', '#686865', '#323230'],
  omt: ['#1F1B05', '#3B340B', '#110F02'],
};

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  web: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  default: 'monospace',
});

export interface AccountCardBackProps {
  account: Account;
  masked?: boolean;
}

/**
 * Physical back face for an account card inside the 3D Accounts carousel.
 * Clean, high-contrast layout sized for full-width cards so tilted background
 * cards remain crisp and legible.
 */
export function AccountCardBack({ account, masked = false }: AccountCardBackProps) {
  const { isDark } = useTheme();
  const selection = parseWalletCardStyle(account.cardStyle);
  const { palette, issuer } = selection;
  const artworkIssuer = isWalletIssuerPreset(selection) ? issuer : null;
  const surface3D = getWalletCard3DTokens(palette, artworkIssuer, isDark);

  const gradientColors: readonly [string, string, string] = artworkIssuer
    ? ISSUER_BACK_GRADIENTS[artworkIssuer]
    : [palette.bg[2], palette.bg[1], palette.bg[0]];

  const textColor = artworkIssuer ? '#FAFAFA' : palette.text;
  const mutedColor = artworkIssuer ? 'rgba(255,255,255,0.72)' : palette.muted;
  const stripeBg = palette.isLight && !artworkIssuer ? 'rgba(15, 18, 26, 0.88)' : 'rgba(4, 5, 8, 0.92)';
  const sigBg = palette.isLight && !artworkIssuer ? 'rgba(15, 18, 26, 0.08)' : 'rgba(255, 255, 255, 0.10)';

  const issuerLabel = issuer ? WALLET_CARD_ISSUERS[issuer].label.toUpperCase() : 'POCHETTE';
  const balanceText = formatMoney(account.currentBalanceMinor, account.currencyCode, { masked });

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: surface3D.chassisBg,
          borderColor: surface3D.outerBorderSide,
        },
      ]}
    >
      <LinearGradient
        colors={gradientColors}
        locations={[0, 0.52, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft diagonal matte sheen */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(255,255,255,0.10)', 'rgba(255,255,255,0)', 'rgba(0,0,0,0.22)']}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Magnetic stripe */}
      <View style={[styles.magStripe, { backgroundColor: stripeBg }]} />

      {/* Signature & currency strip */}
      <View style={styles.signatureRow}>
        <View style={[styles.signatureBand, { backgroundColor: sigBg }]}>
          <Text style={[styles.signatureIssuer, { color: mutedColor }]} numberOfLines={1}>
            {issuerLabel}
          </Text>
        </View>
        <View
          style={[
            styles.currencyBadge,
            {
              backgroundColor: sigBg,
              borderColor: surface3D.bevelSide,
            },
          ]}
        >
          <Text style={[styles.currencyCode, { color: textColor }]}>
            {account.currencyCode.toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Monospace metadata block */}
      <View style={styles.metaBlock}>
        <Text style={[styles.metaPrimary, { color: textColor }]} numberOfLines={1}>
          {balanceText}
        </Text>
        <View style={styles.metaSecondaryRow}>
          <Text style={[styles.metaSecondary, { color: mutedColor }]} numberOfLines={1}>
            {account.name.toUpperCase()}
          </Text>
          <Text style={[styles.metaDot, { color: mutedColor }]}>•</Text>
          <Text style={[styles.metaSecondary, { color: mutedColor }]}>
            {ACCOUNT_TYPE_LABELS[account.type]}
          </Text>
        </View>
      </View>

      {/* CNC inner bevel rim */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.innerBevel,
          {
            borderTopColor: surface3D.bevelTop,
            borderLeftColor: surface3D.bevelSide,
            borderRightColor: surface3D.bevelSide,
            borderBottomColor: surface3D.bevelBottom,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  magStripe: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '12%',
    height: '18%',
  },
  signatureRow: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: '39%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  signatureBand: {
    flex: 1,
    height: 26,
    borderRadius: 6,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  signatureIssuer: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    letterSpacing: 1.8,
    fontWeight: '600',
  },
  currencyBadge: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyCode: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  metaBlock: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 18,
    gap: 4,
  },
  metaPrimary: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.0,
    fontVariant: ['tabular-nums'],
  },
  metaSecondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaSecondary: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  metaDot: {
    fontSize: 10,
    opacity: 0.55,
  },
  innerBevel: {
    borderRadius: RADII.lg - 1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 1,
  },
});
