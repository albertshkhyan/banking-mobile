import { useCallback, useEffect, useRef } from 'react';
import {
  runOnJS,
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useSharedValue,
} from 'react-native-reanimated';

import type { CardMotion } from './card-motion';

/** Share of the phone's turn the card answers with: it partly holds still, like an object behind glass. */
const GAIN = 0.6;
/** Largest tilt either way (radians, about 7°), so the card stays under its eye button. */
const MAX_TILT = 0.12;
/** The tilt drifts back to zero with this time constant (s) once the phone stops turning. */
const RECENTER_SECONDS = 0.9;
/** Changes smaller than this (radians, under a pixel at the card's edge) don't render a frame. */
const DEADBAND = 0.002;
/** Integration step for the first reading, and the longest step after a gap. */
const FIRST_DT = 1 / 60;
const MAX_DT = 0.1;

/**
 * Turns the card slightly as the phone turns, so the studio reflections slide across it. Reads the
 * gyroscope on the UI thread and integrates the rotation rate with a slow leak back to zero: only
 * recent turning counts, whatever angle the phone is held at, and once the phone is still the card
 * settles and stops rendering. iOS and Android report rates with the same axes and signs.
 *
 * Mount it only while the effect should run (screen focused, Reduce Motion off): mounting starts the
 * sensor and unmounting stops it.
 */
export function DeviceTilt({ motion }: { motion: CardMotion }) {
  const gyro = useAnimatedSensor(SensorType.GYROSCOPE, { interval: 'auto' });
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const sentX = useSharedValue(0);
  const sentY = useSharedValue(0);
  const lastAt = useSharedValue(0);

  // runOnJS calls arrive after the UI thread queued them; one can land after unmount, when it would
  // leave the card tilted with nothing left to settle it. Drop those.
  const mounted = useRef(true);
  const apply = useCallback(
    (x: number, y: number) => {
      if (mounted.current) motion.setDeviceTilt(x, y);
    },
    [motion],
  );

  useAnimatedReaction(
    () => gyro.sensor.value,
    (rate) => {
      const now = Date.now();
      const dt = lastAt.value > 0 ? Math.min((now - lastAt.value) / 1000, MAX_DT) : FIRST_DT;
      lastAt.value = now;
      const leak = Math.exp(-dt / RECENTER_SECONDS);
      // Turning the phone about its vertical axis (y) turns the card the other way about its own,
      // as if it stayed put while the phone moved; the same for tipping it (x).
      let x = Math.max(-MAX_TILT, Math.min(MAX_TILT, (tiltX.value - rate.x * dt * GAIN) * leak));
      let y = Math.max(-MAX_TILT, Math.min(MAX_TILT, (tiltY.value - rate.y * dt * GAIN) * leak));
      if (Math.abs(x) < DEADBAND / 2) x = 0;
      if (Math.abs(y) < DEADBAND / 2) y = 0;
      tiltX.value = x;
      tiltY.value = y;
      const moved = Math.abs(x - sentX.value) >= DEADBAND || Math.abs(y - sentY.value) >= DEADBAND;
      const settled = x === 0 && y === 0 && (sentX.value !== 0 || sentY.value !== 0);
      if (moved || settled) {
        sentX.value = x;
        sentY.value = y;
        runOnJS(apply)(x, y);
      }
    },
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      motion.setDeviceTilt(0, 0);
    };
  }, [motion]);
  return null;
}
