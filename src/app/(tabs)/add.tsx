import { Redirect } from 'expo-router';

// Fallback for direct links. Native tab taps open the root stack instead.
export default function AddShortcut() {
  return <Redirect href="/transaction/new" />;
}
