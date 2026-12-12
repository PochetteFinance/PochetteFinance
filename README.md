# Mizan

**Mizan** is an offline-first personal finance, expense tracking, multi-currency wallet, vehicle ownership, and analytics mobile application built with **Expo SDK 58**, **React Native 0.88**, **Expo Router**, **TypeScript (strict)**, and **SQLite**.

Designed with an Apple Wallet / Apple Finance inspired monochromatic aesthetic, Mizan runs 100% locally with zero mandatory login, integer minor-unit financial accounting, deterministic offline insights, and optional encrypted backup, Supabase cloud sync, and privacy-preserving AI assistance.

---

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
    │   ├── BrandLogo.tsx            # Mizan vector mark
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

Mizan works 100% offline with **no `.env` file**. To enable optional cloud sync, custom FX endpoint, or an external AI proxy, copy `.env.example` to `.env`:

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
| **Development Build** | `npx eas-cli@latest build --profile development` (after installing `expo-dev-client`) or `npx expo run:android` / `npx expo run:ios` | Full custom native binary with your exact `app.json` plugins, Face ID prompt, bundle ID (`com.mizan.finance`), and icon | Testing real Face ID prompts, custom URL scheme (`mizan://`), local notifications, and native Splash/Icons |
| **Standalone Preview / Release** | Local Gradle `:app:assembleRelease` or EAS `android-apk`, `ios-internal`, `production-android`, `production-ios` | Fully self-contained signed binary with bundled Hermes JS bytecode (zero Metro dependency) | Offline sideloading (Android APK), internal QA, TestFlight, Google Play, App Store |

> **Note:** On iOS, Expo Go runs under Expo Go's own bundle ID, so `NSFaceIDUsageDescription` and production notification icons only reflect Mizan's branding inside a **Development Build** or **Standalone Build**.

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

See **[docs/SECURITY.md](docs/SECURITY.md)** for a transparent breakdown of Mizan's actual security implementation (SQLite local persistence, hardware-backed SecureStore + salted key-stretched PIN, biometrics, encrypted JSON backups, Supabase RLS, AI proxy isolation) as well as honest limitations and threat-model notes.

---

## License

See [LICENSE](LICENSE).
