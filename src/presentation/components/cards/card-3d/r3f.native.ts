/**
 * React Three Fiber entry for iOS/Android (renders through expo-gl).
 * Platform twin: r3f.ts (web). Import R3F from here, never from '@react-three/fiber' directly.
 */
import './native-polyfills';

export { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native';
export type { GLProps } from '@react-three/fiber/native';

/** On native, R3F patches three's loaders to accept Metro asset modules (`require('x.glb')`) directly. */
export function toLoaderUrl(assetModule: number): string {
  return assetModule as unknown as string;
}
