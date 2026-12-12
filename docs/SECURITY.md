# Mizan Security & Privacy Architecture

Mizan is engineered as a **local-first, privacy-respecting personal finance application**. Financial data never leaves your device unless you explicitly configure and opt into optional cloud sync, online FX rate fetching, or an external AI proxy.

This document states both **implemented security guarantees** and **honest architectural limitations** so users, reviewers, and contributors can evaluate the exact threat model without overclaiming.

---

## 1. Local Data Storage (`expo-sqlite`)

### What Is Implemented
- **Native (iOS & Android):** Financial data is persisted locally inside the app's private OS sandbox (`mizan.db`) using `expo-sqlite` with:
  - `PRAGMA journal_mode = WAL;` (crash-resilient write-ahead logging)
  - `PRAGMA foreign_keys = ON;` (relational referential integrity)
  - Atomic transactions (`withTransactionAsync`) for multi-step ledger updates so account balances and transaction rows cannot diverge mid-write.
- **OS-Level Encryption at Rest:**
  - **iOS:** Protected by iOS Data Protection (hardware AES-256 file encryption tied to the device passcode and Secure Enclave).
  - **Android:** Protected by Android File-Based Encryption (FBE) inside private app storage (`/data/data/com.mizan.finance/`), inaccessible to other non-root apps.
- **Android Auto Backup Hardening:** The `expo-secure-store` config plugin configures `android:fullBackupContent` and `android:dataExtractionRules` so hardware-backed keystore entries are excluded from unencrypted device-to-device or cloud backups.
- **Web Preview Adapter:** On Web (`Platform.OS === 'web'`), Mizan falls back to `window.localStorage` so the app can be previewed in browsers without SharedArrayBuffer/WASM constraints.

### Honest Limitations & Database Encryption Evaluation (SQLCipher)
- **No Application-Layer SQLCipher Encryption (Current Version):** `mizan.db` is stored as a standard SQLite file protected by OS sandbox isolation and OS full-disk/file-based encryption, **not** an additional SQLCipher database password layer.
  - **Impact:** On a **locked** iOS/Android device, data at rest is encrypted by the OS. However, on a **rooted Android device**, **jailbroken iOS device**, or via an unlocked ADB backup / filesystem dump on a compromised device, an attacker with root privileges could read `mizan.db` directly.
  - **Why:** Enabling SQLCipher in Expo (`expo-sqlite` with `useSQLCipher: true`) increases native binary size, requires careful key lifecycle management across migrations and biometric-only unlocks, and is incompatible with Expo Go preview builds.
  - **Upgrade Path:** If enterprise or high-threat users require app-layer database encryption, `expo-sqlite` supports enabling SQLCipher via its config plugin (`["expo-sqlite", { "useSQLCipher": true }]`) combined with a randomly generated 256-bit DB key stored in `expo-secure-store` (for standalone/custom native builds).
- **Web Storage Limitation:** Browser `localStorage` is plaintext within the browser profile and is **not** hardware-backed. Web mode is intended for previewing and desktop convenience on trusted machines — sensitive financial tracking is best kept on iOS or Android native builds.

---

## 2. App Lock, Biometrics & 6-Digit PIN

Implemented in [`src/services/security/auth.ts`](../src/services/security/auth.ts) and [`src/components/AppLockGate.tsx`](../src/components/AppLockGate.tsx):

### What Is Implemented
- **Biometric Authentication (`expo-local-authentication`):**
  - Checks real hardware capability and enrollment (`Face ID`, `Touch ID`, Android `BiometricPrompt` / Fingerprint) before offering biometrics.
  - Configured with explicit iOS `NSFaceIDUsageDescription` in `app.json` and Android `USE_BIOMETRIC` / `USE_FINGERPRINT` permissions.
- **Salted, Key-Stretched 6-Digit PIN Fallback:**
  - Generates a 16-byte cryptographic random salt via `expo-crypto` (`Crypto.getRandomBytesAsync(16)`).
  - Derives the PIN verifier using domain-separated SHA-256 (`mizan-pin-v1:<salt>:<pin>`) followed by **4,096 iterations** of SHA-256 key stretching.
  - Compares digests using a **constant-time equality check** (`constantTimeEqual`) to avoid timing side-channels.
  - The plaintext PIN is **never stored**.
- **Hardware-Backed Credential Storage (`expo-secure-store`):**
  - On iOS and Android, the `{ version, salt, hash }` PIN record is stored in `expo-secure-store` with `keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY` (iOS Keychain / Android Keystore — never synced to iCloud Keychain or transferred to another device).
- **Auto-Lock on Background:**
  - `AppLockGate` observes `AppState` transitions and automatically re-locks when the app returns from `background`/`inactive` after the user's configured `autoLockTimeoutSec`.
  - Fresh installs never lock users out before App Lock and an unlock method are explicitly configured.

### Honest Limitations
- **UI Gate vs. Cryptographic Unlock:** App Lock prevents casual/physical shoulder-surfing and unauthorized access to an unlocked phone, but unlocking the PIN/biometric gate does not decrypt `mizan.db` at the SQLite page level (see Section 1).
- **6-Digit PIN Keyspace:** A 6-digit numeric PIN has $10^6$ combinations. While 4,096 SHA-256 rounds and hardware-backed `SecureStore` isolation substantially raise the bar, a user facing physical device compromise should also enforce a strong OS device passcode and OS auto-lock.
- **Web Fallback:** On Web, `SecureStore` is unavailable; PIN records fall back to `window.localStorage` and biometrics are reported as unsupported.

---

## 3. Privacy UX & Notification Redaction

