import { describe, expect, it } from '@jest/globals';
import { redirectSystemPath } from '@/app/+native-intent';

describe('Smart Capture review links', () => {
  it('opens Home for new and previously posted payment alerts', () => {
    const first = redirectSystemPath({ path: 'pochette://capture-review' });
    const second = redirectSystemPath({ path: 'pochette://settings/smart-capture' });
    expect(first).toMatch(/^\/\(tabs\)\?captureReview=\d+$/);
    expect(second).toMatch(/^\/\(tabs\)\?captureReview=\d+$/);
    expect(first).not.toBe(second);
  });

  it('keeps manual inbox, receipt shares, and sign-in links separate', () => {
    expect(redirectSystemPath({ path: '/settings/smart-capture' })).toBe('/settings/smart-capture');
    expect(redirectSystemPath({ path: 'pochette://expo-sharing' })).toMatch(/^\/settings\/smart-capture\?shared=\d+$/);
    expect(redirectSystemPath({ path: 'pochette://auth/confirmed' })).toBe('pochette://auth/confirmed');
  });
});
