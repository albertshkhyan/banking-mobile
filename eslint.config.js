// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // React Three Fiber JSX elements (<mesh>, <group>, …) take three.js props the DOM rule doesn't know.
    files: [
      'src/presentation/components/cards/card-3d/**/*.tsx',
      'src/presentation/components/cards/card-carousel-3d/**/*.tsx',
    ],
    rules: { 'react/no-unknown-property': 'off' },
  },
]);
