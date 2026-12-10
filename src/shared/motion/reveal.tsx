import { useEffect } from 'react';
import type { ViewProps } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { useEntrancesOpen, useEntrancesSkipped } from './entrance-gate';
import { EASE_OUT_CUBIC, MOTION } from './motion-tokens';

const R = MOTION.reveal;

export type RevealProps = ViewProps & {
  /** Position in the screen's entrance order; each step starts 60 ms after the previous one. */
  index?: number;
};

/**
 * Entrance for a block of content: rises 16 dp and fades in once, when it first mounts (or when
 * the entrance gate opens). With Reduce Motion on it only fades, quickly, with no stagger. Under
 * SkipEntrances it mounts finished.
 */
export function Reveal({ index = 0, style, children, ...rest }: RevealProps) {
  const open = useEntrancesOpen();
  const reduced = useReducedMotion();
  const skipped = useEntrancesSkipped();
  const progress = useSharedValue(skipped ? 1 : 0);

  useEffect(() => {
    if (!open || skipped) return;
    const never = ReduceMotion.Never;
    if (reduced) {
      progress.value = withTiming(1, { duration: R.reducedMs, easing: EASE_OUT_CUBIC, reduceMotion: never });
      return;
    }
    const delay = Math.min(Math.max(index, 0), R.maxSteps) * R.staggerMs;
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: R.durationMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
      never,
    );
  }, [open, skipped, reduced, index, progress]);

  const rise = reduced ? 0 : R.riseDp;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * rise }],
  }));

  return (
    <Animated.View style={[style, animatedStyle]} {...rest}>
      {children}
    </Animated.View>
  );
}
