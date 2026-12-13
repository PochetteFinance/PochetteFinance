import { Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, paddingAll, size } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetThemeProps } from './types';

function QuickVoiceWideWidget(props: WidgetThemeProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  return (
    <Row verticalAlignment="center" horizontalArrangement="center" modifiers={[
      fillMaxSize(), background(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF')),
      cornerRadius(24), paddingAll(12), openURL('pochette://voice'),
    ]}>
      <Image source={{ uri: 'pochette_mic' }} contentDescription="Quick Voice"
        tint={palette?.onAccent ?? (dark ? '#041A12' : '#FFFFFF')}
        modifiers={[size(56, 56), background(palette?.accent ?? (dark ? '#34C796' : '#087654')), cornerRadius(28), paddingAll(10)]} />
      <Spacer modifiers={[size(14, 0)]} />
      <Column>
        <Text color={palette?.primary ?? (dark ? '#FAFAFA' : '#09090B')} style={{ fontSize: 16, fontWeight: '700' }}>Pochette Voice</Text>
        <Spacer modifiers={[size(0, 4)]} />
        <Text color={palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B')} style={{ fontSize: 13 }} maxLines={2}>Log a purchase or ask about spending</Text>
      </Column>
    </Row>
  );
}
export default createWidget('QuickVoiceWide', QuickVoiceWideWidget, {});
