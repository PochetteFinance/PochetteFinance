import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { Camera, Images, ScanLine, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import type { ReceiptSource } from './native';

import { useEntitlements } from '@/membership/access';
import { openScreen } from '@/utils/openScreen';

export function ReceiptScanActions({ disabled, onScan }: { disabled: boolean; onScan: (source: ReceiptSource) => void }) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { canScanReceipts } = useEntitlements();
  const [chooserVisible, setChooserVisible] = useState(false);
  const open = useRef(false);
  const pendingSource = useRef<ReceiptSource | null>(null);
  const launchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingSource = () => {
    if (launchTimer.current) {
      clearTimeout(launchTimer.current);
      launchTimer.current = null;
    }
    const source = pendingSource.current;
    pendingSource.current = null;
    if (source) onScan(source);
  };

  useEffect(() => () => {
    pendingSource.current = null;
    if (launchTimer.current) {
      clearTimeout(launchTimer.current);
      launchTimer.current = null;
    }
  }, []);

  const closeChooser = () => {
    open.current = false;
    setChooserVisible(false);
  };
  const cancelChooser = () => {
    pendingSource.current = null;
    if (launchTimer.current) {
      clearTimeout(launchTimer.current);
      launchTimer.current = null;
    }
    closeChooser();
  };
  const choose = (source: ReceiptSource) => {
    if (!open.current) return;
    haptics.selection();
    pendingSource.current = source;
    closeChooser();
    // On iOS, Modal's onDismiss fires once UIKit finishes tearing down the modal
    // controller. Presenting VisionKit/ImagePicker earlier silently fails and freezes.
    if (Platform.OS !== 'ios') {
      launchTimer.current = setTimeout(flushPendingSource, 180);
    }
  };
  const showSource = () => {
    if (disabled || open.current) return;
    open.current = true;
    Keyboard.dismiss();
    haptics.selection();
    setChooserVisible(true);
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Scan receipt" disabled={disabled} hitSlop={10}
        onPress={showSource}
        style={({ pressed }) => [styles.action, { opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle }]}>
        <Camera size={18} strokeWidth={2} color={colors.textPrimary} />
      </Pressable>

      <Modal
        visible={chooserVisible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={cancelChooser}
        onDismiss={Platform.OS === 'ios' ? flushPendingSource : undefined}
      >
        <View style={styles.chooserRoot}>
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(180)}
            exiting={reducedMotion ? undefined : FadeOut.duration(140)}
            style={[styles.chooserBackdrop, { backgroundColor: colors.scrim }]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={cancelChooser} accessibilityRole="button" accessibilityLabel="Close receipt source chooser" />
          </Animated.View>
          <Animated.View
            entering={reducedMotion ? undefined : ZoomIn.duration(200)}
            exiting={reducedMotion ? undefined : FadeOut.duration(130)}
            style={[
              styles.chooserCard,
              !canScanReceipts && styles.upgradeCard,
              getElevation(2, isDark),
              { backgroundColor: colors.surface, borderColor: colors.borderStrong },
            ]}
            accessibilityViewIsModal
          >
            {canScanReceipts ? (
              <>
                <View style={styles.chooserHeader}>
                  <Text style={[TYPOGRAPHY.headline, styles.chooserTitle, { color: colors.textPrimary }]} accessibilityRole="header">
                    Scan receipt
                  </Text>
                  <Pressable onPress={cancelChooser} accessibilityRole="button" accessibilityLabel="Close"
                    hitSlop={10} style={({ pressed }) => [
                      styles.chooserClose,
                      { backgroundColor: pressed ? colors.surfacePressed : isDark ? colors.surfaceElevated : '#F4F4F5' },
                    ]}>
                    <X size={14} strokeWidth={2.2} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <View style={styles.chooserGrid}>
                  <SourceTile
                    icon={<Camera size={24} strokeWidth={1.65} color={colors.textPrimary} />}
                    title="Camera"
                    accessibilityLabel="Take a photo with camera"
                    isDark={isDark}
                    colors={colors}
                    onPress={() => choose('camera')}
                  />
                  <SourceTile
                    icon={<Images size={24} strokeWidth={1.65} color={colors.textPrimary} />}
                    title="Library"
                    accessibilityLabel="Choose a photo from library"
                    isDark={isDark}
                    colors={colors}
                    onPress={() => choose('library')}
                  />
                </View>
              </>
            ) : (
              <View style={styles.upgradeWrap}>
                <Pressable
                  onPress={cancelChooser}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.chooserClose,
                    styles.upgradeClose,
                    { backgroundColor: pressed ? colors.surfacePressed : isDark ? colors.surfaceElevated : '#F4F4F5' },
                  ]}
                >
                  <X size={14} strokeWidth={2.2} color={colors.textSecondary} />
                </Pressable>

                <View style={styles.upgradeHero}>
                  <View style={[styles.upgradeIconBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                    <ScanLine size={20} strokeWidth={1.9} color={colors.textPrimary} />
                  </View>
                  <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.7 }]}>
                    POCHETTE PLUS
                  </Text>
                  <Text
                    accessibilityRole="header"
                    style={[TYPOGRAPHY.headline, { color: colors.textPrimary, textAlign: 'center' }]}
                  >
                    Scan receipts
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center', lineHeight: 17 }]}>
                    Auto-fill amount, merchant, and date from any receipt photo.
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    haptics.selection();
                    cancelChooser();
                    openScreen('/settings/membership?plan=plus');
                  }}
                  style={({ pressed }) => [
                    styles.upgradeBtn,
                    { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '600' }]}>
                    View Pochette Plus
                  </Text>
                </Pressable>
              </View>
            )}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

function SourceTile({
  icon,
  title,
  accessibilityLabel,
  isDark,
  colors,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  accessibilityLabel: string;
  isDark: boolean;
  colors: ReturnType<typeof useTheme>['colors'];
  onPress: () => void;
}) {
  const tileBg = isDark ? colors.surfaceElevated : '#F4F4F5';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.sourceTile,
        {
          backgroundColor: pressed ? colors.surfacePressed : tileBg,
          borderColor: colors.border,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      {icon}
      <Text style={[TYPOGRAPHY.callout, styles.tileTitle, { color: colors.textPrimary }]} numberOfLines={1}>{title}</Text>
    </Pressable>
  );
}

export function ReceiptProcessingOverlay() {
  const { colors, reducedMotion } = useTheme();
  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(150)}
      accessibilityViewIsModal
      accessibilityLiveRegion="polite"
      accessibilityLabel="Reading receipt, please wait"
      style={[styles.overlay, { backgroundColor: colors.background }]}
    >
      <ActivityIndicator size="small" color={colors.accent} />
      <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Reading receipt…</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { width: 38, height: 38, borderRadius: 19, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  chooserRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.lg },
  chooserBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  chooserCard: { width: '100%', maxWidth: 268, borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.lg, padding: SPACING.md },
  upgradeCard: { maxWidth: 280, padding: SPACING.md },
  chooserHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, marginBottom: SPACING.sm + 4 },
  chooserTitle: { flex: 1, minWidth: 0, paddingLeft: 2 },
  chooserClose: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  upgradeClose: { position: 'absolute', top: 0, right: 0, zIndex: 2 },
  upgradeWrap: { gap: SPACING.md },
  upgradeHero: { alignItems: 'center', gap: 5, paddingTop: 6, paddingHorizontal: 4 },
  upgradeIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  chooserGrid: { flexDirection: 'row', gap: SPACING.sm },
  sourceTile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  tileTitle: { textAlign: 'center' },
  upgradeBtn: {
    minHeight: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 100, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xl, gap: SPACING.sm },
});
