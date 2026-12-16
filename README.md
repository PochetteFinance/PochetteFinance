# Pochette

**Pochette** is an offline-first personal finance, expense tracking, multi-currency wallet, vehicle ownership, and analytics mobile application built with **Expo SDK 58**, **React Native 0.88**, **Expo Router**, **TypeScript (strict)**, and **SQLite**.

Pochette stores the ledger locally. It uses Montserrat ExtraBold for main titles and DM Sans for balances, inputs and transaction rows. Email sign-in, cloud sync and external AI are optional.

---

## Gemini setup

1. In Supabase Dashboard → Edge Functions → Secrets, save `GEMINI_API_KEY`. Keep the key out of Expo and source control. The default model is `gemini-3.5-flash-lite`. Backups are `gemini-3.1-flash-lite` and `gemini-3.6-flash` in order. Override with `GEMINI_MODEL` and comma-separated `GEMINI_FALLBACK_MODELS`. Each question gets up to three attempts within 18 seconds. Additional attempts can consume quota and incur charges.
2. For a fresh project or function updates, run `npx supabase functions deploy ai-assistant --use-api --no-verify-jwt` from the linked repository. The handler validates the bearer session directly with Supabase Auth before processing financial data. No database migrations are required for AI.
3. Sign in and open Ask Pochette → Privacy. Enable cloud access only if you want the provider to process your financial information. The app includes ledger details only with ledger consent. The function never queries your database. Without cloud access the app answers locally.

Run `npx deno test supabase/functions/ai-assistant` for isolated tests using synthetic data. Requests are limited to 4 MB and 600 question characters. The limit is 30 questions per user per minute within each running worker. Workers temporarily skip models reporting capacity errors. Set provider quotas for a project-wide limit.

## Sign-in and voice

- Copy `.env.example` to `.env`. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to your project URL and public client key. Enable email authentication in Supabase. Restart Metro after changes and configure the same variables for builds.
- In the hosted Supabase project, allow `pochette://auth/confirmed` and `pochette://reset-password` under **Authentication → URL Configuration → Redirect URLs**. An existing `pochette://**` entry covers both. Allow your hosted web app's exact `/auth/confirmed` URL if you support web signups. Keep `{{ .ConfirmationURL }}` in the confirmation email template and request a new email after changing the redirect configuration.
- Pochette opens on sign-in the first time. You can also sign in through **More → Sign in**, or choose **Continue without signing in** during setup. If email confirmation is enabled, confirm the email first. Review Automatic Sync in **More → Cloud Sync**. Once linked, changes stay queued locally while automatic sync is paused. The first sync sends existing ledger records and links this installation to the signed-in user. Signing out keeps local records.
- Tap **Forgot password?** on sign-in, enter your email, then open the reset link on a device with Pochette installed. The Supabase project must allow `pochette://reset-password` under **Authentication → URL Configuration → Redirect URLs**. The project’s `pochette://**` entry covers this link.
- Tap **Ask Pochette** below the Home balance, then tap the microphone. English dictation uses the system or browser speech service, which may process audio remotely. Check the transcript before sending. No AI proxy key is needed to dictate.
- Use a new development build for native speech recognition. Run `npx eas-cli@latest build --platform ios --profile development` or substitute `android`, then run `npx expo start --dev-client`. Expo Go supports typing only. Web dictation requires a compatible browser on localhost or HTTPS.

## Add Expense widget

Install a development or release build to get the home-screen widget. In the iOS or Android widget picker, search for Pochette and add **Add expense**. Tap the widget to open Quick entry. Complete the sign-in or guest setup on a fresh install before recording expenses.

## Key Capabilities

- **Offline-First SQLite Ledger**: Relational schema (`expo-sqlite` in WAL mode with foreign keys and versioned migrations) on iOS/Android, with an isomorphic `localStorage` adapter on Web and in-memory adapter in Jest.
- **Strict Financial Accounting**:
  - Integer minor-unit storage everywhere (zero floating-point balance drift).
  - Liability sign convention (`credit_card` and `loan` store debt as negative minor units).
  - Atomic balance updates on create, edit, soft-delete, and undo restore.
  - Transfers (including cross-currency transfers and credit card repayments) and balance reconciliation adjustments never double-count as income or expenses.
  - Opening balances never count as income.
  - Historical exchange rates are frozen per transaction — no hardcoded USD/LBP or FX rates are ever silently assumed.
