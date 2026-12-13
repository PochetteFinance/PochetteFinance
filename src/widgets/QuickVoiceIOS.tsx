import { HStack, Image, Text, VStack } from '@expo/ui/swift-ui';
import { background, clipShape, containerBackground, font, foregroundStyle, frame, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { WidgetThemeProps } from './types';

function QuickVoiceWidget(props: WidgetThemeProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  const mic = <Image systemName="mic.fill" size={28} color={palette?.onAccent ?? (dark ? '#041A12' : '#FFFFFF')}
    modifiers={[frame({ width: 60, height: 60 }), background(palette?.accent ?? (dark ? '#34C796' : '#087654')), clipShape('circle')]} />;
  const title = <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(palette?.primary ?? (dark ? '#FAFAFA' : '#09090B'))]}>Pochette Voice</Text>;
  return (
    <VStack modifiers={[padding({ all: 12 }), widgetURL('pochette://voice'),
      containerBackground(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF'), 'widget')]}>
      {environment.widgetFamily === 'systemMedium' ? (
        <HStack spacing={16}>{mic}
          <VStack alignment="leading" spacing={5}>{title}
            <Text modifiers={[font({ size: 13 }), foregroundStyle(palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B'))]}>Log a purchase or ask about spending</Text>
          </VStack>
        </HStack>
      ) : <VStack spacing={10}>{mic}{title}</VStack>}
    </VStack>
  );
}
export default createWidget('QuickVoice', QuickVoiceWidget, {});
