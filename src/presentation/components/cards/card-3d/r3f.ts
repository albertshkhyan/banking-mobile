/**
 * React Three Fiber entry for web (renders into a DOM canvas).
 * Platform twin: r3f.native.ts. Import R3F from here, never from '@react-three/fiber' directly.
 */
import { Asset } from 'expo-asset';

export { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
export type { GLProps } from '@react-three/fiber';

/** On web, three's loaders need a URL for the bundled asset. */
export function toLoaderUrl(assetModule: number): string {
  return Asset.fromModule(assetModule).uri;
}
