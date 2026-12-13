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

function QuickExpenseWidget() {
  'widget';
  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[
        padding({ all: 16 }),
        containerBackground('#FFFFFF', 'widget'),
        widgetURL('pochette://transaction/new?type=expense'),
      ]}
    >
      <HStack spacing={8}>
        <Image systemName="p.circle.fill" size={19} color="#087654" />
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#45665A')]}>POCHETTE</Text>
        <Spacer />
        <Image systemName="arrow.up.right" size={12} color="#829087" />
      </HStack>
      <Spacer minLength={10} />
      <Text modifiers={[font({ size: 24, weight: 'bold' }), foregroundStyle('#13231C')]}>Add expense</Text>
      <Spacer minLength={3} />
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#65766C'), lineLimit(2)]}>Capture it while it’s fresh.</Text>
      <Spacer minLength={12} />
      <HStack
        spacing={7}
        modifiers={[background('#087654'), clipShape('capsule'), padding({ horizontal: 12, vertical: 8 })]}
      >
        <Image systemName="plus" size={12} color="#FFFFFF" />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle('#FFFFFF')]}>New expense</Text>
      </HStack>
    </VStack>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
