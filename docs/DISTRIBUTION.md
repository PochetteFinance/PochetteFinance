# Pochette Build & Distribution Guide

This guide covers every supported path for building, signing, testing, and distributing **Pochette** (`com.mizan.finance`) across **Android** (standalone APK & Google Play AAB) and **iOS** (Simulator, Ad-Hoc Internal, TestFlight, and App Store), plus **EAS Update** over-the-air channels.

---

## 1. Application Identifiers & Versioning

Configured in [`app.json`](../app.json) and [`eas.json`](../eas.json):

| Field | Value |
| --- | --- |
| App Name | `Pochette` |
| Expo Slug | `mizan-finance` (existing EAS project identifier) |
| URL Scheme | `pochette://` |
| Android Package | `com.mizan.finance` (kept stable for installed app updates) |
| iOS Bundle Identifier | `com.mizan.finance` (kept stable for installed app updates) |
| Semantic Version | `1.0.0` (`appVersionSource: "local"`) |
| Android `versionCode` | `1` (increment for every Play Store upload) |
| iOS `buildNumber` | `"1"` (increment for every App Store Connect upload) |
| EAS `runtimeVersion` | `{ "policy": "appVersion" }` |
| Expo SDK / React Native | Expo SDK `58` / React Native `0.88` (New Architecture + Hermes enabled) |

> **CNG (Continuous Native Generation):** The `android/` and `ios/` folders are generated on demand by `npx expo prebuild` and are git-ignored. Always configure native permissions, icons, splash screens, and plugins in `app.json` rather than editing generated native folders permanently.

---

## 2. EAS Build Profiles (`eas.json`)

Pochette defines 8 explicit profiles in [`eas.json`](../eas.json):

| Profile | Platform(s) | Output | Distribution | Channel | Purpose |
| --- | --- | --- | --- | --- | --- |
| `development` | Android, iOS | Debug APK / Device IPA (`developmentClient: true`) | `internal` | `development` | Custom Expo Development Client (requires `expo-dev-client` installed) |
| `preview` | Android, iOS | Release APK / Internal IPA | `internal` | `preview` | General internal QA builds |
| `android-apk` | Android | Signed Release APK (`:app:assembleRelease`) | `internal` | `preview` | Direct sideloadable Android APK for phones & testers |
| `android-apk-sidecar` | Android | Signed Release APK (`:app:assembleRelease`) | `internal` | `preview` | Installs alongside development app as `com.mizan.finance.preview` |
| `ios-internal` | iOS | Ad-Hoc signed IPA (`simulator: false`) | `internal` | `preview` | Install on registered physical iPhones/iPads without TestFlight |
| `ios-simulator` | iOS | Simulator `.tar.gz` / `.app` (`simulator: true`) | `internal` | `development` | macOS Xcode Simulator testing (no paid Apple Developer account needed) |
| `production-android` | Android | Signed Play Store `.aab` (`app-bundle`) | Store (default) | `production` | Google Play Console internal/closed/production tracks |
| `production-ios` | iOS | App Store signed `.ipa` | Store (default) | `production` | TestFlight & Apple App Store submission |

> **Note on `development` profile:** If you plan to build the `development` profile, install `expo-dev-client` first via `npx expo install expo-dev-client`.

---

## 3. Building a Signed Standalone Release Android APK Locally (Windows / macOS / Linux)

You can compile a real, fully signed, offline-capable Release Android APK locally without needing an Expo cloud login.

### 3.1 Local Android Toolchain Prerequisites

Expo SDK 58 / React Native 0.88 (`agp 9.2.1`, `Gradle 9.4.1`) requires:

1. **JDK 17** (Eclipse Temurin 17 recommended).
   - Verify: `java -version` shows `17.x` and `JAVA_HOME` points to the JDK root.
2. **Android SDK** (`ANDROID_HOME` and `ANDROID_SDK_ROOT` pointing to `%LOCALAPPDATA%\Android\Sdk` on Windows or `~/Library/Android/sdk` on macOS):
   - `platform-tools`
   - `platforms;android-35`, `platforms;android-36`, `platforms;android-37.0` (`compileSdkVersion = 37`, `targetSdkVersion = 36`, `minSdkVersion = 24`)
   - `build-tools;35.0.0`, `build-tools;36.0.0`, `build-tools;37.0.0`
   - `ndk;27.1.12297006`
   - `cmake;3.22.1`
3. **Android Release Signing Keystore** stored **outside** the git repository (never commit `*.keystore`, `*.jks`, or `keystore.properties` — all are excluded in `.gitignore`).

### 3.2 Generate a Release Signing Keystore (One-Time)

