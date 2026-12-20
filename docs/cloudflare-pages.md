# Pochette on Cloudflare Pages

Use the existing Git-connected Pages project for `pochette.dev`. In its build settings, set:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Root directory | Repository root (leave blank) |
| Build command | `npm run build:cloudflare` |
| Build output directory | `dist-cloudflare` |
| Production branch | `master`, or the branch your project already deploys |

Set these **build** variables for Production:

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `24.14.0` |
| `SKIP_DEPENDENCY_INSTALL` | `1` (the build installs both locked npm trees) |
| `EXPO_PUBLIC_SUPABASE_URL` | Existing Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Existing publishable key or legacy `anon` key |

The build uses `/app/` for landing page buttons and the embedded demo. Remove any obsolete Render URL in `VITE_APP_WEB_URL` from the Pages settings. If the existing deployment uses optional public settings such as `EXPO_PUBLIC_AI_PROXY_URL`, `EXPO_PUBLIC_FX_API_URL`, `EXPO_PUBLIC_SENTRY_DSN`, or the `VITE_PLAY_STORE_URL` and `VITE_APP_STORE_URL` overrides, carry over those values as applicable. Keep backend credentials, Supabase service-role keys, and model API keys out of the web build environment.

The landing, files under `/app/assets/` and `/app/_expo/`, and the app entry at `/app/` are static. The Pages Function serves the Expo HTML shell for nested app routes. Its calls count against the Cloudflare Workers Free request allowance for Pages Functions. Use the Git integration or Wrangler to include the Function when deploying.

Pages omits `node_modules` directories during upload. The Cloudflare export puts Expo's dependency fonts and images under `/app/assets/dependencies/`. The build checks that every referenced Expo font exists and has a binary font header. Older bundles can still request the previous asset URLs through a Pages rewrite. Missing assets return HTTP 404.

## Supabase dashboard

In **Authentication → URL Configuration**:

- Set **Site URL** to `https://pochette.dev/app/`.
- Add `https://pochette.dev/app/auth/confirmed` and `https://pochette.dev/app/reset-password` to **Redirect URLs**.
- Keep `pochette://auth/confirmed`, `pochette://reset-password`, and the old Render callback allowlist entries while those builds are in use. Keep any existing development entries you still use.
- Keep `{{ .ConfirmationURL }}` in confirmation and reset templates that use Supabase's generated links. If you use custom token-hash links, preserve their token and type fields and point the web redirects at the new app routes. Request fresh test emails after updating the configuration.
- The app currently uses email/password authentication and has no OAuth sign-in route. If a provider is configured in Supabase, its provider-side callback remains the Supabase project's Auth callback (`https://<project-ref>.supabase.co/auth/v1/callback` for the default domain).

The same Supabase project keeps existing cloud accounts and synced data. Browser sessions and local-only data are scoped to the original origin. Users need to sign in again on `pochette.dev`, and users with local-only data can export it from the Render app and import it on the new domain. The existing Render build and configuration stay available.

## Local production preview

From the repository root:

```sh
npm run build:cloudflare
npx wrangler pages dev dist-cloudflare
```

Open the preview URL, then check `/app/`, `/app/settings/privacy`, `/app/settings/terms`, `/app/auth/confirmed`, and `/app/reset-password`. The existing Privacy and Terms dialogs are also available from the landing page footer. Add a preview origin's two exact callback URLs to Supabase only if you plan to test email link delivery from that preview.
