import { openScreen } from '@/utils/openScreen';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AccentSwitch, Button, Card, ScreenContainer } from '@/components/ui';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { hasAndroidAppFunctions, hasSiriIntents } from '@/components/voice/NativeAssistantListener';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { assistantActions, assistantExamples, type AssistantAction } from '@/voice/externalActions';

const actions = Object.keys(assistantActions) as AssistantAction[];

export default function AssistantIntegrations() {
  const { colors } = useTheme();
  const enabled = useFinanceStore(state => state.settings.systemAssistantEnabled !== false);
  const updateSettings = useFinanceStore(state => state.updateSettings);
  const [toggleError, setToggleError] = useState(false);
  const mobile = Platform.OS === 'android' || Platform.OS === 'ios';
  const body = { ...TYPOGRAPHY.body, color: colors.textSecondary };
  const title = { ...TYPOGRAPHY.headline, color: colors.textPrimary };
  return (
    <ScreenContainer scroll cloudRefresh={false}>
      <ResponsiveHeader title="Assistant Integrations" backFallback="/settings" maxWidth={680} />
      <View style={styles.body}>
        <Card style={styles.section}>
          <Text style={title}>Pochette Voice</Text>
          <Text style={body}>Use private commands and on-device speech on supported devices.</Text>
          <Button title="Voice settings" variant="secondary" onPress={() => openScreen('/settings/voice')} />
        </Card>
        {mobile && (
          <Card style={styles.section}>
            <View style={styles.row}>
              <Text style={[title, styles.grow]}>Allow system assistant requests</Text>
              <AccentSwitch
                accessibilityLabel="Allow system assistant requests"
                value={enabled}
                onValueChange={(systemAssistantEnabled) => {
                  setToggleError(false);
                  void updateSettings({ systemAssistantEnabled }).catch(() => setToggleError(true));
                }}
              />
            </View>
            <Text style={body}>Your assistant can send a request. Unlock Pochette to see financial results and tap Confirm to save a transaction.</Text>
            {toggleError && <Text accessibilityRole="alert" style={{ color: colors.expense }}>Could not save this setting. Try again.</Text>}
          </Card>
        )}
        {Platform.OS === 'ios' ? (
          <Card style={styles.section}>
            <Text style={title}>Siri & Shortcuts</Text>
            <Text style={body}>{hasSiriIntents ? 'App Shortcuts are included in this build.' : 'Use a Pochette build that includes Siri App Shortcuts.'}</Text>
            <Text style={body}>Open Shortcuts, find Pochette under App Shortcuts, and try “Add an expense in Pochette” or “Show spending in Pochette.” Edit a shortcut to supply an amount, currency, or wallet name.</Text>
          </Card>
        ) : Platform.OS === 'android' ? (
          <Card style={styles.section}>
            <Text style={title}>Gemini & launcher shortcuts</Text>
            <Text style={body}>{hasAndroidAppFunctions()
              ? 'AppFunctions are installed. Gemini access depends on Google Connected Apps approval and tester eligibility.'
              : 'Direct Gemini access requires Android 16 or later, an AppFunctions build, and Google Connected Apps preview access.'}</Text>
            <Text style={body}>Touch and hold the Pochette app icon for shortcuts to Voice, Add expense, Spending, and Activity.</Text>
          </Card>
        ) : null}
        <Card style={styles.section}>
          <Text style={title}>Privacy</Text>
          <Text style={body}>Siri and Gemini process what you tell them under their own settings. Pochette keeps your records and financial results in the app. System requests expire after two minutes.</Text>
        </Card>
        <Card style={styles.section}>
          <Text style={title}>Supported actions</Text>
          {actions.map(action => (
            <View key={action}>
              <Text style={title}>{assistantActions[action].title}</Text>
              <Text style={body}>{assistantExamples(action)[0]}</Text>
            </View>
          ))}
        </Card>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { maxWidth: 680, width: '100%', alignSelf: 'center', gap: SPACING.md },
  section: { gap: SPACING.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
});
