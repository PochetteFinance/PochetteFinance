import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { SpendingProps } from './types';

function MonthSpendingWidget(props: SpendingProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  const primary = palette?.primary ?? (dark ? '#FAFAFA' : '#09090B');
  const secondary = palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B');
  const accent = palette?.accent ?? (dark ? '#34C796' : '#087654');

  return (
    <VStack alignment="leading" spacing={5} modifiers={[
      padding({ all: 13 }), containerBackground(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF'), 'widget'),
      widgetURL('pochette://insights'),
    ]}>
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(accent), lineLimit(1)]}>{props.month ?? 'This month'}</Text>
        <Spacer />
      </HStack>
      <Spacer minLength={0} />
      {props.spent && !props.private ? (
        <VStack alignment="leading" spacing={3}>
          <Text modifiers={[font({ size: 26, weight: 'bold' }), foregroundStyle(primary), lineLimit(1)]}>{props.spent}</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(secondary), lineLimit(2)]}>{props.partial ? 'Partial spending total' : 'Total spent'}</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(secondary), lineLimit(1)]}>Income {props.income}</Text>
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(primary), lineLimit(2)]}>
          {props.private ? 'Amounts hidden' : 'Open Pochette to see spending'}
        </Text>
      )}
      <Spacer minLength={0} />
    </VStack>
  );
}

export default createWidget('MonthSpending', MonthSpendingWidget, {});
