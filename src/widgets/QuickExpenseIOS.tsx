import { Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background, clipShape, containerBackground, font, foregroundStyle, frame,
  lineLimit, padding, renderingMode, resizable, widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { QuickExpenseProps } from './types';

function QuickExpenseWidget(props: QuickExpenseProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  const primary = palette?.primary ?? (dark ? '#FAFAFA' : '#09090B');
  const accent = palette?.accent ?? (dark ? '#34C796' : '#087654');
  const onAccent = palette?.onAccent ?? (dark ? '#041A12' : '#FFFFFF');

  return (
    <VStack spacing={0} modifiers={[
      padding({ all: 12 }),
      containerBackground(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF'), 'widget'),
      widgetURL('pochette://transaction/new?type=expense'),
    ]}>
      <Spacer />
      {props.logoUri
        ? <Image uiImage={props.logoUri} modifiers={[renderingMode('template'), resizable(), frame({ width: 40, height: 40 }), foregroundStyle(primary)]} />
        : <Text modifiers={[font({ size: 38, weight: 'heavy' }), foregroundStyle(primary)]}>P</Text>}
      <Spacer minLength={8} />
      <Text modifiers={[font({ size: 12 }), foregroundStyle(palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B'))]}>
        Log a purchase
      </Text>
      <Spacer minLength={12} />
      <Text modifiers={[
        font({ size: 13, weight: 'semibold' }), foregroundStyle(onAccent), lineLimit(1),
        padding({ horizontal: 14, vertical: 10 }),
        background(accent), clipShape('capsule'),
      ]}>+ Add expense</Text>
    </VStack>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
