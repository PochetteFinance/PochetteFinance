import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from 'react-native-svg';
import { Text } from '@/components/Typography';
import {
  DOLLAR_STABLECOIN_LOGOS,
  hasCoinLogo,
  normalizeCoinLogoSymbol,
  SUPPORTED_COIN_LOGOS,
} from '@/services/investments/coinLogos';
import { getCoinAccentColor } from '@/services/investments/cryptoCatalog';

export { hasCoinLogo, normalizeCoinLogoSymbol, SUPPORTED_COIN_LOGOS };

export interface CoinLogoProps {
  symbol: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

function renderCoinSvg(sym: string, size: number, gradUid: string): React.ReactNode | null {
  switch (sym) {
    case 'BTC':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#F7931A" />
          <Path
            d="M22.5 14.1c.3-2.1-1.3-3.2-3.5-4l.7-2.9-1.7-.4-.7 2.8c-.4-.1-.9-.2-1.4-.3l.7-2.8-1.7-.4-.7 2.9c-.4-.1-.7-.2-1.1-.3l-2.4-.6-.5 1.9s1.3.3 1.3.3c.7.2.8.6.8 1l-.8 3.3c0 0 .1 0 .2.1l-.2-.1-1.2 4.6c-.1.2-.3.5-.8.4 0 0-1.3-.3-1.3-.3l-.9 2 2.3.6c.4.1.8.2 1.2.3l-.7 2.9 1.7.4.7-2.9c.5.1.9.2 1.4.3l-.7 2.9 1.7.4.7-2.9c3 .6 5.2.3 6.2-2.4.8-2.2 0-3.4-1.6-4.2 1.1-.3 2-1 2.2-2.6zm-4 5.5c-.5 2.2-4.2 1-5.4.7l1-3.9c1.2.3 5 .9 4.4 3.2zm.6-5.6c-.5 2-3.6 1-4.6.7l.9-3.5c1 .2 4.2.7 3.7 2.8z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'ETH':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#627EEA" />
          <Polygon points="16,5.2 16,13.2 22.7,16.2" fill="#FFFFFF" fillOpacity={0.62} />
          <Polygon points="16,5.2 9.3,16.2 16,13.2" fill="#FFFFFF" />
          <Polygon points="16,21.4 16,26.8 22.7,17.5" fill="#FFFFFF" fillOpacity={0.62} />
          <Polygon points="16,26.8 16,21.4 9.3,17.5" fill="#FFFFFF" />
          <Polygon points="16,20.1 22.7,16.2 16,13.2" fill="#FFFFFF" fillOpacity={0.25} />
          <Polygon points="9.3,16.2 16,20.1 16,13.2" fill="#FFFFFF" fillOpacity={0.62} />
        </Svg>
      );

    case 'SOL':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id={`sol-${gradUid}`} x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0%" stopColor="#9945FF" />
              <Stop offset="50%" stopColor="#19FB9B" />
              <Stop offset="100%" stopColor="#00FFA3" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill="#0D111A" />
          <Path
            d="M10.1 20.4c.2-.2.5-.3.8-.3h12.6c.4 0 .6.5.3.8l-2.3 2.3c-.2.2-.5.3-.8.3H8.1c-.4 0-.6-.5-.3-.8l2.3-2.3z"
            fill={`url(#sol-${gradUid})`}
          />
          <Path
            d="M10.1 8.8c.2-.2.5-.3.8-.3h12.6c.4 0 .6.5.3.8l-2.3 2.3c-.2.2-.5.3-.8.3H8.1c-.4 0-.6-.5-.3-.8l2.3-2.3z"
            fill={`url(#sol-${gradUid})`}
          />
          <Path
            d="M21.5 14.6c-.2-.2-.5-.3-.8-.3H8.1c-.4 0-.6.5-.3.8l2.3 2.3c.2.2.5.3.8.3h12.6c.4 0 .6-.5.3-.8l-2.3-2.3z"
            fill={`url(#sol-${gradUid})`}
          />
        </Svg>
      );

