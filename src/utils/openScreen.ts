import { router, type Href } from 'expo-router';

/** Keep one stack entry per destination, including each distinct route ID. */
export function openScreen(href: Href) {
  router.navigate(href, { dangerouslySingular: true });
}
