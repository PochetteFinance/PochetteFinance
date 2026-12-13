import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

function QuickExpenseWidget() {
  'widget';
  return (
    <Column
      verticalArrangement="spaceBetween"
      modifiers={[
        fillMaxSize(),
        background('#142B25'),
        paddingAll(14),
        openURL('pochette://transaction/new?type=expense'),
      ]}
    >
      <Text color="#8EE4BD" style={{ fontSize: 31, fontWeight: '500' }}>+</Text>
      <Column>
        <Text color="#A8C7B8" style={{ fontSize: 11 }}>Pochette</Text>
        <Text color="#FFFFFF" style={{ fontSize: 15, fontWeight: '700' }} maxLines={1}>Add expense</Text>
      </Column>
    </Column>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
