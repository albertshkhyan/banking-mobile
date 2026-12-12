/**
 * Extends app.json. EXPO_BASE_URL serves the web export from a sub-path (GitHub Pages:
 * /banking-mobile/app), set by scripts/build-web-demo.mjs. Expo only applies baseUrl to
 * production web exports, so development and native builds are unchanged.
 */
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_BASE_URL;
  if (!baseUrl) return config;
  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
