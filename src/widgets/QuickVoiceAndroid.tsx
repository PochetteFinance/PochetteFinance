import { Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, paddingAll, size } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetThemeProps } from './types';

function QuickVoiceWidget(props: WidgetThemeProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  const primary = palette?.primary ?? (dark ? '#FAFAFA' : '#09090B');
  return (
    <Column horizontalAlignment="center" verticalArrangement="center" modifiers={[
      fillMaxSize(), background(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF')),
      cornerRadius(24), paddingAll(8), openURL('pochette://voice'),
    ]}>
      <Image source={{ uri: 'pochette_mic' }} contentDescription="Quick Voice"
        tint={palette?.onAccent ?? (dark ? '#041A12' : '#FFFFFF')}
        modifiers={[size(56, 56), background(palette?.accent ?? (dark ? '#34C796' : '#087654')), cornerRadius(28), paddingAll(10)]} />
      <Spacer modifiers={[size(0, 9)]} />
      <Row verticalAlignment="center">
        <Image source={{ uri: 'pochette_widget_logo' }} tint={primary} modifiers={[size(14, 14)]} />
        <Text color={primary} style={{ fontSize: 13, fontWeight: '700' }}>  Voice</Text>
      </Row>
    </Column>
  );
}
export default createWidget('QuickVoice', QuickVoiceWidget, {});
