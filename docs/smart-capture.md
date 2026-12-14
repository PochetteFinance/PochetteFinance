# Pochette Smart Capture

Smart Capture starts disabled and lives under Settings. A detected payment becomes an editable suggestion. Save in the existing Add Transaction form to post to the ledger. Receipt detection uses local rules and requires no network or AI key.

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
| iOS App Intent | Implemented, awaiting Xcode build and device verification | Call Import payment receipt from Shortcuts with a text parameter. Eligible Message and Email automations may supply text. Apple Pay Transaction automations vary by device and can use receipt text or explicitly assembled text if Shortcuts provides the needed fields. The action opens Pochette for protected review. |
| iOS notification or SMS inbox monitoring | Unsupported | Apple’s supported personal automations are the appropriate entry point. Direct cross-app inbox monitoring is unavailable. |
| iOS share extension | Pending native implementation | Expo’s experimental incoming share implementation launches the host via a mechanism its docs identify as unsupported by Apple on iOS. Use Shortcuts or paste until there is a dedicated Share Extension using supported APIs. |
| Android SMS | Requires Google Play restricted permission review | The SMS-based money management exception is subject to policy eligibility and declaration review. The app ships without SMS read/receive permissions. Paste or Share works with manually selected receipt text. |
| Gmail | Requires OAuth client setup and Google verification | A receipt message body requires a restricted Gmail scope such as gmail.readonly. Gmail metadata alone omits the body. Production scope verification is required and server storage or transmission of restricted-scope data can trigger a security assessment. No Gmail authorization, background polling, or sync is active. |

Official references: [Android notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService), [Google Play restricted SMS policy](https://support.google.com/googleplay/android-developer/answer/10208820), [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [Shortcuts triggers](https://support.apple.com/guide/shortcuts/setting-triggers-apde31e9638b/ios), [Expo SDK 58 Sharing](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/), [Apple App Intents](https://developer.apple.com/documentation/AppIntents).

## Extraction and privacy

- The shared parser uses transaction cues and exclusion phrases, numeric and currency validation, locale-aware decimal separators, separate balance detection, and conservative merchant extraction. Rules reject unsupported or ambiguous money, bare dollar signs, pending or declined charges, reversals, OTPs, and many non-payment messages. Cash withdrawals and transfers need counterparty semantics before they are eligible.
- Wallet selection uses an explicitly linked wallet when the currency matches, a sole wallet in the currency, or consistent history. After two confirmed payments from the same app, currency, and direction agree, Pochette can suggest that wallet for a new merchant. Conflicting history leaves the choice open. The last 12 local associations refer to saved transaction IDs. Deleting a transaction, removing an app, or clearing capture history removes its influence on wallet selection. Existing categories can be suggested from merchant history and a small set of recognizable merchant types. Notification receipt time prepopulates the editable date and time. No raw receipt is stored in the inbox or forwarded to Supabase.
- Native delivery IDs combine the notification key and its instance timestamp. Similar transactions from different sources remain separate, and a matching ledger entry triggers a possible-duplicate warning. A suggestion has a stable transaction ID and in-flight lock so repeating its Save action cannot create a second entry while that ledger ID exists. Recipient references and cross-source settlement reconciliation remain incomplete.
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
