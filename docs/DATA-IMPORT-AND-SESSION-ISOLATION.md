# Data Import & Session Isolation Reference

This document tracks Pochette's **Universal App Import** system, **Account Switching / Stale-Session Isolation** protections, and the shelved **Shared Pochettes** branch status.

---

## 1. Universal App Import ("Import from Another App")

Allows users migrating from other finance apps or bank statements to bring their financial history into Pochette safely without losing data or creating duplicates.

### Supported Auto-Detected Presets
| Source | Format | Notes |
|---|---|---|
| **Wallet by BudgetBakers** | CSV & JSON | Multi-currency JSON supported (`readWallet`); semicolon CSV with transfer pairing |
| **Money Manager (Realbyte)** | CSV / TSV | Handles `Transfer-Out` / `Transfer-In` leg pairing |
| **Monefy** | CSV | Handles duplicate `currency` headers and European decimals |
| **YNAB** | Register CSV | Handles `Outflow` / `Inflow` columns and `Transfer : <Account>` pairing |
| **Cashew** | CSV | Handles `income` boolean flag and category names |
| **Spendee** | CSV | Handles `Wallet`, `Type`, `Category name`, and `Labels` |
| **Mint / Monarch / Bank CSV** | CSV | Supports signed `Amount` or separate `Debit` / `Credit` columns |
| **Pochette CSV** | CSV | Round-trip re-import of Pochette's own CSV exports |
| **Any Other App (Custom CSV)** | CSV / TSV | Smart column guesser + manual column mapper with live 4-row sample preview |

### Financial Safety & Parsing Guarantees
- **Delimiters & Encodings**: Auto-detects `,`, `;`, or `\t`; strips UTF-8 BOM; supports Windows `\r\n` and multi-line quoted notes.
- **Number Formats**: Parses US (`1,234.56`), European (`1.234,56`), accounting negatives (`($120.00)`), and currency-prefixed negatives (`USD -19.99`, `€ 18,75`). Optional sign inversion for credit card statements.
- **Date Formats**: Parses ISO (`YYYY-MM-DD`), US (`MM/DD/YYYY`), European (`DD/MM/YYYY`), and dotted (`DD.MM.YYYY`) dates with automatic file-wide DMY/MDY disambiguation.
- **Category Mapping**: Matches imported category names (including common synonyms) to Pochette's built-in categories so icons and colors stay native; creates custom categories only for unmatched names.
- **Account Matching**: Matches existing Pochette accounts by `(name, currency)` without overwriting their opening balance or card style, then recalculates balances accurately.
- **Duplicate Protection**: Uses deterministic occurrence-indexed SHA-256 IDs so two legitimate identical same-day purchases (e.g. two `$4.50` coffees) both import, while re-importing the exact same file skips duplicates cleanly.
- **Merge-Only Default**: Never wipes existing Pochette records; queues Cloud Sync outbox automatically if signed in.

### Entry Points & Files
- Engine: `src/db/appImport.ts`
- Multi-currency Wallet JSON reader: `src/db/walletImport.ts`
- Dedicated UI screen (3×3 typographic monogram grid, live preview, column mapper): `src/app/settings/import.tsx`
- Entry points:
  - **Settings → Backup & Export → Import from Another App** (`src/app/settings/backup.tsx`)
  - **Onboarding Step 4 (Wallet Setup) → "Coming from another app?"** (`src/app/onboarding.tsx`, allowed in `src/app/_layout.tsx`)
- Automated tests: `__tests__/appImport.test.ts` (16 tests)

---

## 2. Account Switching, Offline Copies & Stale-Data Isolation

Ensures no user ever sees another account's transactions, no Free/offline user loses their only local copy, and no unsynced offline edits are silently discarded.

