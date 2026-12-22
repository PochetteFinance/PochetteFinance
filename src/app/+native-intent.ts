import { captureReviewHomePath, isCaptureReviewLink } from '@/capture/reviewLink';
import { extractReferralCodeFromUrl, savePendingReferralCode } from '@/membership/referrals';

let shareSequence = 0;

export function redirectSystemPath({ path }: { path: string }) {
  try {
    const url = new URL(path);
    if (url.hostname === 'expo-sharing') return `/settings/smart-capture?shared=${++shareSequence}`;
    if (isCaptureReviewLink(url)) return captureReviewHomePath();
    const referralCode = extractReferralCodeFromUrl(path);
    if (referralCode) {
      void savePendingReferralCode(referralCode);
      return `/settings/referrals?code=${encodeURIComponent(referralCode)}`;
    }
  } catch {
    // Router also uses relative paths.
  }
  return path;
}
