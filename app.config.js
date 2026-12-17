/**
 * Extends static app.json with an optional web-only baseUrl (e.g. /app) when
 * exporting the web app alongside the root landing page. Native builds leave
 * EXPO_WEB_BASE_URL unset so app.json is returned unchanged.
 */
module.exports = ({ config }) => {
  const webBaseUrl = process.env.EXPO_WEB_BASE_URL?.trim();
  if (!webBaseUrl) {
    return config;
  }
  return {
    ...config,
    experiments: {
      ...config.experiments,
      baseUrl: webBaseUrl,
    },
  };
};
