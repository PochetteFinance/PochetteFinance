let shareSequence = 0;

export function redirectSystemPath({ path }: { path: string }) {
  try {
    if (new URL(path).hostname === 'expo-sharing') return `/settings/smart-capture?shared=${++shareSequence}`;
  } catch {
    // Router also uses relative paths.
  }
  return path;
}
