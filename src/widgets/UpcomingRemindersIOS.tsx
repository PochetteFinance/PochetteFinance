import { Divider, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, containerBackground, cornerRadius, font, foregroundStyle, frame, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { RemindersProps } from './types';

function UpcomingRemindersWidget(props: RemindersProps, environment: WidgetEnvironment) {
  'widget';
  const dark = props.appearance === 'dark' || (props.appearance !== 'light' && environment.colorScheme === 'dark');
  const palette = dark ? props.dark : props.light;
  const primary = palette?.primary ?? (dark ? '#FAFAFA' : '#09090B');
  const secondary = palette?.secondary ?? (dark ? '#A1A1AA' : '#52525B');
  const accent = palette?.accent ?? (dark ? '#34C796' : '#087654');
  const soft = palette?.accentSoft ?? (dark ? '#17332B' : '#EAF5F0');
  const bills = props.locked ? [] : (props.bills ?? []);
  const count = props.scheduledCount ?? bills.length;
  const url = !props.locked && !count ? 'pochette://recurring?widgetAction=new' : 'pochette://recurring';

  return (
    <VStack alignment="leading" spacing={7} modifiers={[
      padding({ horizontal: 15, vertical: 11 }),
      containerBackground(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF'), 'widget'), widgetURL(url),
    ]}>
      <HStack>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle(primary)]}>Upcoming bills</Text>
        <Spacer />
        {count > 0 && <Text modifiers={[font({ size: 11 }), foregroundStyle(secondary)]}>{count} scheduled</Text>}
      </HStack>
      <Spacer minLength={0} />
      {bills.length ? bills.map((bill, index) => (
        <VStack key={index} spacing={5}>
          {index > 0 && <Divider />}
          <HStack spacing={9}>
            <VStack spacing={0} modifiers={[frame({ width: 38, height: 36 }), background(soft), cornerRadius(9)]}>
              <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle(accent), lineLimit(1)]}>{bill.day ?? '–'}</Text>
              <Text modifiers={[font({ size: 10, weight: 'semibold' }), foregroundStyle(accent), lineLimit(1)]}>{bill.month ?? 'Due'}</Text>
            </VStack>
            <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(primary), lineLimit(1)]}>{bill.title}</Text>
            <Spacer minLength={5} />
            <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary), lineLimit(1)]}>
              {bill.overdue ? (bill.amount ? 'Overdue · ' + bill.amount : 'Overdue') : (bill.amount ?? bill.detail)}
            </Text>
          </HStack>
        </VStack>
      )) : (
        <VStack alignment="leading" spacing={8}>
          <Text modifiers={[font({ size: 20, weight: 'semibold' }), foregroundStyle(primary)]}>
            {props.locked ? 'Details are private' : 'No bills scheduled'}
          </Text>
          <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(accent),
            padding({ horizontal: 11, vertical: 7 }), background(soft), cornerRadius(10)]}>
            {props.locked ? 'Unlock in Pochette' : '+ Schedule a bill'}
          </Text>
        </VStack>
      )}
      <Spacer minLength={0} />
    </VStack>
  );
}

export default createWidget('UpcomingReminders', UpcomingRemindersWidget, {});