- **Multi-Currency & Multi-Account Wallets**: Supports USD, LBP (0-decimal minor units), EUR, GBP, AED, SAR, and more across cash, bank, debit, credit card, savings, investment, asset, loan, and custom accounts.
- **Fast Entry & Activity Management**: 3–5 second Quick Entry mode with a custom fintech numeric keypad plus Detailed Mode (merchant autocomplete, subcategories, tags, vehicle/fuel telemetry, recurring rules), date-grouped Activity feed, bulk actions, swipe-to-edit/delete, and Undo toast.
- **Analytics, Budgets, Goals, Recurring & Vehicle Finance**:
  - Custom interactive SVG charts (`SpendingDonutChart`, `ScrubLineChart`, `IncomeExpenseBarChart`, `SpendingHeatmap`, `HorizontalBarBreakdown`).
  - Deterministic offline insights tagged clearly as `Fact`, `Projection`, or `Suggestion`.
  - Overall, category, and custom-period budgets with rollover and daily allowance tracking.
  - Savings goals with non-double-counted contribution allocations.
  - Recurring bills/subscriptions with duplicate-protected confirmation.
  - Dedicated vehicle ownership module tracking fuel, odometer, maintenance, insurance, cost/km, and full-tank `L/100km` efficiency.
- **Privacy & Security**:
  - Face ID / Touch ID / Android Biometrics + salted, key-stretched 6-digit PIN fallback stored in hardware-backed `expo-secure-store` (iOS Keychain / Android Keystore).
  - Auto-lock on background timeout, balance privacy masking, notification amount redaction, and password-encrypted JSON backups.
  - Optional Supabase cloud sync (with Postgres Row-Level Security) and optional consent-gated AI proxy (never embeds LLM keys in client bundles).

---

## Architecture Overview

```text
money-expenses-tracker/
├── app.json                         # Expo app config, native permissions, plugins, runtimeVersion
├── eas.json                         # 7 EAS Build profiles + submission config
├── .env.example                     # Optional Supabase, AI proxy, and FX endpoint variables
├── assets/                          # App icons, adaptive icons, splash, fonts
├── docs/
│   ├── DISTRIBUTION.md              # Android APK/AAB & iOS EAS distribution guide
│   └── SECURITY.md                  # Security architecture, threat model & honest limitations
├── supabase/
│   ├── migrations/001_initial_schema.sql  # Optional Postgres + RLS cloud sync schema
│   └── functions/ai-assistant/index.ts    # Optional authenticated AI Edge Function proxy
├── __tests__/                       # Jest unit, ledger, analytics, backup, AI & 10k-tx perf tests
└── src/
    ├── app/                         # Expo Router file-based screens & navigators
    │   ├── _layout.tsx              # Root Stack, theme, hydration, AppLockGate, onboarding redirect
    │   ├── onboarding.tsx           # 3-step zero-auth onboarding + isolated Demo Mode
    │   ├── assistant.tsx            # Offline-capable + optional Cloud AI assistant modal
    │   ├── (tabs)/                  # Home, Activity, Insights, More + FloatingDock
    │   ├── transaction/             # Quick/Detailed entry modal & transaction detail/edit
    │   ├── accounts/                # Wallets overview & account detail/reconciliation
    │   ├── budgets/                 # Budget management
    │   ├── goals/                   # Savings goals
    │   ├── recurring/               # Recurring income, bills & subscriptions
    │   ├── vehicles/                # Vehicle garage & ownership analytics
    │   └── settings/                # Appearance, categories, FX, security, notifications, sync, backup, privacy, help
    ├── components/
    │   ├── AppLockGate.tsx          # Biometric + 6-digit PIN gate
    │   ├── BrandLogo.tsx            # Pochette vector mark
    │   ├── charts/                  # Interactive SVG charts (react-native-svg + Reanimated)
    │   └── ui/                      # Primitives, FloatingDock, WalletCard, NumericKeypad, BottomSheet
    ├── db/                          # SQLite schema, platform database adapter, ledger rules, backup/CSV, demoSeed
    ├── services/
    │   ├── analytics/               # Period summaries, breakdowns, net worth, heatmap, vehicle metrics
    │   ├── insights/                # Deterministic offline financial insight generator
    │   ├── ai/                      # Offline query engine + consent-gated proxy client
    │   ├── fx/                      # Optional online FX rate fetcher
    │   ├── notifications/           # Contextual local notification scheduler
    │   ├── security/                # Biometrics + salted SHA-256 PIN via SecureStore
    │   └── sync/                    # Optional Supabase client & outbox sync engine
    ├── store/                       # Zustand global store (useFinanceStore)
    ├── theme/                       # Pure black OLED dark + porcelain light design tokens
    ├── types/                       # Strict domain, analytics, and store TypeScript types
    └── utils/                       # Integer money math, currencies, date helpers, icons, haptics
```

---

## Quick Start

### Prerequisites

- **Node.js** 20+ and **npm** 10+
- Optional for local Android APK compilation: **JDK 17** (Eclipse Temurin) and **Android SDK** (see [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md))
- Optional for cloud builds / iOS distribution: **Expo / EAS account** and **Apple Developer account** (for physical iOS devices / TestFlight / App Store)

