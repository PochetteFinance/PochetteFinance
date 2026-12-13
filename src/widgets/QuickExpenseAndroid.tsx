import { Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, openURL, padding, size } from '@expo/ui/jetpack-compose/modifiers';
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
    <Column
      horizontalAlignment="center"
      verticalArrangement="center"
      modifiers={[
        fillMaxSize(),
        background(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF')),
        cornerRadius(24),
        padding(10, 10, 10, 10),
        openURL('pochette://transaction/new?type=expense'),
      ]}
    >
      <Image source={{ uri: 'pochette_widget_logo' }} tint={primary} modifiers={[size(36, 36)]} />
      <Spacer modifiers={[size(0, 8)]} />
      <Text color={palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B')}
        style={{ fontSize: 12 }} maxLines={1}>Log a purchase</Text>
      <Spacer modifiers={[size(0, 12)]} />
      <Row
        horizontalArrangement="center"
        verticalAlignment="center"
        modifiers={[fillMaxWidth(), background(accent), cornerRadius(22), padding(4, 9, 4, 9)]}
      >
        <Text color={onAccent} style={{ fontSize: 13, fontWeight: '700' }} maxLines={1}>+ Add expense</Text>
      </Row>
    </Column>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
