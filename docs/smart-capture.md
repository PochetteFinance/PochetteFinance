# Pochette Smart Capture

Smart Capture starts disabled and lives under Settings. A detected payment becomes an editable suggestion. Save in the existing Add Transaction form to post to the ledger. Receipt detection uses local rules and requires no network or AI key.

An itemized receipt can use an `Amount Paid`, `Total Paid`, `Amount Charged`, or `Total Charged` field. Conflicting amount fields, trial notices, and future charges require a clearer receipt. The plan name can label a subscription draft. A bare dollar sign opens the existing currency picker. When a receipt supplies a clean merchant and order, invoice, or receipt number, Pochette can recognize the same receipt across imports using a hash of those fields.

For automatic Gmail capture on Android, approve Gmail in Smart Capture and leave payment details visible in its notifications. Pochette can read the text Android gives it. If Gmail shows only the subject, preview, or a generic new-message count, share or paste the full receipt.

## Architecture

Pochette uses Expo SDK 58, Expo Router and a Zustand finance store backed by SQLite on mobile. Smart Capture passes structured candidates to the existing transaction editor and ledger validation. Supabase sync can upload a transaction after saving through the normal ledger pipeline. The capture inbox is separate from that pipeline. App Lock, the current ledger identity, and Hide Balances govern receipt review. The iOS Shortcut reuses the native Siri inbox, and Pochette Voice and Android AppFunctions retain their existing routes.

```mermaid
flowchart LR
    Paste[Paste or Android text share] --> Detect[Local payment detector]
    Apple[Apple Shortcuts] --> Gate[App Lock and ledger identity]
    Android[Approved Android app notification] --> Project[Filter and project limited fields]
    Project --> Queue[Encrypted Android queue]
    Queue --> Gate
    Gate --> Detect
    Detect --> Inbox[Private suggestion inbox]
    Inbox --> Review[Existing Add Transaction form]
    Review -->|Explicit Save| Ledger[Zustand and SQLite ledger]
    Ledger --> Sync[Optional existing transaction sync]
```

## Providers

| Provider | Status | Scope |
| --- | --- | --- |
| Paste | Implemented | English, French, and Arabic receipt families, explicit supported currencies, positive settled purchases and deposits, some refunds and fees. |
| Android share | Implemented through Expo Sharing | Accepts one plain-text receipt. The parser uses the raw text locally and discards it after detection. URLs and attachments are out of scope. |
| Android notification listener | Implemented | Choose installed payment apps by name and optionally link a wallet. The listener filters by approved app, extracts payment fields from supported English, French and Arabic formats, encrypts the queue using Android Keystore, and can post a generic review alert. The inbox imports automatically after unlock on foreground or a native notification event. |
| iOS Notification automation | Implemented in source, awaiting signed Xcode and device verification | On iOS 27 or later, use Apple Shortcuts to select payment apps. The new Capture payment notification action receives the title, subtitle, message, and optional app name as separate fields. It queues drafts without requesting foreground launch. |
| iOS Transaction, Message, and Email automations | Supported through Pochette's App Intents, awaiting verification of the new background action | The existing Import payment receipt action opens Pochette. The new action accepts text from eligible Message and Email triggers or a positive amount, explicit currency, and optional merchant from a Wallet Transaction trigger on supported older iOS versions. |
| iOS notification or SMS inbox monitoring | Unsupported | Apple’s supported personal automations are the appropriate entry point. Direct cross-app inbox monitoring is unavailable. |
| iOS share extension | Pending native implementation | Expo’s experimental incoming share implementation launches the host via a mechanism its docs identify as unsupported by Apple on iOS. Use Shortcuts or paste until there is a dedicated Share Extension using supported APIs. |
| Android SMS | Requires Google Play restricted permission review | The SMS-based money management exception is subject to policy eligibility and declaration review. The app ships without SMS read/receive permissions. Paste or Share works with manually selected receipt text. |
| Gmail | Requires OAuth client setup and Google verification | A receipt message body requires a restricted Gmail scope such as gmail.readonly. Gmail metadata alone omits the body. Production scope verification is required and server storage or transmission of restricted-scope data can trigger a security assessment. No Gmail authorization, background polling, or sync is active. |

