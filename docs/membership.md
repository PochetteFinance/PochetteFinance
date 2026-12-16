# Pochette membership rollout

Pochette Free includes local expense tracking, wallets and budgets. Plus adds cloud sync. Pro includes Plus and adds Pochette Voice, Smart Capture, Cloud AI and AI Advisor. Existing data consent applies to Pro AI. Only enable billing in markets where the included services can operate. Set monthly and yearly prices in each store. Final prices depend on store tiers, local taxes, store fees and AI costs. The preview shows Plus at US$2.99/month or US$29.99/year and Pro at US$4.99/month or US$49.99/year. Checkout displays only actual store prices.

## Configure a test environment first

1. Register the actual distributed bundle ID and package in App Store Connect and Play Console. The default is com.pochette.finance. The side-by-side .localrelease APK differs and cannot test that Play product.
2. Complete the Apple Paid Apps Agreement, banking and tax forms. In Play Console create your merchant payments profile and verify your identity and payout account. Store proceeds are paid through these accounts. RevenueCat manages access.
3. Create Plus and Pro monthly and yearly products in one Apple subscription group. In Play Console, configure monthly and yearly auto-renewing base plans for both tiers. Configure any introductory offers and activate the countries, prices and offers.
4. Connect both stores to one RevenueCat project with their required store credentials. Attach all paid products to the entitlement with lookup key **plus** for shared access. Attach Pro products to **pro** as well so the app identifies Pro membership. Add Plus using the standard Monthly and Annual packages and add custom packages with IDs `pro_monthly` and `pro_yearly` to the current offering. Verify one paid subscription per account, including plan changes through store management. Use the restore behavior that keeps purchases with the original App User ID. Configure store server notifications. The Supabase Auth user UUID is the App User ID. Plan customer support for account deletion before launch.
5. In your local build environment set EXPO_PUBLIC_RC_IOS_KEY and EXPO_PUBLIC_RC_ANDROID_KEY to their respective public RevenueCat SDK keys. Leave unset to preview the membership design without enabling purchases. Both stores need a new native build.

## Protect the AI endpoints

Create a secret RevenueCat v2 API key with only customer_information:customers:read. Add these through Supabase Edge Function Secrets, never in the app or Git.

- RC_PROJECT_ID = proj… from RevenueCat
- RC_PRO_ENTITLEMENT_ID = entl… (internal ID of pro, not its lookup key)
- RC_SECRET_KEY = secret v2 key
- POCHETTE_REQUIRE_PLUS = true

Deploy both functions from the repo using the linked target project.

    supabase functions deploy ai-assistant
    supabase functions deploy ai-advisor

The gate uses the authenticated user ID and checks the active Pro entitlement before cloud inference. The app gates automatic and manual sync for Free. Existing Supabase ledger policies verify account ownership. Database-side subscription enforcement for direct sync API calls requires a separate rollout. With enforcement enabled, an expired or missing entitlement returns 403. Verification failure denies cloud access. Missing or false POCHETTE_REQUIRE_PLUS preserves prelaunch access. Never launch sales with enforcement disabled. Use a staging project for checkout testing. Coordinate production rollout with clients, including web and older releases that do not have checkout.

## Verify release candidates

    npx expo run:android --device
    npx expo run:ios --device

iOS requires macOS and Xcode. Use a signed Play internal track install and license tester for Play checkout, and Sandbox or TestFlight for Apple. Test eligible and returning subscribers, canceling the store sheet, interrupted purchases, restore, switching Pochette accounts, renewal, expiry, refunds and offline use. Verify the same UUID in RevenueCat and Supabase. Confirm both AI APIs require Pro and that subscribers still need to give consent. Verify post-purchase management links. Check provider spend limits, privacy disclosures and subscription terms before production.

## Whish Pay

Contact info@whish.money for merchant onboarding, KYC requirements, settlement currencies, withdrawal terms, fees, sandbox credentials, signed payment verification and recurring billing availability. A personal wallet is not a store payout setup. Whish is not integrated here. Evaluate separate web checkout only where permitted, with server verification, refund handling and account-bound access before launch.

- [Google merchant availability](https://support.google.com/googleplay/android-developer/answer/9306917)
- [Play billing rules](https://support.google.com/googleplay/android-developer/answer/9858738)
- [Apple in-app purchase setup](https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/overview-for-configuring-in-app-purchases/)
- [RevenueCat active entitlements](https://www.revenuecat.com/docs/api-v2/customer/resources)
- [Whish Pay](https://www.whish.money/faq-new)