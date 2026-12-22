/**
 * DEV-ONLY UI bar for previewing Free / Plus / Plus Lifetime / Pro / Lifetime + Pro
 * states on-device. Renders nothing in release builds (`!__DEV__`).
 *
 * EASY REMOVAL: delete this file + `devPlanPreviewStore.ts`.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { FlaskConical } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import {
  useDevPlanPreviewStore,
  type DevPreviewMode,
} from './devPlanPreviewStore';

const PREVIEW_OPTIONS: readonly { mode: DevPreviewMode; label: string }[] = [
  { mode: 'real', label: 'Real' },
  { mode: 'free', label: 'Free' },
  { mode: 'plus', label: 'Plus' },
  { mode: 'plus_lifetime', label: 'Lifetime' },
  { mode: 'pro', label: 'Pro' },
  { mode: 'lifetime_pro', label: 'Life + Pro' },
];

export function DevPlanPreviewBar() {
  const { colors } = useTheme();
  const mode = useDevPlanPreviewStore((s) => s.mode);
  const setMode = useDevPlanPreviewStore((s) => s.setMode);

  if (typeof __DEV__ === 'undefined' || !__DEV__) {
    return null;
  }

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: colors.surfaceSubtle,
          borderColor: mode === 'real' ? colors.border : colors.accent,
        },
      ]}
    >
      <View style={styles.header}>
        <FlaskConical size={13} color={mode === 'real' ? colors.textTertiary : colors.accent} />
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600', flex: 1 }]}>
          Dev preview plan{mode !== 'real' ? ` · simulating ${mode.replace('_', ' ')}` : ''}
        </Text>
      </View>

      <View style={styles.pills}>
        {PREVIEW_OPTIONS.map((opt) => {
          const active = mode === opt.mode;
          return (
            <Pressable
              key={opt.mode}
              onPress={() => {
                haptics.selection();
                setMode(opt.mode);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.pill,
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: active ? colors.onAccent : colors.textPrimary,
                    fontWeight: active ? '700' : '500',
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: SPACING.sm + 2,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
});
