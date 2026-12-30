import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Button, Card, InputField, ScreenContainer } from '@/components/ui';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { consumeNativeAssistant } from '@/components/voice/NativeAssistantListener';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { safeGoBack } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useVoicePreferences } from '@/voice/preferences';
import { parseAssistantRoute, readAssistantRequest, type AssistantRequest } from '@/voice/assistantHandoff';
import { assistantSpec, createAssistantGateway, periods, type AssistantInputs } from '@/voice/externalActions';
import type { Reply } from '@/voice/engine';

const labels: Record<keyof AssistantInputs, string> = {
  amount: 'Amount', currency: 'Currency code', account: 'Wallet', destination: 'Receiving wallet',
  category: 'Category', date: 'Date', note: 'Note', vehicle: 'Vehicle', budget: 'Budget', goal: 'Savings goal',
  period: 'Period', name: 'Name', frequency: 'Frequency', transaction: 'Transaction',
  person: 'Person', recurring: 'Recurring payment', rate: 'Exchange rate',
};
const close = () => safeGoBack('/(tabs)');

export default function AssistantActionScreen() {
  const { action, token } = useLocalSearchParams();
  const profile = useVoicePreferences();
  const integrationsEnabled = useFinanceStore(state => state.settings.systemAssistantEnabled !== false);
  const route = parseAssistantRoute(action, token);
  return <AssistantRequestScreen key={route?.token ?? route?.action ?? 'invalid'} route={route} profile={profile} enabled={integrationsEnabled} />;
}