- **Balance Privacy Masking:** Users can mask hero balances (`••••`) on demand from the Home screen or enable masked balances by default in Security settings.
- **Notification Amount Redaction (`hideNotificationAmounts`):** Local notifications (`expo-notifications`) are requested **contextually** (never forced during onboarding). When `hideNotificationAmounts` is enabled, lock-screen alerts omit exact monetary values (e.g. *"An upcoming payment is due tomorrow"* instead of exposing balances or bill amounts).
- **Zero Analytics / Zero Ad SDKs:** Mizan contains no advertising networks, no third-party behavioral tracking SDKs, and no background telemetry.
- **Isolated Demo Mode & Double-Confirmed Wipe:** Exploring Demo Mode is clearly labeled and cleanly wipes demo data when exited; wiping all local data requires double confirmation.

---

## 4. Backup, Restore & Export Security

Implemented in `src/db/backup.ts`:

### What Is Implemented
- **Versioned JSON Backups (`formatVersion: 1`, `app: 'mizan'`):**
  - Includes a SHA-256 integrity checksum to detect file corruption or tampering prior to import.
  - Restore always runs a dry-run **Import Preview** (record counts, date range, duplicate detection, and validation errors) before modifying local data.
- **Optional Password-Protected Encrypted Backups:**
  - Users can encrypt JSON backups with a passphrase (`encrypted: true`).
  - Uses pure-JS iterated SHA-256 key derivation + authenticated encryption (keystream + HMAC authentication tag) so backups are portable across iOS, Android (Hermes), and Web with consistent behavior and tamper detection before decryption.
- **CSV Export:** RFC-4180 compliant export for spreadsheet interoperability.

### Honest Limitations
- **Unencrypted Exports Are Plaintext:** Plaintext JSON backups and CSV files contain readable transaction histories. The UI explicitly warns users before exporting unencrypted files and recommends storing backups in encrypted cloud drives or password-protected vaults.
- **Passphrase Recovery:** Encrypted backup passphrases are never stored or transmitted; if a user forgets the backup password, Mizan cannot recover the encrypted file.
- **Custom Pure-JS Stream Construction vs. WebCrypto AES-GCM:** Pure-JS SHA-256 CTR/keystream + HMAC was chosen for cross-platform Hermes determinism without native OpenSSL/JSI dependencies. Users storing backups on untrusted public storage should use a high-entropy passphrase (14+ characters) and/or OS-level encrypted archives.

---

## 5. Optional Cloud Synchronization (Supabase)

Implemented in `src/services/sync/supabaseClient.ts`, `src/services/sync/syncEngine.ts`, and `supabase/migrations/001_initial_schema.sql`:

### What Is Implemented
- **Strictly Opt-In:** If `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are left blank, Mizan creates no network client and operates 100% offline.
- **Transport Encryption:** All traffic to Supabase uses HTTPS/TLS.
- **Row-Level Security (RLS):** Every synced Postgres table includes `user_id uuid references auth.users(id)` with `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and policies enforcing `auth.uid() = user_id` for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.
- **Safe Client Credentials:** Only the publishable `EXPO_PUBLIC_SUPABASE_ANON_KEY` is used on the client; Supabase `service_role` keys are never included in the mobile app.
- **Conflict & Deletion Hygiene:** Uses versioned records and soft-delete tombstones (`deleted_at`) so deletions propagate cleanly without resurrecting removed transactions.

### Honest Limitations
- **Server-Readable Cloud Data (Not Zero-Knowledge E2EE):** When Cloud Sync is enabled, synced rows are encrypted in transit (TLS) and at rest by Supabase/AWS storage and isolated per user via Postgres RLS, **not** end-to-end encrypted with a user-only client key. Users who require strict zero-knowledge privacy should keep Cloud Sync disabled and use password-encrypted local JSON backups instead.

---

## 6. AI Financial Assistant Privacy & Key Isolation

Implemented in `src/services/ai/assistant.ts` and `supabase/functions/ai-assistant/index.ts`:

### What Is Implemented
- **100% Functional Offline by Default:** The built-in deterministic offline financial query engine answers spending, category, MoM comparison, vehicle cost, savings rate, subscription, and goal questions purely on-device using real ledger aggregations — zero network calls required.
- **Explicit Consent Gate:** External AI assistance is disabled by default and requires explicit user consent before sending any request to `EXPO_PUBLIC_AI_PROXY_URL`.
- **Data Minimization:** When Cloud AI is explicitly enabled and consented, the client transmits **only a minimal aggregated financial summary** (totals, category breakdowns, ratios) — never account numbers, bank credentials, or raw private transaction notes.
- **Read-Only Guarantee:** The assistant and Edge Function proxy strictly refuse write/mutation actions; AI cannot create, edit, or delete ledger records.
- **Strict Secret Isolation:** Raw LLM provider API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`) live exclusively in server-side Edge Function environment secrets (`Deno.env`) behind JWT authentication — **never** in client source code or `EXPO_PUBLIC_*` environment variables.

### Honest Limitations
- **Third-Party LLM Processing (Only If Opted In):** If you deploy and enable the optional external AI proxy, the minimized aggregated financial summary is processed by the configured upstream LLM provider under that provider's API privacy policy. Leaving `EXPO_PUBLIC_AI_PROXY_URL` empty keeps AI processing 100% local.

---

## 7. Build & Release Signing Hygiene

- **External Keystore Storage:** Release Android keystores (`*.keystore`, `*.jks`) and `keystore.properties` are stored **outside** the repository and explicitly excluded in [`.gitignore`](../.gitignore).
- **Environment Isolation:** `.env` and `.env.*` (except the blank template `.env.example`) are excluded from git.
- **Export Compliance:** `app.json` declares `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` reflecting standard OS/TLS/exempt encryption usage.
- **Reporting Security Issues:** If you discover a security vulnerability in Mizan, please avoid posting exploit details publicly and report privately to the repository maintainers with reproduction steps.
