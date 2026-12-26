# Pochette — Google Play Launch Guide (Synoric Labs)

This guide covers local production Android App Bundle (`.aab`) signing, Google Play Console setup, compliance declarations, testing tracks, and RevenueCat monetization activation for **Pochette** (`com.pochette.finance`) under **Synoric Labs**.

---

## 1. Production Android Identifiers & Baseline

| Setting | Value | Source |
| --- | --- | --- |
| Developer / Publisher | **Synoric Labs** | Google Play Console |
| App Name | `Pochette` | `app.json` |
| Android Package Name | `com.pochette.finance` | `app.json`, `android/app/build.gradle` |
| Version Name / Code | `1.0.0` / `versionCode 1` | `app.json`, `android/app/build.gradle` |
| SDK Levels | `minSdk 24`, `targetSdk 36`, `compileSdk 37` | `android/build.gradle` (Expo SDK 58) |
| Release Optimizations | Hermes + New Arch + R8 minification + resource shrinking + PNG crunch | `android/gradle.properties` |
| Blocked Dev/Legacy Permissions | `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW` | `app.json`, `AndroidManifest.xml` |

> **Version rule:** Increment `android.versionCode` in `app.json` (and `versionCode` in `android/app/build.gradle` if building without `expo prebuild`) for every new upload to Google Play Console.

---

## 2. One-Time Local Upload Keystore Setup (Outside Git)

Google Play uses **Play App Signing**: Google manages the final app signing key, and you sign every local `.aab` with your **upload keystore**. Never commit `*.keystore`, `*.jks`, or `keystore.properties` (all are ignored in `.gitignore`).

### Step 2.1 — Generate the Upload Keystore (Windows PowerShell)

```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.pochette-keystore" | Out-Null

keytool -genkeypair -v `
  -storetype PKCS12 `
  -keystore "$env:USERPROFILE\.pochette-keystore\pochette-upload.keystore" `
  -alias pochette-upload `
  -keyalg RSA `
  -keysize 4096 `
  -validity 10000 `
  -dname "CN=Synoric Labs, OU=Mobile Engineering, O=Synoric Labs, L=Beirut, S=Beirut, C=LB"
```

### Step 2.2 — Create External `keystore.properties`

Create `%USERPROFILE%\.pochette-keystore\keystore.properties` (outside the repository):

```properties
storeFile=C:/Users/<YOUR_USERNAME>/.pochette-keystore/pochette-upload.keystore
storePassword=<YOUR_STRONG_STORE_PASSWORD>
keyAlias=pochette-upload
keyPassword=<YOUR_STRONG_KEY_PASSWORD>
```

Back up `pochette-upload.keystore` and its passwords in a secure password manager / encrypted offline backup immediately.

---

## 3. Building & Verifying a Signed Production `.aab` Locally

No EAS cloud builds or paid build services are required.

```powershell
# 1. Verify code quality
npm run typecheck
npm run lint

# 2. Build the signed production Android App Bundle (.aab)
$env:SENTRY_DISABLE_AUTO_UPLOAD = 'true'   # omit if SENTRY_AUTH_TOKEN is configured for sourcemap upload
Push-Location android
.\gradlew.bat bundleRelease
Pop-Location
```

Output bundle:

```text
android\app\build\outputs\bundle\release\app-release.aab
```

### Verify the Bundle Signature

```powershell
jarsigner -verify -verbose -certs android\app\build\outputs\bundle\release\app-release.aab | Select-String -Pattern "jar verified|CN="
```

Confirm:
- `jar verified.` is printed.
- The certificate displays `CN=Synoric Labs` (NOT `CN=Android Debug`).
- Note: `withAndroidReleaseSigning` automatically blocks `:app:bundleRelease` if release signing credentials are missing, preventing accidental debug-signed uploads.

---

## 4. Google Play Console Setup (Once Identity Verification Completes)

### 4.1 Create the App & Enroll in Play App Signing
1. In **Google Play Console** (**Synoric Labs**), click **Create app**.
   - App name: **Pochette**
   - Default language: **English (United States)**
   - App or game: **App**
   - Free or paid: **Free** (subscriptions & one-time purchases are added via Play Billing)
2. Under **App integrity -> Play App Signing**, accept **Let Google manage and protect your app signing key** (default). Your first uploaded `.aab` signed with `pochette-upload.keystore` registers that key as your upload key.

### 4.2 Required Store & Policy Declarations

#### A. Privacy Policy URL (Required before Internal/Closed testing)
- Host a public HTTPS Privacy Policy page (e.g. `https://pochette.dev/privacy` or your deployed web app's `/settings/privacy` route) that matches `src/constants/legal.ts` and names **Synoric Labs** + `privacy@pochette.dev`.
- Enter the URL under **Policy -> App content -> Privacy policy**.