Official references: [Android notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService), [Google Play restricted SMS policy](https://support.google.com/googleplay/android-developer/answer/10208820), [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Shortcuts triggers](https://support.apple.com/guide/shortcuts/setting-triggers-apde31e9638b/ios), [Expo SDK 58 Sharing](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/), [Apple App Intents](https://developer.apple.com/documentation/AppIntents).

### iPhone notification automation

Apple documents the iOS 27 Notification trigger's app selector and its Message, Subtitle, and Title filter fields. Product guides show the notification's Title, Subtitle, and Body or Message as Shortcut variables. Moneko also documents mapping App to a text input. Pochette accepts an optional display name supplied by Shortcuts. It does not assume access to an app bundle identifier, stable notification ID, exact payment timestamp, full message history, or previews hidden by iOS. Notification permissions and visible previews vary by provider, device state, and Shortcuts settings. [Apple Notification trigger](https://support.apple.com/en-jo/guide/shortcuts/apd932ff833f/ios) · [Apple personal automations](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios)

| Published implementation | How it works |
| --- | --- |
| Moneko | Selected bank or payment app notifications feed separate title, subtitle, message, and app fields into its capture action, with a chosen destination wallet. [Moneko guide](https://moneko.io/help/automatically-track-transactions-from-iphone-notifications-moneko) |
| Expensa | Its shared shortcut captures eligible Wallet notifications on iOS 27 and uses the older Wallet Transaction trigger on earlier versions. [Expensa setup](https://getexpensa.com/blog/how-to-set-up-apple-pay-sync-ios-27/) |
| TrackExpenses | It publishes separate notification, message, email, and Wallet actions. Its guide reports importing a Gmail notification on iOS 27.2 and distinguishes that from untested locked-device and bank-app cases. [TrackExpenses guide](https://trackexpenses.app/guides/bank-notifications-iphone.html) |
| Budget Flow | Its documented workflow combines Extract Transaction Info and Create Transaction. Its developer notes that Show When Running can hold up a locked-device automation. [Budget Flow developer notes](https://feedback.budget-flow.app/p/notification-automation-doesnt-create-transactions-while-iphone-is-locked) |

Pochette keeps its existing foreground receipt action for manual use. The new action runs in background mode when Shortcuts permits it. Its app-target Swift code invokes the same TypeScript payment detector through a small JavaScriptCore bundle produced during Expo prebuild. No React Native process or server is needed for detection. The action stores only a structured draft and short-lived deduplication keys in a device-only Keychain item scoped to the opted-in ledger and installation. The queue can be accessed after the first device unlock following a reboot. The action has no ledger access and can post a generic review alert if the user has granted notification permission. [Apple App Intent execution modes](https://developer.apple.com/documentation/appintents/configuring-the-runtime-behavior-of-your-app-intents) · [Apple Keychain accessibility](https://developer.apple.com/documentation/security/ksecattraccessibleafterfirstunlockthisdeviceonly)

Open **Settings → Smart Capture → iPhone automations** to enable ingestion and view the setup guide. Choose the trigger in Shortcuts, add **Capture payment notification**, and map the variables from the guide. Start with a test while unlocked. Then test while the app is backgrounded, after process termination, and while locked after the first unlock. Each successful capture should appear in the same protected inbox. Test alert delivery both with and without permission. Verify that sign-out, disabling automation, and clearing history remove the corresponding native queue. No iPhone, Xcode build, actual iOS 27 payload, or locked-device behavior was available for Pochette verification in this environment.

## Extraction and privacy

- The shared parser uses transaction cues and exclusion phrases, numeric and currency validation, locale-aware decimal separators, separate balance detection, and conservative merchant extraction. Rules reject unsupported or ambiguous money, bare dollar signs, pending or declined charges, reversals, OTPs, and many non-payment messages. Cash withdrawals and transfers need counterparty semantics before they are eligible.
- Wallet selection uses an explicitly linked wallet when the currency matches, a sole wallet in the currency, or consistent history. After two confirmed payments from the same app, currency, and direction agree, Pochette can suggest that wallet for a new merchant. Conflicting history leaves the choice open. The last 12 local associations refer to saved transaction IDs. Deleting a transaction, removing an app, or clearing capture history removes its influence on wallet selection. Existing categories can be suggested from merchant history and a small set of recognizable merchant types. Notification receipt time prepopulates the editable date and time. No raw receipt is stored in the inbox or forwarded to Supabase.
- Android delivery IDs combine the notification key and its instance timestamp. The iPhone queue suppresses identical replays within 20 seconds and matches explicit reference, amount, currency, and direction across Shortcut triggers within 24 hours. Pochette stores only a scoped hash of the reference. When the same merchant, direction, currency and amount appear within five minutes across different sources without an exact reference, the inbox and save flow flag a possible duplicate and retain both drafts for review. Matching saved ledger entries also produce a warning. Settlement reconciliation remains incomplete.
- The inbox holds up to five items and filters entries after seven days. Android keeps up to 25 encrypted notification events or consumed IDs with a 48-hour review window. Expiration is applied when records are loaded. Turning off the feature clears the Android source allowlist. Android alerts contain no merchant or amount. Raw shared text and Shortcut parameters are temporarily visible to their respective native handoff APIs. Links are treated as text.
- Returning to the main tabs on Android shows a compact **Payment detected** popup for an eligible notification draft after unlock. Review opens the transaction editor. Close, the backdrop, and Android Back open the Smart Capture inbox. Later keeps the draft in the inbox without immediately presenting another popup, and Ignore dismisses the draft.
- Publish clear notice about access to approved notifications, user-triggered share, retention, and deletion in the app privacy policy. Review Google Play Data Safety and Apple App Privacy answers against the actual distributed build and enabled cloud-sync behavior. SMS and Gmail require their separate approval processes before implementation can be advertised.

## Benchmark

Run `npm test -- --runInBand smartCapture`. This deterministic fixture sweeps 100 amounts across 12 synthetic phrase families. It separates families across development, validation, and held-out test groups. This is a regression benchmark, with hand-authored held-out families visible to developers. It does not measure production bank formats or independent generalization.

| Held-out, 600 examples | Precision | Recall | F1 | False positives | False negatives |
| --- | ---: | ---: | ---: | ---: | ---: |
| Currency + amount baseline | 50% | 100% | 66.7% | 300 | 0 |
| Shared contextual detector | 100% | 100% | 100% | 0 | 0 |

The contextual detector extracted direction, amount, and currency correctly for all 300 supported positive held-out variants. One Windows Jest run measured held-out median 0.0164 ms and P95 0.0678 ms. These timings exclude startup, native capture, and persistence. Merchant and wallet tests use representative hand-authored cases. No real-world institution corpus, memory profiling, comparative provider-template or statistical model experiment, or end-to-end background latency measurement was performed. No model dependency was added.

## Local builds and test checklist

On Windows use your connected phone with the existing Android SDK and Metro:

```powershell
npx expo prebuild --platform android --no-install
npx expo run:android --device
```

On macOS use Xcode with the existing Pochette signing team and widget capabilities:

```sh
npx expo prebuild --platform ios --no-install
npx expo run:ios --device
```

Use Settings > Smart Capture to enable the inbox. Paste or share the synthetic message “Paid USD 12.50 at Example Shop”. Review the candidate, check the amount, and cancel from the editor. Return to the inbox and test Ignore or Later. In a separate test ledger, save explicitly, verify Activity, and reopen the suggestion to verify it cannot save again. Test in airplane mode and with Hide Balances and App Lock active.

For Android notifications, enable Smart Capture, grant notification access, then use **Choose payment apps** to approve a trusted payment app. Tap an approved app to link a wallet if desired. Optionally grant review alerts. Exercise unrelated sources, declined and OTP samples, notification updates, foreground, background, process restart, revocation, and generic lock-screen previews. For iOS, use Shortcuts with synthetic text and verify the device unlock and Pochette lock handoffs. SMS and Gmail need separate provider implementations after prerequisites are met.

## Source files

The detector, inbox, and native bridge live under `src/capture/`. Smart Capture settings and the Android share redirect live under `src/app/`. The existing transaction editor and finance store handle explicit saves. The Android listener lives in the existing `pochette-voice` native module. The iOS import action is in `app-intents/`. Tests and the synthetic benchmark are in `__tests__/smartCapture.test.ts`. No database migration, new npm dependency, cloud build, or change to Gemini enrollment was introduced.

## Verification

Android ARM64 debug assembly succeeded and the APK was installed over USB on a Samsung Galaxy A56. A plain-text share reached Smart Capture while it was disabled and was rejected. With Smart Capture enabled temporarily, a second share produced a synthetic suggestion and Review opened the existing transaction form. The test entry was never saved. The inbox test record was removed and the setting returned to disabled. The APK included the protected notification listener. Notification access was not granted during testing, so bank notification delivery, OS revocation, and background queue behavior still need permission-based device testing.

The Jest suite passed with 279 tests in 21 suites. The separate held-out benchmark exercised 600 synthetic examples. No physical iOS or real bank message verification was performed.

The automatic capture revision passed 280 Jest tests and four Kotlin tests. On a Galaxy A56 over USB, the installed-app picker listed a temporary notification sender. A payment from that sender stayed out of the inbox before approval. After approval, a decline was ignored and a completed USD 19.95 payment posted while Pochette was backgrounded appeared automatically when it returned to the foreground. The centered popup showed the synthetic merchant and amount. Close opened the inbox with the draft intact, and Review opened the existing wallet picker for the draft. The test source, drafts, and temporary app were removed without saving any transaction. The generic review alert was not verified during this run. Production formats from individual payment apps still require representative samples.
