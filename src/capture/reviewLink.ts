let reviewSequence = 0;

export function captureReviewHomePath(): `/(tabs)?captureReview=${number}` {
  return `/(tabs)?captureReview=${++reviewSequence}`;
}

export function isCaptureReviewLink(url: URL) {
  if (url.protocol !== 'pochette:' || url.search || url.hash) return false;
  // Accept review alerts that were posted before the Android app was updated.
  return (url.hostname === 'capture-review' && (url.pathname === '' || url.pathname === '/')) ||
    (url.hostname === 'settings' && url.pathname === '/smart-capture');
}