#### B. Account Deletion URL (Required because Pochette offers optional account creation)
- Pochette already implements in-app permanent account & cloud data deletion (`supabase/functions/delete-account` + App Settings).
- Google Play ALSO requires a **public web URL** explaining how a user can request account & data deletion without installing the app (e.g. `https://pochette.dev/delete-account`, linking to in-app deletion steps and `privacy@pochette.dev`).
- Enter this URL under **Policy -> App content -> Data safety -> Account deletion**.

#### C. Data Safety Form (Exact Answers Matching Codebase)
- **Does your app collect or share any of the required user data types?** -> **Yes** (only when user opts into optional Cloud Sync, Cloud AI, or crash reporting).
- **Is all of the user data collected by your app encrypted in transit?** -> **Yes** (HTTPS/TLS for Supabase, Sentry, FX API, AI proxy).
- **Do you provide a way for users to request that their data is deleted?** -> **Yes** (in-app permanent deletion + web/email instructions).
- **Data types collected (optional / user-initiated):**
  - *Personal info -> Email address*: Optional (only if user creates a Cloud Sync account). Purpose: App functionality, Account management. Not shared with third parties for ads.
  - *Financial info -> User payment info / Purchase history*: Processed by Google Play & RevenueCat once billing is enabled. Purpose: App functionality (entitlement verification).
  - *Financial info -> Other financial info*: Optional (user-entered budgets/transactions synced only when Cloud Sync is enabled; aggregated summary sent to AI proxy only if Cloud AI is explicitly enabled).
  - *App info and performance -> Crash logs & Diagnostics*: Optional (Sentry with `sendDefaultPii: false`, no user ID/email/financial payloads).
- **Ads & Tracking:** **No** (zero ad SDKs, zero cross-app tracking, zero data sold).

#### D. Financial Features Declaration
- Under **Policy -> App content -> Financial features**:
  - Select **My app doesn't provide any financial features** OR select only **Personal finance / budgeting** if prompted — Pochette does **not** offer banking, lending, credit, payment processing, money transfer, or cryptocurrency custody/trading.
  - Note: Pochette's Investments module is a **read-only portfolio tracker** (manual entries + optional read-only Binance balance viewer); it never executes trades or holds user funds.

#### E. Sensitive Permissions Notice
- `POST_NOTIFICATIONS`: Local bill/budget/goal reminders (user opt-in).
- `RECORD_AUDIO`: On-device Pochette Voice dictation (user opt-in).
- `USE_BIOMETRIC`: Optional App Lock (user opt-in).
- `BIND_NOTIFICATION_LISTENER_SERVICE` (Smart Capture, user opt-in via Android Notification Access settings): If Play Console asks for a permissions video or rationale, explain that Smart Capture is strictly opt-in, processes payment notifications only from apps the user explicitly approves, and stores drafts 100% locally on-device.

