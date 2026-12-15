import type { Href } from 'expo-router';
import { openScreen } from './openScreen';

export function openTransactionEditor(href: Href = '/transaction/new') {
  openScreen(href);
}
