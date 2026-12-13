import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background,
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  padding,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

function UpcomingRemindersWidget() {
  'widget';
  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[
        padding({ all: 16 }),
        containerBackground('#FFFFFF', 'widget'),
        widgetURL('pochette://recurring'),
      ]}
    >
      <HStack spacing={8}>
        <Image systemName="calendar" size={17} color="#087654" />
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#45665A')]}>PLAN AHEAD</Text>
        <Spacer />
        <Image systemName="arrow.up.right" size={12} color="#829087" />
      </HStack>
      <Spacer minLength={12} />
      <Text modifiers={[font({ size: 22, weight: 'bold' }), foregroundStyle('#13231C'), lineLimit(2)]}>Bills & reminders</Text>
      <Spacer minLength={4} />
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#65766C'), lineLimit(2)]}>Keep upcoming payments in view.</Text>
      <Spacer minLength={12} />
      <HStack modifiers={[background('#F0F5F1'), clipShape('capsule'), padding({ horizontal: 12, vertical: 8 })]}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle('#087654')]}>View schedule  ›</Text>
      </HStack>
    </VStack>
  );
}

export default createWidget('UpcomingReminders', UpcomingRemindersWidget, {});