#### F. App Access, Ads & Content Rating
- **App access:** All core features work without sign-in; provide a reviewer demo note explaining users can tap **"Continue without signing in"** (or provide a test Cloud Sync email/password if reviewers want to test Cloud Sync).
- **Ads:** **No, my app does not contain ads.**
- **Content rating:** Complete the IARC questionnaire (expected: **Everyone / PEGI 3**).
- **Target audience:** **18 and over** (personal finance utility; avoids Families Policy requirements).

---

## 5. Testing Tracks (Internal -> Closed -> Production)

### Step 5.1 — Internal Testing (Immediate after verification)
1. Go to **Testing -> Internal testing -> Create new release**.
2. Upload `android/app/build/outputs/bundle/release/app-release.aab`.
3. Add release notes, save, and roll out to **Internal testing** (typically available to testers within minutes, no full review wait).
4. Add your own email + QA testers under the **Testers** tab and share the opt-in link.

### Step 5.2 — Closed Testing (Required for Personal/New Organization Accounts if applicable)
1. Go to **Testing -> Closed testing -> Create track** (e.g. `Closed Beta`).
2. Promote the verified Internal testing release to Closed testing.
3. Add testers (if Google Play requires the 12-tester / 14-day closed testing threshold for your account type, recruit at least 12 opted-in testers and keep them active for 14 consecutive days before applying for Production access).

---

## 6. Monetization & RevenueCat Activation (When Ready)

All pricing, tiers, launch offers, and business logic are already implemented in `src/membership/catalog.ts`, `src/membership/access.ts`, `src/membership/billingAdapter.ts`, and `supabase/functions/billing-webhook/handler.ts`. **Do not alter reference prices.**

### 6.1 Create Products in Google Play Console (Monetize -> Products)

| Internal Pochette ID (`catalog.ts`) | Type | Base Plan / Reference USD | Intro / Launch Offer |
| --- | --- | --- | --- |
| `pochette_plus_monthly` | Subscription | `$2.99 / month` | Intro offer: `$2.49` first month (new subscribers only) |
| `pochette_plus_yearly` | Subscription | `$19.99 / year` | — |
| `pochette_pro_monthly` | Subscription | `$4.99 / month` | — |
| `pochette_pro_yearly` | Subscription | `$39.99 / year` | Launch offer: `$29.99` first year (first 1,000) |
| `pochette_plus_lifetime` | One-time product (non-consumable) | `$39.99` standard / `$29.99` launch | Permanent Plus only (first 1,000) |
| `pochette_pro_addon_monthly` | Subscription | `$1.69 / month` | Eligible for verified Plus Lifetime owners only |
| `pochette_pro_addon_yearly` | Subscription | `$18.48 / year` | Eligible for verified Plus Lifetime owners only |

### 6.2 Connect RevenueCat
1. In **Google Play Console -> Users and permissions** + **Google Cloud Console**, create a service account with Play Developer API access for RevenueCat.
2. In **RevenueCat**, create the **Pochette** Android app (`com.pochette.finance`), import the products above, and create entitlements:
   - `plus`
   - `plus_lifetime`
   - `pro`
3. Configure RevenueCat Webhook pointing to your Supabase Edge Function:
   - URL: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/billing-webhook`
   - Authorization header: `Bearer <BILLING_WEBHOOK_SECRET>`
4. Set Supabase Edge Function secrets:
   - `BILLING_WEBHOOK_SECRET`
   - `BILLING_PRODUCT_MAP_JSON` (mapping Play/RevenueCat SKU IDs -> internal IDs above)
5. Implement `RevenueCatBillingAdapter` (calling `Purchases.configure({ apiKey })` with `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`) and register it via `setBillingAdapter(...)`.
6. When ready to enforce paywalls in production builds, set `EXPO_PUBLIC_ENFORCE_PAYWALL=true` (and `EXPO_PUBLIC_ENFORCE_SYNC_PAYWALL=true`).
7. Test every subscription, intro offer, restore, cancellation, and refund using **Google Play License Testing** before enabling production enforcement.
