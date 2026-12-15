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
    <View style={fill ? styles.fill : [styles.face, rounded && styles.fullCard]}>
      <Image
        source={FACES[issuer]}
        style={styles.image}
        resizeMode="cover"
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
