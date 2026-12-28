import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import {
  CheckCircle2,
  ImagePlus,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import {
  AccentSwitch,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  InputField,
  ScreenContainer,
  SegmentedControl,
} from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  deleteMyAppReview,
  fetchMyAppReviews,
  pickReviewScreenshot,
  submitAppReview,
  type AppReviewRecord,
  type ReviewScreenshotDraft,
  type ReviewTopic,
} from '@/services/reviews/appReviews';
import { MOTION, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { formatShortDate } from '@/utils/date';
import { haptics } from '@/utils/haptics';

const TOPIC_OPTIONS: readonly { value: ReviewTopic; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'design', label: 'Design' },
  { value: 'feature', label: 'Idea' },
  { value: 'bug', label: 'Bug' },
];

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Could be better',
  3: 'Pretty good',
  4: 'Really like it',
  5: 'Love Pochette',
};

const TOPIC_DISPLAY: Record<ReviewTopic, string> = {
  general: 'General',
  design: 'Design',
  feature: 'Feature idea',
  bug: 'Bug report',
};

function AnimatedStarButton({
  value,
  filled,
  activeColor,
  mutedColor,
  reducedMotion,
  onSelect,
}: {
  value: number;
  filled: boolean;
  activeColor: string;
  mutedColor: string;
  reducedMotion: boolean;
  onSelect: (rating: number) => void;
}) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    haptics.selection();
    if (!reducedMotion) {
      scale.set(
        withSequence(
          withSpring(1.22, { damping: 12, stiffness: 420 }),
          withSpring(1, MOTION.springSnappy),
        ),
      );
    }
    onSelect(value);
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={6}
      accessibilityRole="radio"
      accessibilityLabel={`${value} ${value === 1 ? 'star' : 'stars'}`}
      accessibilityState={{ checked: filled }}
      style={styles.starHit}
    >
      <Animated.View style={animStyle}>
        <Star
          size={34}
          color={filled ? activeColor : mutedColor}
          fill={filled ? activeColor : 'transparent'}
          strokeWidth={1.8}
        />
      </Animated.View>
    </Pressable>
  );
}

