import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useColorScheme } from '../hooks/use-color-scheme';
import { EASE_IN_OUT_SINE, EASE_OUT_CUBIC, MOTION } from './motion-tokens';

const S = MOTION.skeleton;
const NEVER = ReduceMotion.Never;

/**
 * Block colours. `onBrand` sits on the blue header gradient and the balance card; `surface` sits on
 * white (or dark) cards. The highlight is the colour at the middle of the sweeping band.
 */
const TONES = {
  onBrand: { base: 'rgba(255,255,255,0.16)', highlight: 'rgba(255,255,255,0.30)' },
  surface: {
    light: { base: '#E9EDF3', highlight: 'rgba(255,255,255,0.75)' },
    dark: { base: '#2B3544', highlight: 'rgba(255,255,255,0.08)' },
  },
} as const;

export type SkeletonTone = 'onBrand' | 'surface';

type Clock = { clock: SharedValue<number>; reduced: boolean };
const SkeletonClock = createContext<Clock | null>(null);

export type SkeletonGroupProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** What screen readers announce in place of the blocks. */
  label?: string;
};

/**
 * One clock for every block inside, so a single band sweeps the whole screen: 1.1 s across
 * (easeInOutSine), a 400 ms rest, repeat. The band leans, so each block catches it at the moment
 * the diagonal reaches it. With Reduce Motion on there is no band; the blocks breathe instead.
 * Screen readers hear one "Loading" element, not the blocks.
 */
export function SkeletonGroup({ children, style, label = 'Loading' }: SkeletonGroupProps) {
  const reduced = useReducedMotion();
  const clock = useSharedValue(0);

  useEffect(() => {
    clock.value = 0;
    if (reduced) {
      clock.value = withRepeat(
        withTiming(1, { duration: S.reducedPulseMs, easing: EASE_IN_OUT_SINE, reduceMotion: NEVER }),
        -1,
        true,
        undefined,
        NEVER,
      );
    } else {
      clock.value = withRepeat(
        withSequence(
          NEVER,
          withTiming(1, { duration: S.sweepMs, easing: EASE_IN_OUT_SINE, reduceMotion: NEVER }),
          withDelay(S.restMs, withTiming(0, { duration: 0, reduceMotion: NEVER }), NEVER),
        ),
        -1,
        false,
        undefined,
        NEVER,
      );
    }
    return () => cancelAnimation(clock);
  }, [reduced, clock]);

  return (
    <View
      style={style}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <SkeletonClock.Provider value={{ clock, reduced }}>{children}</SkeletonClock.Provider>
    </View>
  );
}

export type SkeletonBlockProps = {
  tone?: SkeletonTone;
  width: DimensionValue;
  height: number;
  /** Defaults to half the height: a pill. */
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

/** Transparent version of an rgba() or #rrggbb colour, so gradients fade without going grey. */
function clear(color: string): string {
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),/.exec(color);
  if (rgba) return `rgba(${rgba[1]},${rgba[2]},${rgba[3]},0)`;
  return `${color.slice(0, 7)}00`;
}

/**
 * A placeholder shape. Inside a SkeletonGroup the shared band passes over it; the block measures
 * where it sits in the window so its slice of the band lines up with its neighbours'.
 */
export function SkeletonBlock({ tone = 'surface', width, height, radius, style }: SkeletonBlockProps) {
  const ctx = useContext(SkeletonClock);
  const scheme = useColorScheme() ?? 'light';
  const { width: screenW, height: screenH } = useWindowDimensions();
  const ref = useRef<View>(null);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);

  const colors = tone === 'onBrand' ? TONES.onBrand : TONES.surface[scheme];
  const clock = ctx?.clock;
  const reduced = ctx?.reduced ?? false;

  const band = S.bandDp;
  const c0 = -band / 2 - S.tilt * screenH;
  const c1 = screenW + band / 2;

  const bandStyle = useAnimatedStyle(() => {
    const t = clock ? clock.value : 0;
    const c = c0 + (c1 - c0) * t;
    return { transform: [{ translateX: c + S.tilt * (originY.value + height / 2) - originX.value - band / 2 }] };
  });

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: reduced && clock ? 1 - (1 - S.reducedMinOpacity) * clock.value : 1,
  }));

  const onLayout = () => {
    ref.current?.measureInWindow((x, y) => {
      originX.value = x;
      originY.value = y;
    });
  };

  return (
    <Animated.View
      ref={ref}
      onLayout={onLayout}
      style={[
        { width, height, borderRadius: radius ?? height / 2, backgroundColor: colors.base, overflow: 'hidden' },
        style,
        pulseStyle,
      ]}
    >
      {clock && !reduced ? (
        <Animated.View style={[styles.band, { width: band }, bandStyle]}>
          <LinearGradient
            colors={[clear(colors.highlight), colors.highlight, clear(colors.highlight)]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export type SkeletonHandoffProps = {
  /** True while loading. When it turns false the skeleton fades out over the content, then unmounts. */
  visible: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Lays the skeleton over the screen and hands off to the real content: the content mounts
 * underneath while the skeleton fades out over 200 ms (easeOutCubic), so nothing jumps.
 */
export function SkeletonHandoff({ visible, children, style }: SkeletonHandoffProps) {
  const [mounted, setMounted] = useState(visible);
  const opacity = useSharedValue(visible ? 1 : 0);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      cancelAnimation(opacity);
      opacity.value = 1;
      return;
    }
    opacity.value = withTiming(
      0,
      { duration: S.outMs, easing: EASE_OUT_CUBIC, reduceMotion: NEVER },
      (finished) => {
        if (finished) runOnJS(setMounted)(false);
      },
    );
  }, [visible, opacity]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!mounted) return null;
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, style, fadeStyle]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
