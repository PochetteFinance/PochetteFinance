import type React from 'react';
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() ?? '';
const debugEnabled = process.env.EXPO_PUBLIC_SENTRY_DEBUG === 'true';
const BLOCKED_BREADCRUMB_CATEGORIES = new Set([
  'console',
  'fetch',
  'xhr',
  'http',
  'ui.input',
]);

let initialized = false;

export const isSentryEnabled = Boolean(dsn) && (!__DEV__ || debugEnabled);

function stripQueryParams(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const queryIndex = value.indexOf('?');
  return queryIndex >= 0 ? value.slice(0, queryIndex) : value;
}

/**
 * Privacy-first Sentry initialization for Pochette:
 * - Zero network traffic unless EXPO_PUBLIC_SENTRY_DSN is set in a non-dev build.
 * - Never sends PII, user emails, IP addresses, session replays, request bodies,
 *   or console/HTTP/input breadcrumbs that could contain financial amounts or notes.
 */
export function initSentry(): void {
  if (initialized || !isSentryEnabled) return;
  initialized = true;

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  Sentry.init({
    dsn,
    enabled: true,
    environment: __DEV__ ? 'development' : 'production',
    release: `com.pochette.finance@${appVersion}`,
    sendDefaultPii: false,
    tracesSampleRate: __DEV__ ? 1.0 : 0.1,
    enableNativeFramesTracking: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category && BLOCKED_BREADCRUMB_CATEGORIES.has(breadcrumb.category)) {
        return null;
      }
      if (breadcrumb.data) {
        const sanitized: Record<string, unknown> = {};
        if (typeof breadcrumb.data.to === 'string') {
          sanitized.to = stripQueryParams(breadcrumb.data.to);
        }
        if (typeof breadcrumb.data.from === 'string') {
          sanitized.from = stripQueryParams(breadcrumb.data.from);
        }
        return {
          ...breadcrumb,
          message: undefined,
          data: Object.keys(sanitized).length > 0 ? sanitized : undefined,
        };
      }
      return { ...breadcrumb, message: undefined };
    },
    beforeSend(event) {
      // Strip any fields that could carry user identity or financial payload data.
      delete event.user;
      if (event.request) {
        delete event.request.data;
        delete event.request.headers;
        delete event.request.cookies;
        if (typeof event.request.url === 'string') {
          event.request.url = String(stripQueryParams(event.request.url));
        }
      }
      if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.filter(
          (b) => !b.category || !BLOCKED_BREADCRUMB_CATEGORIES.has(b.category),
        );
      }
      return event;
    },
  });
}

export function captureError(error: unknown, context?: Record<string, string | number | boolean>): void {
  if (!isSentryEnabled) return;
  Sentry.captureException(error, context ? { tags: context } : undefined);
}

export function wrapWithSentry<P extends Record<string, unknown>>(
  Component: React.ComponentType<P>,
): React.ComponentType<P> {
  return isSentryEnabled ? Sentry.wrap(Component) : Component;
}
