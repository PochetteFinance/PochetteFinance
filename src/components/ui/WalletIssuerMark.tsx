import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import type { AccountCardIssuer } from '@/types/domain';

// Issuer identification assets are bundled for offline wallet rendering.
const ISSUER_MARKS: Record<AccountCardIssuer, { image: ImageSourcePropType; square?: true }> = {
  whish: { image: require('../../../assets/wallet-issuers/whish.png'), square: true },
  omt: { image: require('../../../assets/wallet-issuers/omt.png'), square: true },
  'bank-audi': { image: require('../../../assets/wallet-issuers/bank-audi.png') },
  blom: { image: require('../../../assets/wallet-issuers/blom.png') },
  byblos: { image: require('../../../assets/wallet-issuers/byblos.png') },
};

export function WalletIssuerMark({ issuer, small = false }: { issuer: AccountCardIssuer; small?: boolean }) {
  const mark = ISSUER_MARKS[issuer];
  return (
    <View style={[styles.mark, mark.square && styles.square, small && (mark.square ? styles.smallSquare : styles.smallMark)]}>
      <Image
        source={mark.image}
        style={[styles.image, mark.square && styles.squareImage]}
        resizeMode="contain"
        accessible={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: 88,
    height: 32,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  square: {
    width: 34,
    height: 34,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  smallMark: {
    width: 46,
    height: 28,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  smallSquare: {
    width: 28,
    height: 28,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  squareImage: {
    borderRadius: 8,
  },
});
