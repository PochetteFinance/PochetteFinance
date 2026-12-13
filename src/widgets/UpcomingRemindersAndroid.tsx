import { Box, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, size } from '@expo/ui/jetpack-compose/modifiers';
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
    <Box contentAlignment="topStart" modifiers={[
      fillMaxSize(), background(palette?.surface ?? (dark ? '#0E0E10' : '#FFFFFF')),
      cornerRadius(24), padding(16, 14, 16, 14), openURL(url),
    ]}>
      <Box contentAlignment="centerStart" modifiers={[fillMaxSize(), padding(0, 30, 0, 0)]}>
        {bills.length ? (
          <Column modifiers={[fillMaxWidth()]}>
            {bills.map((bill, index) => (
              <Column key={index}>
                {index > 0 && <Box modifiers={[fillMaxWidth(), padding(0, 8, 0, 8)]}>
                  <Box modifiers={[fillMaxWidth(), height(1), background(dark ? '#323237' : '#E8E8EA')]} />
                </Box>}
                <Box contentAlignment="centerStart" modifiers={[fillMaxWidth(), height(43)]}>
                  <Column horizontalAlignment="center" verticalArrangement="center"
                    modifiers={[size(42, 43), background(soft), cornerRadius(11)]}>
                    <Text color={accent} style={{ fontSize: 17, fontWeight: '700' }} maxLines={1}>{bill.day ?? '–'}</Text>
                    <Text color={accent} style={{ fontSize: 10, fontWeight: '600' }} maxLines={1}>{bill.month ?? 'Due'}</Text>
                  </Column>
                  <Column verticalArrangement="center" modifiers={[fillMaxSize(), padding(53, 0, 0, 0)]}>
                    <Text color={primary} style={{ fontSize: 15, fontWeight: '700' }} maxLines={1}>{bill.title}</Text>
                    {(bill.amount || bill.overdue || !bill.day) && (
                      <Box contentAlignment="centerStart" modifiers={[fillMaxWidth(), height(16)]}>
                        {(bill.overdue || !bill.day) && (
                          <Text color={secondary} style={{ fontSize: 11 }} maxLines={1}>
                            {bill.overdue ? 'Overdue' : bill.detail}
                          </Text>
                        )}
                        {bill.amount && <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
                          <Text color={primary} style={{ fontSize: 12, fontWeight: '600' }} maxLines={1}>{bill.amount}</Text>
                        </Box>}
                      </Box>
                    )}
                  </Column>
                </Box>
              </Column>
            ))}
          </Column>
        ) : (
          <Column modifiers={[fillMaxWidth()]}>
            <Text color={primary} style={{ fontSize: 18, fontWeight: '700' }} maxLines={1}>
              {props.locked ? 'Details are private' : 'No bills scheduled'}
            </Text>
            <Spacer modifiers={[size(0, 8)]} />
            <Row modifiers={[background(soft), cornerRadius(12), padding(10, 7, 10, 7)]}>
              <Text color={accent} style={{ fontSize: 13, fontWeight: '700' }} maxLines={1}>
                {props.locked ? 'Unlock in Pochette' : '+ Schedule a bill'}
              </Text>
            </Row>
          </Column>
        )}
      </Box>
      <Box contentAlignment="topStart" modifiers={[fillMaxWidth()]}>
        <Text color={primary} style={{ fontSize: 16, fontWeight: '700' }} maxLines={1}>Bills</Text>
        {count > 0 && <Box contentAlignment="topEnd" modifiers={[fillMaxWidth()]}>
          <Text color={secondary} style={{ fontSize: 11 }} maxLines={1}>{count} scheduled</Text>
        </Box>}
      </Box>
    </Box>
  );
}

export default createWidget('UpcomingReminders', UpcomingRemindersWidget, {});
