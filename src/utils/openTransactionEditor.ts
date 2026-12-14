import { router, type Href } from 'expo-router';

export function openTransactionEditor(href: Href = '/transaction/new') {
  router.navigate(href, { dangerouslySingular: true });
}
