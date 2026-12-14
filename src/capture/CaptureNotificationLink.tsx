import { useEffect } from 'react';
import { router, type Href } from 'expo-router';
import { clearLastNotificationResponse, useLastNotificationResponse } from 'expo-notifications';

export function CaptureNotificationLink() {
  const response = useLastNotificationResponse();

  useEffect(() => {
    if (response?.notification.request.content.data?.pochetteCaptureReview !== true) return;
    const frame = requestAnimationFrame(() => {
      router.navigate('/settings/smart-capture' as Href);
      clearLastNotificationResponse();
    });
    return () => cancelAnimationFrame(frame);
  }, [response]);

  return null;
}
