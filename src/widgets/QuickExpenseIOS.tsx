import { Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

function QuickExpenseWidget() {
  'widget';
  return (
    <VStack
      alignment="leading"
      spacing={5}
      modifiers={[
        padding({ all: 16 }),
        containerBackground('#142B25', 'widget'),
        widgetURL('pochette://transaction/new?type=expense'),
      ]}
    >
      <Image systemName="plus.circle.fill" size={31} color="#8EE4BD" />
      <Spacer minLength={6} />
      <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle('#A8C7B8')]}>Pochette</Text>
      <Text modifiers={[font({ size: 18, weight: 'bold' }), foregroundStyle('#FFFFFF'), lineLimit(1)]}>
        Add expense
      </Text>
    </VStack>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