function AssistantRequestScreen({ route, profile, enabled }: {
  route: ReturnType<typeof parseAssistantRoute>;
  profile: ReturnType<typeof useVoicePreferences>;
  enabled: boolean;
}) {
  const { colors } = useTheme();
  const [request, setRequest] = useState<AssistantRequest | null>(() => route?.action ? { action: route.action, inputs: {} } : null);
  const [input, setInput] = useState<AssistantInputs>({});
  const [reply, setReply] = useState<Reply>();
  const [working, setWorking] = useState(false);
  const [taken, setTaken] = useState(false);
  const [paused, setPaused] = useState(false);
  const [requestScope, setRequestScope] = useState<string | null>(null);
  const access = useRef({ profile, enabled });
  const running = useRef(false);
  const epoch = useRef(0);
  const invoked = useRef(false);
  const tokenConsumed = useRef(false);
  const owner = useRef(profile.scope);
  const gateway = useRef<ReturnType<typeof createAssistantGateway> | undefined>(undefined);
  const token = route?.token;
  useLayoutEffect(() => { access.current = { profile, enabled }; }, [profile, enabled]);

  useFocusEffect(useCallback(() => {
    const invalidate = () => {
      epoch.current++;
      gateway.current?.cancel();
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' || !invoked.current) return;
      invalidate();
      setPaused(true);
      setInput({});
      setReply(undefined);
      setRequest(null);
      setWorking(false);
    });
    return () => { subscription.remove(); invalidate(); };
  }, []));

  const run = useCallback(async (next: AssistantRequest, fields: AssistantInputs, confirm = false) => {
    if (running.current || !access.current.profile.authorized() || !access.current.enabled ||
      !access.current.profile.ready || owner.current !== access.current.profile.scope) return;
    invoked.current = true;
    running.current = true;
    gateway.current ??= createAssistantGateway({
      getState: useFinanceStore.getState,
      authorized: () => access.current.enabled && access.current.profile.authorized() && owner.current === access.current.profile.scope,
      navigate: (path) => router.replace(path as Href),
      preferences: () => access.current.profile.preferences,
    });
    const session = gateway.current;
    const generation = epoch.current;
    setWorking(true);
    try {
      const result = await (confirm ? session.confirm() : session.prepare(next.action, fields));
      if (generation === epoch.current) setReply(result);
    } finally {
      running.current = false;
      if (generation === epoch.current) setWorking(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!profile.ready || !profile.scope || !enabled) return;
    const start = () => {
      if (!access.current.profile.authorized()) return;
      if (!owner.current) owner.current = access.current.profile.scope;
      if (invoked.current || tokenConsumed.current) return;
      tokenConsumed.current = true;
      const next = token ? readAssistantRequest(consumeNativeAssistant(token)) : request;
      setTaken(true);
      if (!next) return;
      setRequestScope(owner.current);
      setRequest(next);
      setInput(next.inputs);
      void run(next, next.inputs);
    };
    let frame = requestAnimationFrame(start);
    const resume = AppState.addEventListener('change', state => {
      cancelAnimationFrame(frame);
      if (state === 'active') frame = requestAnimationFrame(start);
    });
    return () => { cancelAnimationFrame(frame); resume.remove(); };
  }, [profile.ready, profile.scope, enabled, request, token, run]));

  const spec = request ? assistantSpec(request.action) : undefined;
  const fields = spec?.inputs ?? [];
  const scopeChanged = requestScope !== null && requestScope !== profile.scope;
  const change = (field: keyof AssistantInputs, value: string) => {
    gateway.current?.cancel();
    setReply(undefined);
    setInput(current => ({ ...current, [field]: value }));
  };

  return (
    <ScreenContainer scroll cloudRefresh={false}>
      <ResponsiveHeader title={spec?.title ?? 'Assistant request'} backFallback="/(tabs)" maxWidth={600} />
      <View style={styles.body}>
        {!enabled || !route || paused || scopeChanged || taken && !request ? (
          <Card>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
              {!enabled ? 'Assistant integrations are off in Settings.' : 'This request is unavailable. Start again from your assistant.'}
            </Text>
          </Card>
        ) : !profile.ready || !request ? (
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>Waiting for Pochette to unlock…</Text>
        ) : (
          <>
            {reply ? (
              <Card style={styles.reply}>
                <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>{reply.title ?? reply.message}</Text>
                {reply.title && <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{reply.message}</Text>}
                {reply.kind === 'question' && reply.field ? (
                  <View style={styles.choices}>
                    {reply.details?.slice(0, 8).map(detail => (
                      <Button key={detail} title={detail} size="sm" variant="secondary" onPress={() => {
                        const next = { ...input, [reply.field!]: detail };
                        setInput(next);
                        void run(request, next);
                      }} />
                    ))}
                  </View>
                ) : reply.details?.map((detail, index) => (
                  <Text key={index} style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{detail}</Text>
                ))}
              </Card>
            ) : null}
            {reply?.kind !== 'success' && fields.length > 0 && (
              <Card style={styles.reply}>
                {fields.map(field => field === 'period' ? (
                  <View key={field} style={styles.choices}>
                    {periods.map(period => (
                      <Button key={period} title={period} size="sm" disabled={working}
                        variant={(input.period || 'this month') === period ? 'primary' : 'secondary'}
                        onPress={() => change('period', period)} />
                    ))}
                  </View>
                ) : (
                  <InputField key={field} label={labels[field]} value={input[field] ?? ''}
                    editable={!working} onChangeText={value => change(field, value)}
                    autoCapitalize={field === 'currency' ? 'characters' : 'sentences'}
                    keyboardType={field === 'amount' ? 'decimal-pad' : 'default'} />
                ))}
              </Card>
            )}
            {reply?.kind !== 'success' ? (
              <Button title={reply?.kind === 'confirm' ? 'Confirm' : fields.length ? 'Review request' : 'Continue'}
                loading={working} onPress={() => void run(request, input, reply?.kind === 'confirm')} />
            ) : null}
          </>
        )}
        <Button title={reply?.kind === 'success' ? 'Done' : 'Close'} variant="secondary" disabled={working} onPress={close} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: SPACING.md },
  reply: { gap: SPACING.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
