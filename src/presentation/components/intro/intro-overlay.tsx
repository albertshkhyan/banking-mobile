import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { GradientView, ThemedText } from '../../../shared/ui';
import { IntroMark } from './intro-mark';
import { EASE_OUT_CUBIC, INTRO_LAYOUT, INTRO_TIMING as T } from './intro-timing';

const TITLE = 'SecureBank';
const TAGLINE = 'Banking made simple';
const ON_BRAND = '#FFFFFF';
const noop = () => {};

type IntroOverlayProps = {
  /** True once the first real screen (welcome or tabs) is mounted underneath. */
  ready: boolean;
  /** Called when the background starts to fade and the screen underneath begins to show. */
  onUncover?: () => void;
  /** Called after the overlay has faded out; unmount it then. */
  onDone: () => void;
};

/**
 * Cold-start intro drawn over the navigator while the auth gate decides where to go.
 * The mark is a Lottie from motion/intro; the words are native text timed from its timing spec.
 * It fades out once the intro has played and the destination screen is ready, so the user never
 * sees the spinner or a half-loaded screen. Tapping skips the rest of the intro.
 */
export function IntroOverlay({ ready, onUncover, onDone }: IntroOverlayProps) {
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const [exiting, setExiting] = useState(false);

  const title = useSharedValue(0);
  const tagline = useSharedValue(0);
  const overlay = useSharedValue(1);
  const content = useSharedValue(1);

  const start = useCallback(() => setPlaying(true), []);
  const onFailure = useCallback(() => {
    setFailed(true);
    setPlaying(true);
  }, []);

  // Start even if the Lottie never reports that it loaded.
  useEffect(() => {
    const id = setTimeout(start, T.loadTimeoutMs);
    return () => clearTimeout(id);
  }, [start]);

  // The words follow the mark's clock.
  useEffect(() => {
    if (!playing) return;
    const never = ReduceMotion.Never;
    if (reduced) {
      const fade = { duration: T.reduced.fadeMs, easing: EASE_OUT_CUBIC, reduceMotion: never };
      title.value = withTiming(1, fade);
      tagline.value = withTiming(1, fade);
    } else {
      title.value = withDelay(
        T.title.delayMs,
        withTiming(1, { duration: T.title.durationMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
        never,
      );
      tagline.value = withDelay(
        T.tagline.delayMs,
        withTiming(1, { duration: T.tagline.durationMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
        never,
      );
    }
    const id = setTimeout(() => setEnded(true), reduced ? T.reduced.endMs : T.endMs);
    return () => clearTimeout(id);
  }, [playing, reduced, title, tagline]);

  // Leave when the intro has ended and the destination is ready, or after a maximum wait.
  useEffect(() => {
    if (!ended || exiting) return;
    if (ready) {
      setExiting(true);
      return;
    }
    const id = setTimeout(() => setExiting(true), T.maxWaitAfterEndMs);
    return () => clearTimeout(id);
  }, [ended, ready, exiting]);

  // Exit in two steps: the lockup fades first, then the gradient. The welcome screen draws the same
  // gradient, so the second step is invisible there and the two logos never overlap.
  useEffect(() => {
    if (!exiting) return;
    const never = ReduceMotion.Never;
    const uncover = onUncover ?? noop;
    content.value = withTiming(0, { duration: T.exit.contentMs, easing: EASE_OUT_CUBIC, reduceMotion: never }, () => {
      runOnJS(uncover)();
    });
    overlay.value = withDelay(
      T.exit.contentMs,
      withTiming(0, { duration: T.exit.backgroundMs, easing: EASE_OUT_CUBIC, reduceMotion: never }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
      never,
    );
  }, [exiting, overlay, content, onDone, onUncover]);

  const skip = useCallback(() => {
    title.value = 1;
    tagline.value = 1;
    setEnded(true);
  }, [title, tagline]);

  const rise = reduced ? 0 : T.riseDp;
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.value,
    transform: [{ translateY: (1 - title.value) * rise }],
  }));
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: tagline.value,
    transform: [{ translateY: (1 - tagline.value) * rise }],
  }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.value }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]} pointerEvents={exiting ? 'none' : 'auto'}>
      <StatusBar style="light" />
      <GradientView style={StyleSheet.absoluteFill} />
      <Pressable
        style={styles.center}
        onPress={skip}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${TITLE}. ${TAGLINE}.`}
        accessibilityHint="Double tap to skip the intro"
        testID="intro-overlay"
      >
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.lockup, contentStyle]}
        >
          <IntroMark reduced={reduced} playing={playing} failed={failed} onReady={start} onFailure={onFailure} />
          <Animated.View style={[styles.titleWrap, titleStyle]}>
            <ThemedText type="displayTitle" style={styles.text}>
              {TITLE}
            </ThemedText>
          </Animated.View>
          <Animated.View style={[styles.taglineWrap, taglineStyle]}>
            <ThemedText type="tagline" style={styles.text}>
              {TAGLINE}
            </ThemedText>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockup: {
    alignItems: 'center',
  },
  titleWrap: {
    marginTop: INTRO_LAYOUT.gapBelowTile,
  },
  taglineWrap: {
    marginTop: INTRO_LAYOUT.gapBelowTitle,
  },
  text: {
    color: ON_BRAND,
    textAlign: 'center',
  },
});