```powershell
# PowerShell (Windows) — stores keystore outside the repository
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.pochette-keystore" | Out-Null

keytool -genkeypair -v `
  -storetype PKCS12 `
  -keystore "$env:USERPROFILE\.pochette-keystore\pochette-release.keystore" `
  -alias pochette-release `
  -keyalg RSA `
  -keysize 4096 `
  -validity 10000 `
  -dname "CN=Pochette, OU=Mobile Engineering, O=Pochette, L=Beirut, S=Beirut, C=LB"
```

Store your keystore credentials safely in a password manager (and optionally in `$env:USERPROFILE\.pochette-keystore\keystore.properties` outside git):

```properties
storeFile=C:/Users/<USER>/.pochette-keystore/pochette-release.keystore
storePassword=<STRONG_PASSWORD>
keyAlias=pochette-release
keyPassword=<STRONG_PASSWORD>
```

> **CRITICAL:** Back up your release keystore securely. Losing the signing key means you cannot ship in-place upgrades over previously installed APKs (and on Google Play you must enroll in Play App Signing for upload-key recovery).

### 3.3 Generate Native Android Project & Compile Release APK

1. Run Expo Continuous Native Generation (CNG):
   ```bash
   npx expo prebuild --platform android --clean
   ```
2. Configure `signingConfigs.release` in `android/app/build.gradle` (loading from your external `keystore.properties` or Gradle properties `-PPOCHETTE_UPLOAD_STORE_FILE=...`, etc.) so `buildTypes.release` uses `signingConfigs.release` instead of the debug keystore.
3. Compile the Release APK (with Hermes JS bytecode bundled inside):
   ```powershell
   cd android
   .\gradlew.bat assembleRelease
   ```
   *(Optional faster single-ABI build for modern 64-bit ARM phones only: `.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a` — universal builds include `armeabi-v7a,arm64-v8a,x86,x86_64`.)*
4. Locate the output APK at:
   ```text
   android/app/build/outputs/apk/release/app-release.apk
   ```

### 3.4 Verify the Signed APK

Use `apksigner` (from Android Build-Tools) to confirm v2/v3 APK signature integrity and certificate fingerprint:

```powershell
& "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" verify --verbose --print-certs android\app\build\outputs\apk\release\app-release.apk
```

Confirm:
- `Verifies` succeeds with zero warnings/errors.
- The APK uses the configured Expo Android signing key.
- JS bundle (`assets/index.android.bundle`) is embedded inside the APK so the app launches 100% offline without Metro.

### 3.5 Installing the APK on an Android Phone

- **Via USB (`adb`):**
  ```bash
  adb install -r android/app/build/outputs/apk/release/app-release.apk
  ```
- **Direct Sideload:** Transfer `pochette-release.apk` to the phone (USB, AirDrop/Quick Share, or private link), tap the file, and allow **"Install unknown apps"** for your file manager/browser.

---

## 4. Building Android via EAS Cloud (APK & Google Play AAB)

### Prerequisites
1. Create or log into an Expo account:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```
   *(This adds `extra.eas.projectId` to `app.json`.)*
2. Configure environment variables in EAS Secrets / Dashboard if you want optional Supabase or AI proxy URLs baked into cloud builds.

### Direct-Install APK (Internal QA)

```bash
npx eas-cli@latest build --platform android --profile android-apk
```

EAS provides a download URL and QR code that testers can scan directly on Android devices.

### Google Play Store App Bundle (`.aab`)

```bash
npx eas-cli@latest build --platform android --profile production-android
```

Submit to Google Play Console (Internal Testing -> Closed Testing -> Production):

```bash
npx eas-cli@latest submit --platform android --profile production
```

Google Play prerequisites:
- Google Play Developer account ($25 one-time registration).
- Play App Signing enabled (recommended; EAS manages upload key automatically or imports your existing keystore).
- Completed Data Safety declaration (matches `docs/SECURITY.md` and in-app Privacy Policy), Privacy Policy URL, App Icon (`512x512`), Feature Graphic (`1024x500`), and phone/tablet screenshots.

---

## 5. Building & Distributing for iOS via EAS

Because iOS apps require macOS/Xcode compilation, **EAS Build** compiles iOS binaries in Expo's cloud directly from Windows, Linux, or macOS.

### 5.1 Prerequisites by Distribution Target

