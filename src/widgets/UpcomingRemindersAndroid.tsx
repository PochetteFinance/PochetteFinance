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

function UpcomingRemindersWidget() {
  'widget';
  return (
    <Column
      verticalArrangement="spaceBetween"
      modifiers={[fillMaxSize(), background('#FFFFFF'), paddingAll(16), openURL('pochette://recurring')]}
    >
      <Column>
        <Row horizontalArrangement="spaceBetween" verticalAlignment="center">
          <Row verticalAlignment="center">
            <Image
              source={require('../../assets/images/pochette.png')}
              contentDescription="Pochette logo"
              modifiers={[size(24, 24), clip(Shapes.RoundedCorner(6))]}
            />
            <Text color="#45665A" style={{ fontSize: 12, fontWeight: '700' }}>  PLAN AHEAD</Text>
          </Row>
          <Text color="#829087" style={{ fontSize: 11, fontWeight: '600' }}>OPEN</Text>
        </Row>
        <Spacer modifiers={[size(0, 12)]} />
        <Text color="#13231C" style={{ fontSize: 20, fontWeight: '700' }}>Bills & reminders</Text>
        <Spacer modifiers={[size(0, 4)]} />
        <Text color="#65766C" style={{ fontSize: 12 }} maxLines={2}>Keep upcoming payments in view.</Text>
        <Spacer modifiers={[size(0, 12)]} />
        <Row
          verticalAlignment="center"
          modifiers={[background('#F0F5F1'), clip(Shapes.RoundedCorner(22)), paddingAll(10)]}
        >
          <Text color="#087654" style={{ fontSize: 13, fontWeight: '700' }}>View schedule</Text>
        </Row>
      </Column>
    </Column>
  );
}

export default createWidget('UpcomingReminders', UpcomingRemindersWidget, {});
