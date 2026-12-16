import { openScreen } from '@/utils/openScreen';
import React, { useContext } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { type Href } from 'expo-router';
import { LockKeyhole } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { useMembershipAccess } from '@/membership/access';
import { VoiceAccess } from '@/voice/access';

export function VoiceAccessNotice({ scope }: { scope: string | null }) {
  const { colors } = useTheme();
  const { canUsePro } = useMembershipAccess();
  const { unlocked } = useContext(VoiceAccess);
  const onboarded = useFinanceStore(state => state.settings.hasCompletedOnboarding);
  const signedIn = useFinanceStore(state => !!state.syncStatus.userEmail);
  if (scope || !unlocked) return <ActivityIndicator style={styles.center} color={colors.accent} />;
  return (
    <View style={styles.center}>
      <LockKeyhole color={colors.textPrimary} size={29} />
      <Text style={[TYPOGRAPHY.title1, styles.text, { color: colors.textPrimary }]}>
        {!canUsePro && onboarded ? 'Voice is included in Pro' : !onboarded ? 'Finish setting up Pochette' : signedIn ? 'Check your account' : 'Sign in to use Voice'}
      </Text>
      <Text style={[TYPOGRAPHY.body, styles.text, { color: colors.textSecondary }]}>
        {!canUsePro && onboarded ? 'Compare plans in Membership.' : onboarded ? 'Voice needs the account that owns this device’s ledger.' : 'Complete setup before using Quick Voice.'}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => openScreen((!onboarded ? '/onboarding' : canUsePro ? '/settings/sync' : '/settings/membership?plan=pro') as Href)}
        style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.65 : 1 }]}>
        <Text style={[TYPOGRAPHY.headline, { color: colors.onAccent }]}>{!onboarded ? 'Get started' : canUsePro ? 'Open account settings' : 'View Pro'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 26, gap: 12 },
  text: { textAlign: 'center', maxWidth: 380 },
  button: { borderRadius: RADII.pill, paddingVertical: 14, paddingHorizontal: 20, marginTop: 8 },
});
