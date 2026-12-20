const { getSentryExpoConfig } = require('@sentry/react-native/metro');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getSentryExpoConfig(__dirname);

if (process.env.POCHETTE_CLOUDFLARE_ASSETS === '1') {
  config.transformer.assetPlugins = [
    ...(config.transformer.assetPlugins ?? []),
    require.resolve('./scripts/cloudflare-expo-assets.cjs'),
  ];
}

module.exports = config;
