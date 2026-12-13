import { Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  clip,
  fillMaxSize,
  openURL,
  paddingAll,
  size,
  Shapes,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

function QuickExpenseWidget() {
  'widget';
  return (
    <Column
      verticalArrangement="spaceBetween"
      modifiers={[
        fillMaxSize(),
        background('#FFFFFF'),
        paddingAll(16),
        openURL('pochette://transaction/new?type=expense'),
      ]}
    >
      <Column>
        <Row horizontalArrangement="spaceBetween" verticalAlignment="center">
          <Row verticalAlignment="center">
            <Image
              source={require('../../assets/images/pochette.png')}
              contentDescription="Pochette logo"
              modifiers={[size(24, 24), clip(Shapes.RoundedCorner(6))]}
            />
            <Text color="#45665A" style={{ fontSize: 12, fontWeight: '700' }}>  POCHETTE</Text>
          </Row>
          <Text color="#829087" style={{ fontSize: 11, fontWeight: '600' }}>OPEN</Text>
        </Row>
        <Spacer modifiers={[size(0, 12)]} />
        <Text color="#13231C" style={{ fontSize: 22, fontWeight: '700' }}>Add expense</Text>
        <Spacer modifiers={[size(0, 4)]} />
        <Text color="#65766C" style={{ fontSize: 12 }} maxLines={2}>Capture it while it is fresh.</Text>
        <Spacer modifiers={[size(0, 12)]} />
        <Row
          verticalAlignment="center"
          modifiers={[background('#087654'), clip(Shapes.RoundedCorner(22)), paddingAll(10)]}
        >
          <Text color="#FFFFFF" style={{ fontSize: 13, fontWeight: '700' }}>+  New expense</Text>
        </Row>
      </Column>
    </Column>
  );
}

export default createWidget('QuickExpense', QuickExpenseWidget, {});
