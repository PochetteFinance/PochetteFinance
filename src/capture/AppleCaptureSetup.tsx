import { useCallback, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Text } from '@/components/Typography';
import { Button, Card } from '@/components/ui';
import { getNotificationPermissionStatus, requestNotificationPermission } from '@/services/notifications/scheduler';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { iosCapture } from './native';

const supportsNotifications = Number.parseInt(String(Platform.Version), 10) >= 27;

const notificationSteps = [
  ['Choose the trigger', 'In Shortcuts, open Library → Automation and tap +. If the description screen opens, tap Editor. In the editor’s Automation actions, choose Notification under Apps. Tap App to pick your bank, payment app, or Wallet.'],
  ['Add the Pochette action', 'Add Capture payment notification. Leave Source set to Notification.'],
  ['Pass the payment text', 'In Message or body, select the trigger’s Notification variable. Tap the variable and choose Body or Message in its Get menu. If the payment details are split across the title and body, connect the title too.'],
  ['Save and test', 'Leave the automation enabled. Turn off Show When Run if available and save. Try the next eligible payment while unlocked, then check Smart Capture or tap the review alert.'],
];

const olderSteps = [
  ['Choose a trigger', 'In Shortcuts, open Automation, tap +, and choose Message, Email, or Transaction. For messages or email, narrow the trigger to your payment sender.'],
  ['Select the source', 'Add Capture payment notification and choose Message, Email, or Wallet transaction under Source.'],
  ['Connect the available fields', 'For Message or Email, pass the text into Message or body when available. For Transaction, pass Amount, the explicit currency code, and Merchant if the trigger provides them.'],
  ['Check the result', 'Run a test while the iPhone is unlocked. Check Smart Capture for a draft before relying on the automation.'],
];

const mapping = [
  ['Message or body', 'Body or Message'],
  ['Notification title', 'Title'],
  ['Notification subtitle', 'Subtitle'],
  ['Source app or sender', 'App, if offered'],
];

export function AppleCaptureSetup({ scope, authorized }: { scope: string; authorized: () => boolean }) {
  const { colors } = useTheme();
  const [enabled, setEnabled] = useState<boolean>();
  const [expanded, setExpanded] = useState(false);
  const [step, setStep] = useState(0);
  const [legacy, setLegacy] = useState(!supportsNotifications);
  const [alerts, setAlerts] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const native = iosCapture;
  const mode = legacy ? olderSteps : notificationSteps;
  const [stepTitle, stepDetail] = mode[step];

  useFocusEffect(useCallback(() => {
    if (!native) return;
    let active = true;
    void Promise.all([native.isEnabled(scope), getNotificationPermissionStatus()]).then(([isEnabled, permission]) => {
      if (active) { setEnabled(isEnabled); setAlerts(permission); }
    }).catch(() => {
      if (active) setError('Unlock your iPhone and reopen Smart Capture to check automation access.');
    });
    return () => { active = false; };
  }, [scope, native]));

  async function perform(task: () => Promise<void>) {
    if (!authorized() || busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch { setError('Could not complete this step. Unlock your iPhone and try again.'); }
    finally { setBusy(false); }
  }

  return (
    <Card style={styles.section}>
      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>iPhone automations</Text>
      <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
        {supportsNotifications
          ? 'Use Shortcuts to send Pochette selected payment notifications. Drafts stay on this iPhone for review.'
          : 'Use a Transaction, Message, or Email automation. The Notification trigger requires iOS 27 or later.'}
      </Text>
      {native ? (
        <>
          <Button title={enabled ? 'Open Shortcuts' : 'Set up in Shortcuts'} variant={enabled ? 'primary' : 'secondary'}
            disabled={busy || enabled === undefined} onPress={() => void perform(async () => {
              if (!enabled) {
                await native.configure(scope, true);
                setEnabled(true);
              }
              setExpanded(true);
              await Linking.openURL('shortcuts://');
            })} />
          {enabled && alerts !== 'granted' && alerts !== 'unsupported' && (
            <Button title="Allow review alerts" variant="secondary" disabled={busy} onPress={() => void perform(async () => {
              if (alerts === 'denied') await Linking.openSettings();
              else setAlerts((await requestNotificationPermission()).status);
            })} />
          )}
          <Button title={expanded ? 'Hide tutorial' : 'View setup tutorial'} variant="ghost" onPress={() => setExpanded(!expanded)} />
          {enabled && <Button title="Turn off iPhone automations" variant="ghost" disabled={busy}
            onPress={() => void perform(async () => {
              await native.configure(scope, false);
              setEnabled(false);
            })} />}
        </>
      ) : (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
          Use an updated iPhone build for background capture. In the meantime, the Import payment receipt action opens Pochette for review.
        </Text>
      )}
      {!!native && expanded && (
        <View style={styles.guide}>
          {supportsNotifications && <View style={styles.modes}>
            <Button title="Notifications" size="sm" variant={legacy ? 'secondary' : 'primary'} onPress={() => { setLegacy(false); setStep(0); }} />
            <Button title="Other triggers" size="sm" variant={legacy ? 'primary' : 'secondary'} onPress={() => { setLegacy(true); setStep(0); }} />
          </View>}
            <View style={[styles.step, { backgroundColor: colors.surfaceSubtle }]}>
              <View style={styles.stepCopy}>
                <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Step {step + 1} of {mode.length}</Text>
                <Text accessibilityRole="header" style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{stepTitle}</Text>
                <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{stepDetail}</Text>
                {!legacy && step === 2 && (
                  <View style={[styles.mapping, { borderColor: colors.border }]}>
                    {mapping.map(([field, input]) => (
                      <View key={field} style={styles.field}>
                        <Text style={[styles.fieldName, TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{field}</Text>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{input}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {step === mode.length - 1 && <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Try a payment alert that shows the amount and merchant. If the preview hides the payment details, share or paste the full receipt instead.
                </Text>}
              </View>
            </View>
          <View style={styles.modes}>
            <Button title="Back" size="sm" variant="secondary" disabled={step === 0} onPress={() => setStep(step - 1)} />
            <Button title={step + 1 === mode.length ? 'Done' : 'Next'} size="sm" onPress={() => {
              if (step + 1 < mode.length) setStep(step + 1);
              else { setExpanded(false); setStep(0); }
            }} />
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            Shortcuts controls whether each automation runs while the phone is locked. It may withhold hidden content. Unlock once after restarting before background capture can resume.
          </Text>
        </View>
      )}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  guide: { gap: SPACING.md },
  step: { borderRadius: RADII.md, padding: SPACING.md },
  stepCopy: { gap: SPACING.xs },
  mapping: { gap: SPACING.xs, marginTop: SPACING.xs, padding: SPACING.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.sm },
  field: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.xs },
  fieldName: { flex: 1 },
});