export default function AppReviewScreen() {
  const { colors, reducedMotion } = useTheme();
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const signedIn = Boolean(syncStatus.isConfigured && syncStatus.userEmail);

  const [rating, setRating] = useState(5);
  const [topic, setTopic] = useState<ReviewTopic>('general');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [allowPublic, setAllowPublic] = useState(false);
  const [screenshot, setScreenshot] = useState<ReviewScreenshotDraft | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  const [myReviews, setMyReviews] = useState<AppReviewRecord[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<AppReviewRecord | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void fetchMyAppReviews().then((list) => {
      if (active) setMyReviews(list);
    });
    return () => {
      active = false;
    };
  }, [signedIn]);

  const visibleReviews = signedIn ? myReviews : [];

  const handleAttachScreenshot = async () => {
    haptics.selection();
    setErrorMsg(null);
    const res = await pickReviewScreenshot();
    if (res.status === 'picked') {
      setScreenshot(res.draft);
    } else if (res.status === 'permission') {
      setErrorMsg('Allow photo library access in Settings to attach a screenshot.');
    } else if (res.status === 'error') {
      setErrorMsg(res.message);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMsg(null);
    setSubmittedSuccess(false);

    if (!comment.trim()) {
      haptics.error();
      setErrorMsg('Write a few words before submitting your review.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitAppReview({
        rating,
        topic,
        title,
        comment,
        displayName,
        allowPublicTestimonial: allowPublic,
        screenshot: signedIn ? screenshot : null,
      });
      if (!res.ok) {
        haptics.error();
        setErrorMsg(res.error ?? 'Could not submit your review. Please try again.');
        return;
      }

      haptics.success();
      setSubmittedSuccess(true);
      setTitle('');
      setComment('');
      setScreenshot(null);
      setAllowPublic(false);
      if (signedIn && res.review) {
        setMyReviews((prev) => [res.review!, ...prev]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    const ok = await deleteMyAppReview(targetId);
    if (ok) {
      haptics.selection();
      setMyReviews((prev) => prev.filter((r) => r.id !== targetId));
    }
  };

  return (
    <ScreenContainer scroll cloudRefresh={false} maxWidth={720}>
      <ResponsiveHeader title="Rate & Review" backFallback="/(tabs)/more" hideBackOnDesktop maxWidth={720} />

      <View style={styles.body}>
        {/* Star Rating Hero */}
        <Card style={styles.ratingCard}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, textAlign: 'center' }]}>
            How is Pochette working for you?
          </Text>
          <View style={styles.starsRow} accessibilityRole="radiogroup" accessibilityLabel="Star rating">
            {[1, 2, 3, 4, 5].map((starVal) => (
              <AnimatedStarButton
                key={starVal}
                value={starVal}
                filled={starVal <= rating}
                activeColor={colors.accent}
                mutedColor={colors.borderStrong}
                reducedMotion={reducedMotion}
                onSelect={(val) => {
                  setRating(val);
                  setSubmittedSuccess(false);
                }}
              />
            ))}
          </View>
          <Text
            style={[
              TYPOGRAPHY.subheadline,
              { color: colors.accent, fontWeight: '600', textAlign: 'center' },
            ]}
          >
            {RATING_LABELS[rating]}
          </Text>
        </Card>

        {/* Topic Switcher */}
        <SegmentedControl
          options={TOPIC_OPTIONS}
          value={topic}
          onChange={setTopic}
          size="sm"
        />

        {/* Review Form */}
        <Card style={styles.formCard}>
          <InputField
            label="Headline (optional)"
            placeholder="Summarize your thoughts"
            value={title}
            onChangeText={(t) => {
              setTitle(t);
              setSubmittedSuccess(false);
            }}
            maxLength={120}
          />

          <InputField
            label="Your review"
            placeholder={
              topic === 'bug'
                ? 'What happened and which screen were you on?'
                : topic === 'feature'
                  ? 'What would make Pochette even more useful?'
                  : 'Tell us what you like or what we should improve...'
            }
            value={comment}
            onChangeText={(t) => {
              setComment(t);
              setErrorMsg(null);
              setSubmittedSuccess(false);
            }}
            multiline
            maxLength={2000}
            style={styles.commentInput}
          />

          <InputField
            label="Your name (optional)"
            placeholder="Name or nickname"
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={80}
          />

          {/* Optional Screenshot Attachment (signed-in users) */}
          {signedIn ? (
            <View style={styles.attachWrap}>
              {screenshot ? (
                <View
                  style={[
                    styles.previewRow,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Image source={{ uri: screenshot.uri }} style={styles.previewThumb} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      Screenshot attached
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Sent privately with your review
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setScreenshot(null);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Remove screenshot"
                    style={[styles.removeImgBtn, { backgroundColor: colors.surface }]}
                  >
                    <X size={15} color={colors.textSecondary} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => void handleAttachScreenshot()}
                  accessibilityRole="button"
                  accessibilityLabel="Attach a screenshot"
                  style={({ pressed }) => [
                    styles.attachRow,
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <ImagePlus size={17} color={colors.textSecondary} strokeWidth={1.9} />
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary, flex: 1 }]}>
                    Attach a screenshot (optional)
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}

          <Divider />

          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}>
                Allow as public testimonial
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Optional permission to feature your quote on Pochette
              </Text>
            </View>
            <AccentSwitch
              value={allowPublic}
              onValueChange={setAllowPublic}
              accessibilityLabel="Allow featuring review as public testimonial"
            />
          </View>
        </Card>

        {errorMsg ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
            {errorMsg}
          </Text>
        ) : null}

        {submittedSuccess ? (
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(200)}
            style={[
              styles.successBanner,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <CheckCircle2 size={18} color={colors.accent} strokeWidth={2.2} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '600', flex: 1 }]}>
              Thanks for your review! Your feedback was sent to the Pochette team.
            </Text>
          </Animated.View>
        ) : null}

        <Button
          title="Submit Review"
          variant="primary"
          loading={submitting}
          disabled={!comment.trim()}
          onPress={() => void handleSubmit()}
          fullWidth
        />

        {/* Signed-in user's past reviews */}
        {visibleReviews.length > 0 ? (
          <View style={styles.historySection}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginLeft: 4 }]}>
              YOUR PREVIOUS REVIEWS
            </Text>
            <Card padding="none">
              {visibleReviews.map((item, idx) => (
                <React.Fragment key={item.id}>
                  <Animated.View
                    entering={reducedMotion ? undefined : FadeInDown.duration(200)}
                    style={styles.historyRow}
                  >
                    <View style={styles.historyTop}>
                      <View style={styles.historyStars}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={13}
                            color={s <= item.rating ? colors.accent : colors.borderStrong}
                            fill={s <= item.rating ? colors.accent : 'transparent'}
                            strokeWidth={1.8}
                          />
                        ))}
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginLeft: 4 }]}>
                          {TOPIC_DISPLAY[item.topic]} · {formatShortDate(item.createdAt)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setDeleteTarget(item);
                        }}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Delete review"
                      >
                        <Trash2 size={15} color={colors.textTertiary} />
                      </Pressable>
                    </View>
                    {item.title ? (
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        {item.title}
                      </Text>
                    ) : null}
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, lineHeight: 20 }]}>
                      {item.comment}
                    </Text>
                  </Animated.View>
                  {idx < visibleReviews.length - 1 ? <Divider inset={14} /> : null}
                </React.Fragment>
              ))}
            </Card>
          </View>
        ) : null}
      </View>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Delete review?"
        message="This removes your review from our server."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xl,
  },
  ratingCard: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  starHit: {
    padding: 4,
  },
  formCard: {
    gap: SPACING.md,
  },
  commentInput: {
    minHeight: 96,
    textAlignVertical: 'top',
    paddingTop: 10,
  },
  attachWrap: {
    marginTop: 2,
  },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  previewThumb: {
    width: 48,
    height: 48,
    borderRadius: RADII.sm,
  },
  removeImgBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  historySection: {
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  historyRow: {
    padding: 14,
    gap: 6,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyStars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