### 1. Install Dependencies

```bash
npm install
```

### 2. Optional Environment Configuration

Pochette works 100% offline with **no `.env` file**. To enable optional cloud sync, custom FX endpoint, or an external AI proxy, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Required? | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | No | Supabase project URL for optional multi-device sync |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | No | Supabase publishable anon key (protected by Postgres RLS) |
| `EXPO_PUBLIC_AI_PROXY_URL` | No | Authenticated backend proxy URL (e.g. Supabase Edge Function) |
| `EXPO_PUBLIC_FX_API_URL` | No | Public FX rate JSON endpoint (defaults to `https://open.er-api.com/v6/latest`) |

> **Security note:** Never place OpenAI, Gemini, Anthropic, or Supabase service-role secrets in any `EXPO_PUBLIC_*` variable. `.env` is ignored by git.

### 3. Start the App

```bash
# Start Expo Metro dev server (displays QR code for device preview)
npm start

# Launch on a specific target
npm run android
npm run ios
npm run web
```

#### Testing on a Physical Phone via QR Code / Tunnel

- **Same Wi-Fi (LAN):** Run `npx expo start` and scan the terminal QR code with the **Expo Go** app (Android) or **Camera** app (iOS).
- **Different Networks / Firewalled Wi-Fi (Tunnel):** Run:
  ```bash
  npx expo start --tunnel
  ```
  Scan the tunnel QR code to reach your local Metro server over HTTPS from any network.

---

## Expo Go vs. Development Build vs. Standalone Release

| Mode | How to Run | Native Modules | Best For |
| --- | --- | --- | --- |
| **Expo Go** | `npx expo start` / `--tunnel` | Expo Go bundled SDK 58 modules (`expo-sqlite`, `expo-secure-store`, `expo-local-authentication`, `expo-notifications`, `react-native-reanimated`, `react-native-svg`) | Fast UI/UX iteration and instant QR preview on phones |
| **Development Build** | `npx eas-cli@latest build --profile development` or `npx expo run:android` / `npx expo run:ios` | Full custom native binary with your exact `app.json` plugins, Face ID prompt, bundle ID (`com.pochette.finance`), and icon | Testing real Face ID prompts, custom URL scheme (`pochette://`), local notifications, and native Splash/Icons |
| **Standalone Preview / Release** | Local Gradle `:app:assembleRelease` or EAS `android-apk`, `ios-internal`, `production-android`, `production-ios` | Fully self-contained signed binary with bundled Hermes JS bytecode (zero Metro dependency) | Offline sideloading (Android APK), internal QA, TestFlight, Google Play, App Store |

> **Note:** On iOS, Expo Go runs under Expo Go's own bundle ID, so `NSFaceIDUsageDescription` and production notification icons only reflect Pochette's branding inside a **Development Build** or **Standalone Build**.

---

## Scripts & Verification

```bash
npm start          # Start Expo dev server
npm run android    # Start targeting Android
npm run ios        # Start targeting iOS
npm run web        # Start web bundle (Metro)
npm test           # Run full Jest test suite (money, ledger, analytics, insights, backup, AI, 10k-tx perf)
npm run typecheck  # Strict TypeScript verification (tsc --noEmit)
npm run lint       # ESLint check across src/
npx expo-doctor    # Diagnose Expo SDK & config alignment
```

---

## Building & Distributing (Android APK & iOS EAS)

Full step-by-step instructions — including local signed Release Android APK compilation, Play Store `.aab` builds, iOS Ad-Hoc / Simulator / TestFlight / App Store builds, Apple UDID provisioning, and EAS Update channels — are documented in **[docs/DISTRIBUTION.md](docs/DISTRIBUTION.md)**.

### Quick EAS Commands

```bash
# Direct-install Android APK (internal distribution)
npx eas-cli@latest build --platform android --profile android-apk

# Play Store Android App Bundle (.aab)
npx eas-cli@latest build --platform android --profile production-android

# iOS Simulator build (no paid Apple Developer account required)
npx eas-cli@latest build --platform ios --profile ios-simulator

# iOS Internal Ad-Hoc build (requires Apple Developer account + registered UDIDs)
npx eas-cli@latest build --platform ios --profile ios-internal

# iOS App Store / TestFlight production build
npx eas-cli@latest build --platform ios --profile production-ios
```

---

## Security & Privacy

See **[docs/SECURITY.md](docs/SECURITY.md)** for a transparent breakdown of Pochette's actual security implementation (SQLite local persistence, hardware-backed SecureStore + salted key-stretched PIN, biometrics, encrypted JSON backups, Supabase RLS, AI proxy isolation) as well as honest limitations and threat-model notes.

---

## License

See [LICENSE](LICENSE).
