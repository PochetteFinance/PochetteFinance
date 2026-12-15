import { useEffect } from 'react';
import { router } from 'expo-router';
import { clearLastNotificationResponse, useLastNotificationResponse } from 'expo-notifications';
import { captureReviewHomePath } from './reviewLink';

export function CaptureNotificationLink() {
  const response = useLastNotificationResponse();

  useEffect(() => {
    if (response?.notification.request.content.data?.pochetteCaptureReview !== true) return;
    const frame = requestAnimationFrame(() => {
      router.dismissTo(captureReviewHomePath());
      clearLastNotificationResponse();
    });
    return () => cancelAnimationFrame(frame);
  }, [response]);

  return null;
}