### Scenario Matrix
| # | Scenario | Behavior |
|---|---|---|
| 1 | **Sign out & clear device** → Sign in to any account | Local DB wiped immediately on sign-out; new account starts clean and pulls cloud data. |
| 2 | **Sign out with `pendingCount > 0`** (unsynced changes) | Sign Out dialog warns with exact unsynced count and offers **Sync Pending Changes & Sign Out** first. |
| 3 | **Sign out & keep offline copy** → Sign in to **different account** (`Account A → Account B`) | If Account A has local records, shows contextual dialog: **Export Backup First**, **Clear Previous Data & Continue**, or **Cancel** (leaving Account A intact). If empty, switches immediately. |
| 4 | **Sign out & keep offline copy** → Re-sign in to **same account** with **Cloud Sync ON** and `pendingCount === 0` | Automatically removes stale offline copy and runs `fullPull: true` from cloud (zero popup). |
| 5 | **Sign out & keep offline copy** → Re-sign in to **same account** with **Cloud Sync ON** and `pendingCount > 0` | Shows contextual dialog: **Sync Offline Changes to Cloud**, **Discard Offline & Reload Cloud**, or **Export Backup First**. |
| 6 | **Sign out & keep offline copy** → Re-sign in to **same Free account** (`Cloud Sync OFF`) | **Preserves** local ledger so the user never loses their only copy of their data. |
| 7 | **Guest with local data** → Signs into **brand-new empty cloud account** (or Free) | Preserves local data; binds `syncOwnerId` immediately (even on Free) so future switches are tracked. |
| 8 | **Guest with local data** → Signs into **existing cloud account with data** | Shows contextual 3-choice dialog: **Merge Local & Cloud Data** (with duplicate protection), **Use Cloud Data Only**, or **Cancel & Export Local Data**. |
| 9 | **Onboarding Step 2 Sign-In** | Wipes any leftover stale wallets cleanly; `completeOnboarding` deduplicates identical wallets and catches `PlanLimitError` so duplicate `"Main Wallet"`s can never stack. |
| 10 | **Background token refresh** (active session) | Never wipes local data. |

### Key Files
- Pure isolation & conflict detection engine: `src/services/sync/sessionIsolation.ts`
- Sync engine (`checkRemoteUserHasLedgerData`, `guestConflictResolution: 'merge' | 'use_cloud'`): `src/services/sync/syncEngine.ts`
- Store (`prepareForAccountSignIn`, `signOutAccount` offline-copy owner stamping, `completeOnboarding` deduplication, clearing in-memory deleted caches): `src/store/useFinanceStore.ts`, `src/types/store.ts`
- Contextual dialogs & auth guards: `src/app/settings/sync.tsx`, `src/app/onboarding.tsx`, `src/app/_layout.tsx`
- Automated tests: `__tests__/staleSession.test.ts` (19 tests)

---

## 3. UI Polish Included on `master`
- **Vehicle Dark Mode Selection Chip** (`src/app/vehicles/index.tsx`): Fixed selected vehicle chip from harsh white (`colors.textPrimary`) in dark mode to `colors.accentSoft` / `colors.accent`.

---

## 4. Shared Pochettes Branch Status (Shelved)
- Branch: `feat/shared-pochettes` (pushed to `origin/feat/shared-pochettes`, commit `9eb04cf`).
- `master` remains clean and focused on solo Pochette launch.
- Before merging `feat/shared-pochettes` in the future:
  1. Wire workspace-scoped ledger row push/pull (`transactions`, `accounts`, `budgets`, `savings_goals`, `expense_splits`, `expense_settlements`) in `syncEngine.ts` and realtime callbacks.
  2. Deploy and test `supabase/migrations/004_shared_pochettes.sql`, `delete-account`, and `workspace-invites` against a staging Supabase project with 2+ real accounts.
  3. Visually audit all workspace screens on iOS and Android in light & dark mode.

---

## 5. Verification Record (Latest `master` Run)
- `npx tsc --noEmit`: **0 errors**
- `npx eslint` on all touched files: **0 errors, 0 warnings**
- `npx jest __tests__/staleSession.test.ts __tests__/appImport.test.ts __tests__/backup.test.ts --watchAll=false`: **3 suites, 41 / 41 tests passed**
