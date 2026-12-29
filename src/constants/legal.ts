export const CURRENT_TERMS_VERSION = '2026-12-15';
export const LEGAL_EFFECTIVE_DATE = 'December 2026';

export interface LegalSection {
  readonly title: string;
  readonly body: string;
}

export const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    title: 'Optional paid memberships & referral rewards',
    body: 'Pochette Free has no subscription fee and includes up to 3 active wallets, manual tracking, budgets, goals, recurring payments, multi-currency, and local JSON backups. Plus and Pro subscriptions renew monthly or yearly based on the localized price and billing period shown by your store before checkout. Introductory offers (such as $2.49 for the first month of Plus Monthly, then $2.99/month, or the Pro annual launch offer) apply only to eligible new subscribers for the initial period shown before renewing at the standard rate. Plus Lifetime is a one-time purchase granting permanent Plus features only (never Pro or ongoing AI services). Verified Plus Lifetime owners may optionally subscribe to the Pro add-on, which adds Pro features while active and returns to permanent Plus Lifetime if canceled or expired. Temporary 14-day referral Plus rewards require no payment method and return your account to Free upon expiry unless you hold an active paid plan (your wallets and data are never deleted). Manage or cancel subscriptions in your App Store or Google Play account; deleting Pochette or your account does not cancel an active store subscription.',
  },
  {
    title: '1. Acceptance of Terms',
    body: 'Pochette is published by Synoric Labs. By accessing or using Pochette on mobile or web, you agree to these Terms & Conditions and our Privacy Policy. If you do not agree, do not use the application.',
  },
  {
    title: '2. Personal Finance Tool (Not Financial Advice)',
    body: 'Pochette is a personal bookkeeping, budgeting, and expense-tracking utility. Dashboards, net worth totals, monthly reports, budgets, forecasts, and AI outputs are provided strictly for personal informational purposes and do not constitute financial, investment, tax, or legal advice.',
  },
  {
    title: '3. Wallets, Balances & Exchange Rates',
    body: 'Pochette does not connect directly to your bank accounts, hold funds, or execute money transfers. You are solely responsible for verifying the accuracy of your accounts, opening balances, transactions, and any manual or fetched currency exchange rates.',
  },
  {
    title: '4. Pochette Voice & Offline Speech Recognition',
    body: 'Pochette Voice and the “Hey Pochette” wake phrase operate using your device’s speech recognition engine. Speech transcription can occasionally mishear amounts, merchants, or account names; you are responsible for reviewing and confirming transactions logged by voice.',
  },
  {
    title: '5. Smart Capture & Payment Alerts',
    body: 'Smart Capture is an optional, opt-in feature that parses payment notifications, shared receipts, or shortcuts strictly from sources you approve. Detected drafts require your review before saving. Pochette is not responsible for missed, delayed, duplicated, or inaccurately formatted third-party alerts.',
  },
  {
    title: '6. Pochette AI & Financial Insights',
    body: 'Voice dictation remains on your device. If you opt in to Cloud AI or AI transaction history access, typed prompts and relevant financial summaries or transaction history are sent to the configured AI provider to generate responses. Cloud AI usage on Pochette Pro is subject to a fair-use daily limit (currently 15 requests per day, resetting at midnight UTC). AI answers may contain inaccuracies and should always be verified independently.',
  },
  {
    title: '7. Optional Cloud Sync & Account Responsibility',
    body: 'You can use Pochette completely offline without creating an account. If you create a Cloud Sync account, you are responsible for safeguarding your email credentials and password. You may export backups, clear local device data, reset cloud data, or permanently delete your account and cloud records at any time from App Settings.',
  },
  {
    title: '8. Security, Backups & Limitation of Liability',
    body: 'Features such as App Lock (PIN, Face ID, Touch ID, Fingerprint), hidden balances, and password-protected backups help protect your data, but no system is completely immune to device loss or failure. You are responsible for maintaining backups of important records. Pochette is provided “as is” without warranties of uninterrupted or error-free operation, and to the fullest extent permitted by law we are not liable for indirect, incidental, or consequential losses arising from use of the app.',
  },
];

export const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    title: 'Membership and billing',
    body: 'When store billing is enabled, RevenueCat processes your Pochette account ID, store purchase information and device metadata to verify access and restore purchases. Apple or Google handles checkout. We do not send your financial records to RevenueCat.',
  },
  {
    title: 'Data on your device',
    body: 'Pochette saves your data on your device, or in your browser on the web. You can track your finances offline without creating an account or connecting a bank.',
  },
  {
    title: 'Advertising and tracking',
    body: 'Pochette does not use advertising or behavioral tracking. We do not sell your financial data or share it for marketing.',
  },
  {
    title: 'App Lock and display privacy',
    body: 'You can lock Pochette with a PIN and use biometrics (Face ID, Touch ID, or Fingerprint) on supported devices. Your device verifies your identity and shares only the verification result with Pochette. You can also hide balances and omit amounts from notifications.',
  },
  {
    title: 'Smart Capture & Voice',
    body: 'Pochette Voice runs on-device and Smart Capture inspects payment notifications only from apps you explicitly approve, storing pending drafts locally on your device until you review or ignore them.',
  },
  {
    title: 'Cloud Sync',
    body: 'Cloud Sync is optional. When you sign in and sync, Pochette uploads your data to your cloud account so you can access it across mobile and web. In App Settings, you can reset all cloud and local data across every device to start fresh, or permanently delete your account and all cloud records.',
  },
  {
    title: 'AI assistant and dictation',
    body: 'Pochette Voice and the in-app microphone work on your device. Dictated questions stay local, even after editing. If you turn on Cloud AI, the configured AI service receives typed questions and a financial summary. Cloud AI with transaction history also shares financial history, including merchant names and amounts.',
  },
  {
    title: 'Online exchange rates',
    body: 'When you ask Pochette to fetch exchange rates, the request uses currency codes. It does not include your balances or transactions.',
  },
  {
    title: 'Backups and exports',
    body: 'You can export your records as a CSV or create a full backup. Use a password to protect backups you store or share outside your device.',
  },
  {
    title: 'Publisher & Contact',
    body: 'Pochette is published by Synoric Labs. For privacy questions, support, or account deletion requests outside the app, contact privacy@pochette.dev or support@pochette.dev.',
  },
];
