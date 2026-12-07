const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

const { transformer, resolver } = config;

/**
 * Bundle exactly one copy of three.js. @react-three/fiber's native entry is CommonJS, so its
 * `require('three')` would resolve to three.cjs next to the ES module build our code imports:
 * two copies, R3F's loader patches landing on the wrong one, and three.cjs calling
 * process.emitWarning, which Hermes doesn't have.
 */
const THREE_ENTRY = path.resolve(__dirname, 'node_modules/three/build/three.module.js');

config.transformer = {
  ...transformer,
  babelTransformerPath: require.resolve('react-native-svg-transformer/expo'),
};
config.resolver = {
  ...resolver,
  // glb: 3D models loaded by three.js (see src/presentation/components/cards/card-3d)
  assetExts: [...resolver.assetExts.filter((ext) => ext !== 'svg'), 'glb'],
  sourceExts: [...resolver.sourceExts, 'svg'],
  resolveRequest: (context, moduleName, platform) =>
    moduleName === 'three'
      ? { type: 'sourceFile', filePath: THREE_ENTRY }
      : context.resolveRequest(context, moduleName, platform),
};

module.exports = config;