| Target | Paid Apple Developer Account ($99/yr)? | Device UDID Registration? | App Store Review? |
| --- | --- | --- | --- |
| **Expo Go Preview** | No | No | No |
| **iOS Simulator (`ios-simulator`)** | No (requires macOS with Xcode Simulator to run) | No | No |
| **Internal Ad-Hoc (`ios-internal`)** | **Yes** | **Yes** (up to 100 iPhones/year) | No |
| **TestFlight (`production-ios`)** | **Yes** | No (Apple ID email invite / public link) | First external beta build only |
| **App Store (`production-ios`)** | **Yes** | No | Yes |

### 5.2 iOS Simulator Build (No Paid Apple Account)

```bash
npx eas-cli@latest build --platform ios --profile ios-simulator
```

Download the `.tar.gz`, extract `Pochette.app`, and drag it onto a running Xcode Simulator on macOS (or run `xcrun simctl install booted Pochette.app`).

### 5.3 Internal Ad-Hoc Distribution (`ios-internal`)

1. Register test iPhone/iPad UDIDs with your Apple Developer team:
   ```bash
   npx eas-cli@latest device:create
   ```
   Open the generated URL on each tester's iPhone/iPad to install the temporary Apple provisioning profile and register its UDID automatically.
2. Build the Ad-Hoc signed `.ipa`:
   ```bash
   npx eas-cli@latest build --platform ios --profile ios-internal
   ```
   EAS automatically generates/updates your Apple Distribution Certificate and Ad-Hoc Provisioning Profile containing the registered UDIDs.
3. Share the EAS install QR code/link. Testers tap **Install** in Safari (note: iOS 16+ users may need to enable **Settings -> Privacy & Security -> Developer Mode** if installing development builds).

### 5.4 TestFlight & App Store Production (`production-ios`)

1. Ensure `app.json` has:
   - `ios.bundleIdentifier`: `"com.mizan.finance"` (registered in Apple Developer Portal & App Store Connect)
   - `ios.buildNumber`: incremented string (`"1"`, `"2"`, ...)
   - `ios.infoPlist.NSFaceIDUsageDescription`: clear user-facing rationale
   - `ios.infoPlist.ITSAppUsesNonExemptEncryption`: `false` (avoids export compliance delays on every TestFlight upload because Pochette uses standard OS/TLS/exempt encryption)
2. Build for App Store / TestFlight:
   ```bash
   npx eas-cli@latest build --platform ios --profile production-ios
   ```
3. Upload to App Store Connect / TestFlight:
   ```bash
   npx eas-cli@latest submit --platform ios --profile production
   ```
4. In **App Store Connect**, add internal/external testers in TestFlight or submit the build with Privacy Policy URL, App Privacy nutrition labels, and screenshots for App Store review.

---

## 6. Over-the-Air Updates (EAS Update Channels)

`eas.json` pre-assigns three release channels matching `app.json`'s `"runtimeVersion": { "policy": "appVersion" }`:

| Channel | Mapped Profiles | Use Case |
| --- | --- | --- |
| `development` | `development`, `ios-simulator` | Developer testing |
| `preview` | `preview`, `android-apk`, `ios-internal` | QA & internal tester OTA patches |
| `production` | `production-android`, `production-ios` | Live Google Play & App Store users |

### Enabling EAS Update

`expo-updates` is intentionally optional so local offline builds remain lightweight. To activate OTA JavaScript/asset updates:

```bash
npx expo install expo-updates
npx eas-cli@latest update:configure
```

Then publish JS-only bug fixes to a channel (only compatible with builds sharing the same `appVersion` runtime):

```bash
# Publish to internal QA testers
npx eas-cli@latest update --branch preview --message "Fix budget rollover display"

# Publish to production users
npx eas-cli@latest update --branch production --message "v1.0.1 analytics polish"
```

> **Important:** Any change to native dependencies, `app.json` permissions, plugins, or Expo SDK version requires incrementing `version` in `app.json` and producing a **new native build** — OTA updates only ship JavaScript and bundled assets.

---

## 7. Pre-Release Checklist

Before cutting any release build (`android-apk`, `production-android`, `ios-internal`, `production-ios`):

- [ ] `npm run typecheck` passes with 0 errors.
- [ ] `npm run lint` passes with 0 errors.
- [ ] `npm test` passes (money math, ledger accounting, analytics, insights, backup/restore, AI offline engine, 10,000-transaction perf benchmark).
- [ ] `npx expo-doctor` passes all checks.
- [ ] `version`, `android.versionCode`, and `ios.buildNumber` in `app.json` are incremented appropriately.
- [ ] `.env` contains zero server-side secrets; no `*.keystore` or `keystore.properties` files are tracked by git (`git status`).
- [ ] Release APK verified with `apksigner verify` and smoke-tested offline (airplane mode) on a physical device or emulator.\n