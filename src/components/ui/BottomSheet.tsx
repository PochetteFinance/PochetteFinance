import React, { useEffect } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  scrollable?: boolean;
  maxHeightPct?: number;
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  scrollable = true,
  maxHeightPct = 0.88,
  footer,
  contentStyle,
}: BottomSheetProps) {
  const { colors, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(320);
  const scrimOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      if (reducedMotion) {
        translateY.value = 0;
        scrimOpacity.value = 1;
      } else {
        scrimOpacity.value = withTiming(1, { duration: 180 });
        translateY.value = withSpring(0, MOTION.springGentle);
      }
    } else {
      translateY.value = 320;
      scrimOpacity.value = 0;
    }
  }, [visible, reducedMotion, translateY, scrimOpacity]);

  const sheetAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const scrimAnim = useAnimatedStyle(() => ({
    opacity: scrimOpacity.value,
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrimAnim]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.kav}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderStrong,
                maxHeight: `${Math.round(maxHeightPct * 100)}%`,
                paddingBottom: Math.max(insets.bottom, SPACING.md),
              },
              sheetAnim,
            ]}
          >
            {/* Drag handle */}
            <View style={styles.handleRow}>
              <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
            </View>

            {/* Header */}
            {title || subtitle ? (
              <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
                <View style={styles.headerText}>
                  {title ? (
                    <Text
                      style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {title}
                    </Text>
                  ) : null}
                  {subtitle ? (
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}
                      numberOfLines={2}
                    >
                      {subtitle}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    onClose();
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                >
                  <X size={18} color={colors.textSecondary} strokeWidth={2} />
                </Pressable>
              </View>
            ) : null}

            {/* Body */}
            {scrollable ? (
              <ScrollView
                style={styles.bodyScroll}
                contentContainerStyle={[styles.bodyContent, contentStyle]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[styles.bodyContent, contentStyle]}>{children}</View>
            )}

            {/* Footer */}
            {footer ? (
              <View style={[styles.footer, { borderTopColor: colors.hairline }]}>{footer}</View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  kav: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 4,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: SPACING.sm,
  },
  headerText: {
    flex: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    flexGrow: 0,
  },
  bodyContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
