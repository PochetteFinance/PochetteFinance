import { Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, padding, size } from '@expo/ui/jetpack-compose/modifiers';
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
    <Column verticalArrangement="center" modifiers={[
      fillMaxSize(), background(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF')),
      cornerRadius(24), padding(13, 8, 13, 8), openURL('pochette://insights'),
    ]}>
      <Text color={accent} style={{ fontSize: 13, fontWeight: '700' }} maxLines={1}>
        {props.month ?? 'This month'}
      </Text>
      <Spacer modifiers={[size(0, 5)]} />
      {props.spent && !props.private ? (
        <Column>
          <Text color={primary} style={{ fontSize: 25, fontWeight: '700' }} maxLines={1}>{props.spent}</Text>
          <Text color={secondary} style={{ fontSize: 12 }} maxLines={1}>{props.partial ? 'Partial spending total' : 'Total spent'}</Text>
          <Spacer modifiers={[size(0, 7)]} />
          <Text color={secondary} style={{ fontSize: 12 }} maxLines={1}>Income {props.income}</Text>
        </Column>
      ) : (
        <Text color={primary} style={{ fontSize: 14, fontWeight: '700' }} maxLines={2}>
          {props.private ? 'Amounts hidden' : 'Open Pochette to see spending'}
        </Text>
      )}
    </Column>
  );
}

export default createWidget('MonthSpending', MonthSpendingWidget, {});
