import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import type { AccountCardIssuer } from '@/types/domain';
import { RADII, WALLET_CARD_ASPECT_RATIO } from '@/theme';

// These issuer-based illustrations contain no cardholder details or credentials.
const FACES: Record<AccountCardIssuer, ImageSourcePropType> = {
  whish: require('../../../assets/wallet-issuers/whish-card.jpg'),
  omt: require('../../../assets/wallet-issuers/omt-card.jpg'),
  'bank-audi': require('../../../assets/wallet-issuers/bank-audi-card.jpg'),
  blom: require('../../../assets/wallet-issuers/blom-card.jpg'),
  byblos: require('../../../assets/wallet-issuers/byblos-card.jpg'),
};

// Solid fallback colors sampled from each issuer card so morph transitions never flash blank.
export const WALLET_ISSUER_BASE_COLORS: Record<AccountCardIssuer, string> = {
  whish: '#ED053B',
  omt: '#232000',
  'bank-audi': '#252A8B',
  blom: '#1470B8',
  byblos: '#8A8A88',
};

export function WalletIssuerArt({
  issuer,
  rounded = false,
  fill = false,
}: {
  issuer: AccountCardIssuer;
  rounded?: boolean;
  fill?: boolean;
}) {
  return (
    <View
      style={[
        fill ? styles.fill : [styles.face, rounded && styles.fullCard],
        { backgroundColor: WALLET_ISSUER_BASE_COLORS[issuer] },
      ]}
    >
      <Image
        source={FACES[issuer]}
        style={styles.image}
        resizeMode="cover"
        resizeMethod="resize"
        accessible={false}
        fadeDuration={0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    width: '100%',
    aspectRatio: WALLET_CARD_ASPECT_RATIO,
    borderRadius: 9,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  fullCard: {
    borderRadius: RADII.lg,
  },
});