    case 'BNB':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#F0B90B" />
          <Path
            d="M12.1 14.3L16 10.4l3.9 3.9 2.3-2.3L16 5.8 9.8 12l2.3 2.3zm-6.3 1.7L8.1 13.7 10.4 16l-2.3 2.3L5.8 16zm6.3 1.7L16 21.6l3.9-3.9 2.3 2.3L16 26.2 9.8 20l2.3-2.3zm9.5-1.7l2.3-2.3 2.3 2.3-2.3 2.3-2.3-2.3zm-3.3 0L16 13.7 13.7 16 16 18.3 18.3 16z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'XRP':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#23292F" />
          <Path
            d="M22.2 8.5h2.7l-5.6 5.5c-1.8 1.8-4.8 1.8-6.6 0L7.1 8.5h2.7l4.2 4.2c1.1 1.1 2.9 1.1 4 0l4.2-4.2zM9.8 23.5H7.1l5.6-5.5c1.8-1.8 4.8-1.8 6.6 0l5.6 5.5h-2.7L18 19.3c-1.1-1.1-2.9-1.1-4 0l-4.2 4.2z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'ADA':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#0033AD" />
          <G fill="#FFFFFF">
            {/* Inner ring of 6 larger dots */}
            <Circle cx="16" cy="11.2" r="1.45" />
            <Circle cx="20.2" cy="13.6" r="1.45" />
            <Circle cx="20.2" cy="18.4" r="1.45" />
            <Circle cx="16" cy="20.8" r="1.45" />
            <Circle cx="11.8" cy="18.4" r="1.45" />
            <Circle cx="11.8" cy="13.6" r="1.45" />
            {/* Mid ring of 6 dots */}
            <Circle cx="16" cy="7.2" r="1.05" />
            <Circle cx="23.6" cy="11.6" r="1.05" />
            <Circle cx="23.6" cy="20.4" r="1.05" />
            <Circle cx="16" cy="24.8" r="1.05" />
            <Circle cx="8.4" cy="20.4" r="1.05" />
            <Circle cx="8.4" cy="11.6" r="1.05" />
            {/* Offset outer dots */}
            <Circle cx="20.4" cy="8.5" r="0.85" />
            <Circle cx="24.8" cy="16" r="0.85" />
            <Circle cx="20.4" cy="23.5" r="0.85" />
            <Circle cx="11.6" cy="23.5" r="0.85" />
            <Circle cx="7.2" cy="16" r="0.85" />
            <Circle cx="11.6" cy="8.5" r="0.85" />
          </G>
        </Svg>
      );

    case 'DOGE':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#C2A633" />
          <Path
            d="M11 8.5h5.6c4.3 0 7.4 2.9 7.4 7.5s-3.1 7.5-7.4 7.5H11V8.5zm3.2 2.8v9.4h2.2c2.5 0 4.2-1.8 4.2-4.7s-1.7-4.7-4.2-4.7h-2.2z"
            fill="#FFFFFF"
          />
          <Rect x="8.8" y="14.7" width="9.8" height="2.6" rx="0.6" fill="#FFFFFF" />
        </Svg>
      );

    case 'TRX':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#EB0029" />
          <Path
            d="M8.5 9.2l15.4 2.8-9.2 12.6L8.5 9.2zm2.4 1.9l3.7 10.1 2.2-6.6-5.9-3.5zm7.2 3.1l3.6-1.5-8.9-1.6 5.3 3.1zm-.4 1.3l-1.9 5.6 5.8-7.4-3.9 1.8z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'TON':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#0098EA" />
          <Path
            d="M10.8 9.8h10.4c1.4 0 2.3 1.5 1.6 2.7l-5.9 10.6c-.4.7-1.4.7-1.8 0L9.2 12.5c-.7-1.2.2-2.7 1.6-2.7zm4.3 2.2h-3.8c-.2 0-.3.2-.2.4l4 7.2V12zm1.8 0v7.6l4-7.2c.1-.2 0-.4-.2-.4h-3.8z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'AVAX':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#E84142" />
          <Path
            d="M15.1 9.5c.4-.7 1.4-.7 1.8 0l2.4 4.2c.3.5.3 1.1 0 1.6l-4 7c-.3.6-.9.9-1.6.9H9.5c-.8 0-1.3-.9-.9-1.6l6.5-12.1zm4.6 7.5c.4-.7 1.4-.7 1.8 0l2.5 4.4c.4.7-.1 1.6-.9 1.6h-4.9c-.8 0-1.3-.9-.9-1.6l2.4-4.4z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'LINK':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#375BD2" />
          <Polygon
            points="16,6.8 24,11.4 24,20.6 16,25.2 8,20.6 8,11.4"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3.1}
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'SUI':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#4DA2FF" />
          <Path
            d="M16 7.2c0 0-6.5 6.8-6.5 11.4a6.5 6.5 0 0 0 13 0C22.5 14 16 7.2 16 7.2zm0 15.6a4.2 4.2 0 0 1-4.1-3.4c1.3-.8 2.8-.6 4.1.2 1.3.8 2.8 1 4.1.2a4.2 4.2 0 0 1-4.1 3z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'DOT':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#E6007A" />
          <G fill="#FFFFFF">
            <Ellipse cx="16" cy="8.4" rx="2.7" ry="1.8" />
            <Ellipse cx="16" cy="23.6" rx="2.7" ry="1.8" />
            <Ellipse cx="9.4" cy="12.2" rx="2.7" ry="1.8" transform="rotate(-60 9.4 12.2)" />
            <Ellipse cx="22.6" cy="19.8" rx="2.7" ry="1.8" transform="rotate(-60 22.6 19.8)" />
            <Ellipse cx="22.6" cy="12.2" rx="2.7" ry="1.8" transform="rotate(60 22.6 12.2)" />
            <Ellipse cx="9.4" cy="19.8" rx="2.7" ry="1.8" transform="rotate(60 9.4 19.8)" />
          </G>
        </Svg>
      );

    case 'LTC':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#345D9D" />
          <Path
            d="M13.6 9h3.6l-1.9 7.2 2.4-.9-.6 2.3-2.4.9-.8 2.8h7.4l-.8 2.9H9.5l1.6-6-2 .7.6-2.3 2-.7L13.6 9z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'BCH':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#0AC18E" />
          <G transform="rotate(-14 16 16)">
            <Path
              d="M11.5 9.2h5.2c2.5 0 4.2 1.2 4.2 3.3 0 1.4-.8 2.4-2.1 2.9 1.7.4 2.7 1.6 2.7 3.3 0 2.5-2 3.9-4.9 3.9h-5.1V9.2zm2.8 2.3v3.3h2.1c1.1 0 1.8-.6 1.8-1.7s-.7-1.6-1.8-1.6h-2.1zm0 5.4v3.5h2.5c1.3 0 2.1-.6 2.1-1.8s-.8-1.7-2.1-1.7h-2.5z"
              fill="#FFFFFF"
            />
            <Rect x="13.2" y="6.8" width="1.7" height="2.6" fill="#FFFFFF" />
            <Rect x="16.4" y="6.8" width="1.7" height="2.6" fill="#FFFFFF" />
            <Rect x="13.2" y="22.4" width="1.7" height="2.6" fill="#FFFFFF" />
            <Rect x="16.4" y="22.4" width="1.7" height="2.6" fill="#FFFFFF" />
          </G>
        </Svg>
      );

    case 'UNI':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#FF007A" />
          {/* Stylized geometric unicorn horn + head silhouette */}
          <Path
            d="M10.2 8.2l5.2 5.4c1.7-.3 3.4.2 4.6 1.4 1.5 1.5 2 3.8 1.4 6.2-.2.8-.9 1.3-1.7 1.3h-4.6c-.8 0-1.4-.6-1.4-1.4v-2.1l-2.6.9c-.8.3-1.6-.4-1.5-1.2l.4-2.8c.2-1.1.8-2 1.6-2.7l-2.4-3.7c-.4-.6.3-1.4.9-.8z"
            fill="#FFFFFF"
          />
          <Circle cx="16.4" cy="16.2" r="1.1" fill="#FF007A" />
        </Svg>
      );

    case 'NEAR':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#111318" />
          <Path
            d="M10.5 22.8c-1.1 0-2-.9-2-2V11.2c0-1.1.9-2 2-2 .7 0 1.4.4 1.7 1l5.9 8.7V11.2c0-1.1.9-2 2-2h1.4c1.1 0 2 .9 2 2v9.6c0 1.1-.9 2-2 2-.7 0-1.4-.4-1.7-1l-5.9-8.7v7.7c0 1.1-.9 2-2 2h-1.4z"
            fill="#00EC97"
          />
        </Svg>
      );

    case 'APT':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#111318" />
          <Path
            d="M8.5 11.2h9.2l1.6-1.8 1.6 1.8h2.6v2.1h-4.4l-1.6 1.8-1.6-1.8H8.5v-2.1zm0 4.6h6.4l1.6-1.8 1.6 1.8h5.4v2.1h-7.2l-1.6 1.8-1.6-1.8H8.5v-2.1zm0 4.6h3.8l1.6-1.8 1.6 1.8h8v2.1H13.7l-1.6 1.8-1.6-1.8h-2v-2.1z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'ATOM':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#2E3148" />
          <G stroke="#FFFFFF" strokeWidth={1.35} fill="none">
            <Ellipse cx="16" cy="16" rx="9.8" ry="3.9" />
            <Ellipse cx="16" cy="16" rx="9.8" ry="3.9" transform="rotate(60 16 16)" />
            <Ellipse cx="16" cy="16" rx="9.8" ry="3.9" transform="rotate(-60 16 16)" />
          </G>
          <Circle cx="16" cy="16" r="2.2" fill="#FFFFFF" />
        </Svg>
      );

    case 'POL':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#8247E5" />
          <Path
            d="M21.4 13.1c-.4-.2-.9-.2-1.3 0l-3 1.7-2.1 1.2-3 1.7c-.4.2-.9.2-1.3 0l-2.3-1.4c-.4-.2-.6-.6-.6-1.1v-2.7c0-.4.2-.9.6-1.1l2.3-1.3c.4-.2.9-.2 1.3 0l2.3 1.3c.4.2.6.6.6 1.1v1.7l2.1-1.2v-1.7c0-.4-.2-.9-.6-1.1l-4.4-2.5c-.4-.2-.9-.2-1.3 0L6.5 9.8c-.4.2-.6.6-.6 1.1v5c0 .4.2.9.6 1.1l4.4 2.5c.4.2.9.2 1.3 0l3-1.7 2.1-1.2 3-1.7c.4-.2.9-.2 1.3 0l2.3 1.3c.4.2.6.6.6 1.1v2.7c0 .4-.2.9-.6 1.1l-2.3 1.3c-.4.2-.9.2-1.3 0l-2.3-1.3c-.4-.2-.6-.6-.6-1.1v-1.7l-2.1 1.2v1.7c0 .4.2.9.6 1.1l4.4 2.5c.4.2.9.2 1.3 0l4.4-2.5c.4-.2.6-.6.6-1.1v-5c0-.4-.2-.9-.6-1.1l-4.4-2.5z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'ARB':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#213147" />
          <Polygon
            points="16,6.4 24.3,11.2 24.3,20.8 16,25.6 7.7,20.8 7.7,11.2"
            fill="none"
            stroke="#96BEDC"
            strokeWidth={1.8}
          />
          <Path d="M14.2 11.4l-4.1 9.4h2.5l4.1-9.4h-2.5z" fill="#FFFFFF" />
          <Path d="M17.5 11.4l-2.8 6.5 1.8 2.9 3.5-9.4h-2.5z" fill="#28A0F0" />
          <Path d="M18.9 16.4l1.9 4.4h2.4l-3.1-7.2-1.2 2.8z" fill="#28A0F0" />
        </Svg>
      );

    case 'OP':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#FF0420" />
          {/* Bold italic OP mark */}
          <Path
            d="M11.6 11.3c2.5 0 4.1 1.6 3.7 4.5-.4 2.9-2.4 4.8-5 4.8-2.5 0-4.1-1.6-3.7-4.5.4-2.9 2.4-4.8 5-4.8zm-.4 2.3c-1.1 0-1.9 1-2.1 2.4-.2 1.4.4 2.3 1.5 2.3 1.1 0 1.9-1 2.1-2.4.2-1.4-.4-2.3-1.5-2.3zM17.6 11.5h3.7c2 0 3.2 1.1 2.9 3-.3 1.9-1.7 3.1-3.8 3.1h-1.6l-.5 2.8h-2.4l1.7-8.9zm1.9 2.1l-.4 2h1.3c.8 0 1.3-.4 1.4-1 .1-.6-.3-1-1.1-1h-1.2z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'AAVE':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id={`aave-${gradUid}`} x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0%" stopColor="#B6509E" />
              <Stop offset="100%" stopColor="#2EBAC6" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill={`url(#aave-${gradUid})`} />
          <Path
            d="M21.4 22.8l-4.2-12.5c-.3-.9-1.1-1.3-1.8-1.3h-.8c-.7 0-1.5.4-1.8 1.3L8.6 22.8c-.2.6.2 1.2.8 1.2.4 0 .8-.3.9-.7l1.8-5.4h1.9c.5 0 .9-.4.9-.9s-.4-.9-.9-.9h-1.3l2.2-6.4h.2l4.4 13.6c.1.4.5.7.9.7.6 0 1-.6.8-1.2z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'XLM':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#14171A" />
          <Circle cx="16" cy="16" r="6.2" fill="none" stroke="#FFFFFF" strokeWidth={2.2} />
          <Line x1="7.5" y1="19.6" x2="24.5" y2="10.6" stroke="#FFFFFF" strokeWidth={2.1} strokeLinecap="round" />
          <Line x1="7.5" y1="22.8" x2="24.5" y2="13.8" stroke="#FFFFFF" strokeWidth={2.1} strokeLinecap="round" />
        </Svg>
      );

    case 'HBAR':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#1C1E22" />
          <Rect x="10.2" y="8.8" width="2.4" height="14.4" rx="0.6" fill="#FFFFFF" />
          <Rect x="19.4" y="8.8" width="2.4" height="14.4" rx="0.6" fill="#FFFFFF" />
          <Rect x="11.6" y="13.1" width="8.8" height="2" fill="#FFFFFF" />
          <Rect x="11.6" y="16.9" width="8.8" height="2" fill="#FFFFFF" />
        </Svg>
      );

    case 'ICP':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id={`icp-${gradUid}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#29ABE2" />
              <Stop offset="50%" stopColor="#522785" />
              <Stop offset="100%" stopColor="#ED1E79" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill="#161A30" />
          <Path
            d="M11.2 12.2c-2.2 0-3.9 1.7-3.9 3.8s1.7 3.8 3.9 3.8c1.7 0 3.1-1.1 4.8-3.8 1.7-2.7 3.1-3.8 4.8-3.8 2.2 0 3.9 1.7 3.9 3.8s-1.7 3.8-3.9 3.8c-1.7 0-3.1-1.1-4.8-3.8-1.7-2.7-3.1-3.8-4.8-3.8z"
            fill="none"
            stroke={`url(#icp-${gradUid})`}
            strokeWidth={3}
            strokeLinecap="round"
          />
        </Svg>
      );

    case 'FIL':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#0090FF" />
          <Path
            d="M18.6 8.6c-1.8 0-3.1 1-3.6 3.1l-.4 1.6-2.9.6-.4 1.8 2.9-.6-.6 2.4-2.8.6-.4 1.8 2.8-.6-.4 1.5c-.4 1.4-1.1 2-2.2 2-.6 0-1.1-.2-1.5-.4l-.8 1.9c.7.4 1.5.6 2.5.6 2.4 0 3.9-1.2 4.6-3.7l.6-2.4 3.2-.6.4-1.8-3.2.6.6-2.4 3.2-.6.4-1.8-3.2.6.3-1.2c.3-1 .9-1.5 1.8-1.5.6 0 1 .1 1.4.3l.7-1.9c-.6-.3-1.4-.5-2.2-.5z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'INJ':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id={`inj-${gradUid}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#00F2FE" />
              <Stop offset="100%" stopColor="#007CF0" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill={`url(#inj-${gradUid})`} />
          <Path
            d="M16 7.8c-4.5 0-8.2 3.7-8.2 8.2 0 1.8.6 3.5 1.6 4.9.3-.8.9-1.5 1.8-1.9-.6-.9-.9-1.9-.9-3 0-3.1 2.6-5.7 5.7-5.7 1.3 0 2.5.4 3.4 1.2l1.8-1.8C19.8 8.5 18 7.8 16 7.8zm6.6 3.3c-.3.8-.9 1.5-1.8 1.9.6.9.9 1.9.9 3 0 3.1-2.6 5.7-5.7 5.7-1.3 0-2.5-.4-3.4-1.2l-1.8 1.8c1.4 1.2 3.2 1.9 5.2 1.9 4.5 0 8.2-3.7 8.2-8.2 0-1.8-.6-3.5-1.6-4.9z"
            fill="#FFFFFF"
          />
          <Circle cx="16" cy="16" r="2.2" fill="#FFFFFF" />
        </Svg>
      );

    case 'RENDER':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#121212" />
          <Circle cx="16" cy="16" r="8.2" fill="none" stroke="#FFFFFF" strokeWidth={2.6} />
          <Circle cx="16" cy="13.2" r="2.5" fill="#E54033" />
          <Path d="M16 17.5a5.2 5.2 0 0 1 4.5 2.6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </Svg>
      );

    case 'FET':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#1D2951" />
          <G fill="#FFFFFF">
            <Circle cx="11" cy="10.5" r="1.5" />
            <Circle cx="16" cy="10.5" r="1.5" />
            <Circle cx="21" cy="10.5" r="1.5" />
            <Circle cx="11" cy="15.5" r="1.5" />
            <Circle cx="16" cy="15.5" r="1.5" />
            <Circle cx="21" cy="15.5" r="0.9" fillOpacity={0.6} />
            <Circle cx="11" cy="20.5" r="1.5" />
            <Circle cx="16" cy="20.5" r="0.9" fillOpacity={0.6} />
            <Circle cx="21" cy="20.5" r="0.9" fillOpacity={0.4} />
          </G>
        </Svg>
      );

    case 'SHIB':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#FFA409" />
          {/* Geometric Shiba Inu head */}
          <Polygon points="9.2,13.5 10.6,8.2 14.2,11.6" fill="#FFFFFF" />
          <Polygon points="22.8,13.5 21.4,8.2 17.8,11.6" fill="#FFFFFF" />
          <Path
            d="M9.4 15.2c0-2.8 3-4.6 6.6-4.6s6.6 1.8 6.6 4.6c0 3.7-2.8 7.4-6.6 7.4s-6.6-3.7-6.6-7.4z"
            fill="#FFFFFF"
          />
          <Circle cx="13.4" cy="15.4" r="1.15" fill="#1C1917" />
          <Circle cx="18.6" cy="15.4" r="1.15" fill="#1C1917" />
          <Polygon points="16,19.4 14.6,17.6 17.4,17.6" fill="#1C1917" />
        </Svg>
      );

    case 'PEPE':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#3B9E4A" />
          {/* Minimal iconic frog eyes + smile */}
          <Circle cx="12.2" cy="13.2" r="3" fill="#FFFFFF" />
          <Circle cx="19.8" cy="13.2" r="3" fill="#FFFFFF" />
          <Circle cx="12.8" cy="13.2" r="1.4" fill="#111318" />
          <Circle cx="20.4" cy="13.2" r="1.4" fill="#111318" />
          <Path
            d="M10.2 19.6c1.6 1.8 10 1.8 11.6 0"
            stroke="#C93B3B"
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'ALGO':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#111318" />
          <Path
            d="M23.2 22.8h-2.9l-1.9-7-4 7h-3.1l6-10.4-.9-3.3-7.8 13.7H5.5l9.5-16.4h2.8l1.2 4.5h2.9l-2 3.5 3.3 8.4z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'VET':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#15BDFF" />
          <Path
            d="M9.1 9.5h3.2l4.4 9.6 4.4-9.6h2.2l-6.1 13.5c-.2.5-.9.5-1.1 0L9.1 9.5z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'ENA':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#14161A" />
          <Polygon
            points="16,7.5 23.5,16 16,24.5 8.5,16"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          <Line x1="11.5" y1="16" x2="20.5" y2="16" stroke="#FFFFFF" strokeWidth={2.1} strokeLinecap="round" />
        </Svg>
      );

    case 'PAXG':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id={`paxg-${gradUid}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#F0CE59" />
              <Stop offset="100%" stopColor="#B88E1E" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill={`url(#paxg-${gradUid})`} />
          <Polygon
            points="16,7.4 23.4,11.7 23.4,20.3 16,24.6 8.6,20.3 8.6,11.7"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.2}
          />
          <Polygon points="16,11.2 20.2,16 16,20.8 11.8,16" fill="#FFFFFF" />
        </Svg>
      );

    case 'USDC':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#2775CA" />
          {/* Left and right curved arcs */}
          <Path
            d="M12.2 9.4a7.4 7.4 0 0 0 0 13.2M19.8 9.4a7.4 7.4 0 0 1 0 13.2"
            stroke="#FFFFFF"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
          />
          {/* Dollar S */}
          <Path
            d="M16 10.6v10.8M18.3 13.4c-.3-1-1.2-1.5-2.3-1.5-1.3 0-2.2.7-2.2 1.7 0 1.1.9 1.5 2.4 1.8 1.6.3 2.5.9 2.5 2.1 0 1.2-1 2-2.6 2-1.3 0-2.3-.6-2.7-1.6"
            stroke="#FFFFFF"
            strokeWidth={1.9}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'USDT':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#26A17B" />
          <Path
            d="M10.2 9.5h11.6v2.7h-4.4v3.4c3.3.2 5.7.9 5.7 1.8s-2.4 1.6-5.7 1.8v4.3h-2.8v-4.3c-3.3-.2-5.7-.9-5.7-1.8s2.4-1.6 5.7-1.8v-3.4h-4.4V9.5zm5.8 7c-2.8 0-4.8.4-4.8.9s2 .9 4.8.9 4.8-.4 4.8-.9-2-.9-4.8-.9z"
            fill="#FFFFFF"
          />
        </Svg>
      );

    case 'DAI':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#F5AC37" />
          <Path
            d="M10.8 9.2h5.1c3.9 0 6.8 2.8 6.8 6.8s-2.9 6.8-6.8 6.8h-5.1V9.2zm2.6 2.4v8.8h2.4c2.4 0 4.1-1.7 4.1-4.4s-1.7-4.4-4.1-4.4h-2.4z"
            fill="#FFFFFF"
          />
          <Rect x="8.6" y="13.4" width="15.2" height="1.8" rx="0.5" fill="#FFFFFF" />
          <Rect x="8.6" y="16.8" width="15.2" height="1.8" rx="0.5" fill="#FFFFFF" />
        </Svg>
      );

    default:
      if (DOLLAR_STABLECOIN_LOGOS.has(sym)) {
        const bg = getCoinAccentColor(sym);
        return (
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Circle cx="16" cy="16" r="16" fill={bg} />
            <Path
              d="M16 9.6v12.8M18.8 13c-.3-1.1-1.4-1.7-2.8-1.7-1.6 0-2.6.8-2.6 2 0 1.2 1 1.7 2.8 2.1 1.8.4 2.9 1 2.9 2.4 0 1.4-1.2 2.3-3 2.3-1.6 0-2.7-.7-3.1-1.9"
              stroke="#FFFFFF"
              strokeWidth={2.1}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        );
      }
      return null;
  }
}

export const CoinLogo = React.memo(function CoinLogo({
  symbol,
  size = 38,
  style,
}: CoinLogoProps) {
  const rawId = React.useId();
  const gradUid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const norm = normalizeCoinLogoSymbol(symbol);
  const svg = renderCoinSvg(norm, size, gradUid);

  if (svg) {
    return (
      <View
        style={[
          styles.wrap,
          { width: size, height: size, borderRadius: size / 2 },
          style,
        ]}
      >
        {svg}
      </View>
    );
  }

  // Graceful styled fallback monogram for custom/exotic symbols
  const accent = getCoinAccentColor(norm);
  const label = norm.slice(0, size < 24 ? 2 : 3);
  const fontSize = Math.max(8, Math.round(size * (label.length >= 3 ? 0.27 : 0.34)));

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: accent,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.fallbackText,
          { fontSize, lineHeight: Math.round(fontSize * 1.15) },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  fallbackText: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
