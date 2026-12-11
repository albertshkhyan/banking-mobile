import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Image, type ImageRef } from 'expo-image';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEntrancesOpen } from '../../../../shared/motion';
import { HAND_PULL } from './hand-pull-data';

/**
 * Home's first entrance: a hand comes out of the top opening, grips the dashboard's surface,
 * pulls the content up into place and lets go.
 *
 * One timeline (`t`, 0 → 1250 ms, linear) drives everything: the hand, its shadow and the folds
 * step through sprite atlases rendered in Blender (motion/blender/hand_pull.py), and the real
 * content's offset follows the same pull curve the cloth was simulated with. Beats:
 *
 * | ms         | what happens                                       |
 * | ---------- | -------------------------------------------------- |
 * | 0–320      | the hand reaches down; content waits 110 dp low     |
 * | 320–500    | fingers grip, folds gather; content holds          |
 * | 500–950    | the hand pulls; content rises with the surface      |
 * | 950–1250   | release: the hand withdraws, folds relax, content settles |
 *
 * It plays once per app session, on Home's first focused entry, once the content has laid out
 * and the atlases are decoded. Leaving mid-way stops it and leaves Home at rest. With Reduce
 * Motion on, Home shows at rest straight away (the setting is read at launch, as everywhere else
 * in the app). The layers take no touches and are hidden from accessibility; the tab bar is
 * outside this screen and never moves.
 */

const HAND = require('../../../../../assets/motion/hand-pull/hand.webp');
const SHADOW = require('../../../../../assets/motion/hand-pull/shadow.webp');
const FOLDS = require('../../../../../assets/motion/hand-pull/folds.webp');

const DURATION = HAND_PULL.durationMs;
const FPS = HAND_PULL.fps;
/** If the atlases are not ready this long after Home is ready, skip the hand and just settle. */
const ASSET_TIMEOUT_MS = 1200;
const FALLBACK_MS = 320;

// Dynamic Island devices have a top inset of 59 dp or more; notched and older iPhones 50 or less.
const ISLAND_MIN_INSET = 55;
// The island's centre line, from the top of the screen (11 dp down, 37 dp tall).
const ISLAND_CENTRE_Y = 11 + 37 / 2;

let playedThisSession = false;

type Phase = 'pending' | 'playing' | 'done';

type Atlases = { hand: ImageRef; shadow: ImageRef; folds: ImageRef };

export type Opening = {
  /** Where the hand comes out, in screen dp. */
  x: number;
  y: number;
  /** True when the opening is the Dynamic Island; otherwise it is the top of the app's content. */
  island: boolean;
};

export function useOpening(): Opening {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const island = Platform.OS === 'ios' && insets.top >= ISLAND_MIN_INSET;
  return { x: width / 2, y: island ? ISLAND_CENTRE_Y : insets.top, island };
}

/** Linear interpolation over evenly spaced samples. */
function sample(values: readonly number[], position: number): number {
  'worklet';
  const last = values.length - 1;
  if (position <= 0) return values[0];
  if (position >= last) return values[last];
  const i = Math.floor(position);
  const f = position - i;
  return values[i] + (values[i + 1] - values[i]) * f;
}

const CONTENT = HAND_PULL.contentOffsetDp;
const TRACK_X = HAND_PULL.hand.track.map((p) => p[0]);
const TRACK_Y = HAND_PULL.hand.track.map((p) => p[1]);

export type HandPullEntrance = {
  /** Home is still to play its entrance: hold Reveals finished and the content low. */
  active: boolean;
  /** How far down the content waits before the pull (0 once done): for a loading skeleton to match. */
  holdOffsetDp: number;
  /** Put on the view that wraps all of Home's scrolling content. */
  contentStyle: ViewStyle;
  onContentLayout: (e: LayoutChangeEvent) => void;
  /** The animated layers, to render above the content (null once done). */
  overlay: ReactNode;
  /** Fills the gap the lowered content leaves at the top (null once done). */
  backdrop: ReactNode;
};

export function useHandPullEntrance(contentReady: boolean, surfaceColor: string): HandPullEntrance {
  const reduced = useReducedMotion();
  const gateOpen = useEntrancesOpen();
  const focused = useIsFocused();
  const opening = useOpening();

  const [phase, setPhase] = useState<Phase>(() =>
    playedThisSession || reduced ? 'done' : 'pending',
  );
  const [atlases, setAtlases] = useState<Atlases | null>(null);
  const [laidOut, setLaidOut] = useState(false);
  const t = useSharedValue(0);
  const resting = useSharedValue(phase === 'done' ? 1 : 0);
  const fallback = useSharedValue(0);
  const atlasesRef = useRef<Atlases | null>(null);
  // Read by the atlas load, which can resolve after the entrance has already ended.
  const doneRef = useRef(phase === 'done');

  const finish = useCallback(() => {
    playedThisSession = true;
    doneRef.current = true;
    resting.value = 1;
    setPhase('done');
  }, [resting]);

  // Decode the atlases off the JS thread while Home loads its data.
  useEffect(() => {
    if (phase === 'done') return;
    let alive = true;
    Promise.all([Image.loadAsync(HAND), Image.loadAsync(SHADOW), Image.loadAsync(FOLDS)])
      .then(([hand, shadow, folds]) => {
        const loaded = { hand, shadow, folds };
        // Too late to be drawn (Home left, the fallback ran or Home unmounted): free them now.
        if (!alive || doneRef.current) {
          Object.values(loaded).forEach((ref) => ref.release());
          return;
        }
        atlasesRef.current = loaded;
        setAtlases(loaded);
      })
      .catch(() => {
        // Without the atlases Home simply settles (see the timeout below).
      });
    return () => {
      alive = false;
    };
    // Load once, when Home first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Free the decoded atlases (about 43 MB) once the entrance is over.
  useEffect(() => {
    if (phase !== 'done' || !atlasesRef.current) return;
    const refs = atlasesRef.current;
    atlasesRef.current = null;
    setAtlases(null);
    // Let the overlay unmount before releasing what it draws. Not cancelled on unmount, so the
    // release still happens if Home goes away in the same tick.
    setTimeout(() => Object.values(refs).forEach((ref) => ref.release()), 0);
  }, [phase]);

  // Home unmounted before the entrance ended (sign-out, session expiry): free them with it.
  useEffect(
    () => () => {
      const refs = atlasesRef.current;
      atlasesRef.current = null;
      if (refs) setTimeout(() => Object.values(refs).forEach((ref) => ref.release()), 0);
    },
    [],
  );

  const canStart = phase === 'pending' && contentReady && laidOut && focused && gateOpen;

  // Start on the first focused entry, once the content has laid out and the atlases are ready.
  useEffect(() => {
    if (!canStart || !atlases) return;
    playedThisSession = true;
    setPhase('playing');
    t.value = 0;
    t.value = withTiming(DURATION, { duration: DURATION, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(finish)();
    });
  }, [canStart, atlases, t, finish]);

  // Atlases late or missing: skip the hand, ease the content up and carry on.
  useEffect(() => {
    if (!canStart || atlases) return;
    const id = setTimeout(() => {
      playedThisSession = true;
      setPhase('playing');
      fallback.value = withTiming(1, { duration: FALLBACK_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(finish)();
      });
    }, ASSET_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [canStart, atlases, fallback, finish]);

  // Leaving once Home has been on screen, whether the entrance is under way or still waiting to
  // start: stop it and leave Home at rest, so coming back finds it ready to use.
  const shown = useRef(false);
  useEffect(() => {
    if (focused && contentReady) shown.current = true;
  }, [focused, contentReady]);
  useEffect(() => {
    if (!focused && shown.current && phase !== 'done') {
      cancelAnimation(t);
      cancelAnimation(fallback);
      finish();
    }
  }, [focused, phase, t, fallback, finish]);

  const contentStyle = useAnimatedStyle(() => {
    if (resting.value === 1) return { transform: [{ translateY: 0 }] };
    if (fallback.value > 0) return { transform: [{ translateY: HAND_PULL.pullDp * (1 - fallback.value) }] };
    return { transform: [{ translateY: sample(CONTENT, (t.value * HAND_PULL.contentFps) / 1000) }] };
  });

  const onContentLayout = useCallback(() => setLaidOut(true), []);

  const showLayers = phase !== 'done';
  return {
    active: phase !== 'done',
    holdOffsetDp: phase === 'done' ? 0 : HAND_PULL.pullDp,
    contentStyle,
    onContentLayout,
    backdrop: showLayers ? <Backdrop color={surfaceColor} /> : null,
    overlay:
      showLayers && atlases ? <HandPullLayers t={t} atlases={atlases} opening={opening} /> : null,
  };
}

const HIDDEN = {
  pointerEvents: 'none' as const,
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
  'aria-hidden': true,
};

function Backdrop({ color }: { color: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      {...HIDDEN}
      style={[styles.backdrop, { height: insets.top + HAND_PULL.pullDp + 48, backgroundColor: color }]}
    />
  );
}

type LayersProps = { t: SharedValue<number>; atlases: Atlases; opening: Opening };

/**
 * Folds over the content, then the shadow and the hand, both clipped at the opening so the hand
 * comes out from behind it. The Blender frame is placed with its opening on `opening`.
 */
function HandPullLayers({ t, atlases, opening }: LayersProps) {
  const F = HAND_PULL.frame;
  const frameLeft = opening.x - F.openingX;
  const frameTop = opening.y - F.openingY;

  // Frame position on the 30 fps timeline.
  const frameAt = (ms: number) => {
    'worklet';
    return (ms * FPS) / 1000;
  };

  const handIndex = useAnimatedStyle(() => spriteOffset(HAND_PULL.hand, Math.round(frameAt(t.value)) - HAND_PULL.hand.firstFrame));
  const shadowIndex = useAnimatedStyle(() =>
    spriteOffset(HAND_PULL.shadow, Math.round(frameAt(t.value)) - HAND_PULL.shadow.firstFrame),
  );
  // The hand window glides along the wrist's track at display rate.
  const handWindow = useAnimatedStyle(() => {
    const p = frameAt(t.value) - HAND_PULL.hand.firstFrame;
    const i = Math.round(p);
    return {
      opacity: i >= 0 && i < HAND_PULL.hand.count ? 1 : 0,
      transform: [
        { translateX: frameLeft + sample(TRACK_X, p) },
        { translateY: frameTop - opening.y + sample(TRACK_Y, p) },
      ],
    };
  });
  const shadowWindow = useAnimatedStyle(() => {
    const p = frameAt(t.value) - HAND_PULL.shadow.firstFrame;
    const i = Math.round(p);
    return {
      opacity: i >= 0 && i < HAND_PULL.shadow.count ? 1 : 0,
      transform: [
        { translateX: frameLeft + sample(TRACK_X, p) + HAND_PULL.shadow.offset.x },
        { translateY: frameTop - opening.y + sample(TRACK_Y, p) + HAND_PULL.shadow.offset.y },
      ],
    };
  });

  // Folds step at the render's 30 fps, like the hand. (Cross-fading two translucent frames is not
  // a blend: at the midpoint their combined coverage drops, so the folds would pulse lighter on
  // every frame.)
  const foldsIndex = useAnimatedStyle(() => {
    const i = Math.round(frameAt(t.value)) - HAND_PULL.folds.firstFrame;
    const visible = i >= 0 && i < HAND_PULL.folds.count;
    return { ...spriteOffset(HAND_PULL.folds, i), opacity: visible ? 1 : 0 };
  });

  return (
    <View {...HIDDEN} style={StyleSheet.absoluteFill}>
      <View style={[styles.frame, { left: frameLeft, top: frameTop, width: F.width, height: F.height }]}>
        <Sprite atlas={HAND_PULL.folds} source={atlases.folds} offsetStyle={foldsIndex} />
      </View>
      <View style={[styles.clip, { top: opening.y }]}>
        <Animated.View style={[styles.window, shadowWindow]}>
          <Sprite atlas={HAND_PULL.shadow} source={atlases.shadow} offsetStyle={shadowIndex} />
        </Animated.View>
        <Animated.View style={[styles.window, handWindow]}>
          <Sprite atlas={HAND_PULL.hand} source={atlases.hand} offsetStyle={handIndex} />
        </Animated.View>
      </View>
    </View>
  );
}

type AtlasInfo = {
  readonly width: number;
  readonly height: number;
  readonly columns: number;
  readonly count: number;
  readonly pxPerDp: number;
  readonly cell: { readonly width: number; readonly height: number };
  /** Cell pitch in the atlas: the cell plus a transparent gutter. */
  readonly stride: { readonly x: number; readonly y: number };
};

/** Moves the atlas so cell `index` shows through its window. */
function spriteOffset(atlas: AtlasInfo, index: number) {
  'worklet';
  const i = Math.min(Math.max(index, 0), atlas.count - 1);
  const col = i % atlas.columns;
  const row = Math.floor(i / atlas.columns);
  return { transform: [{ translateX: -col * atlas.stride.x }, { translateY: -row * atlas.stride.y }] };
}

function Sprite({
  atlas,
  source,
  offsetStyle,
}: {
  atlas: AtlasInfo;
  source: ImageRef;
  offsetStyle: ViewStyle;
}) {
  const size = { width: atlas.width / atlas.pxPerDp, height: atlas.height / atlas.pxPerDp };
  return (
    <View style={[styles.cell, { width: atlas.cell.width, height: atlas.cell.height }]}>
      <Animated.View style={[size, offsetStyle]}>
        <Image source={source} style={size} contentFit="fill" transition={0} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0 },
  frame: { position: 'absolute' },
  clip: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  window: { position: 'absolute', left: 0, top: 0 },
  cell: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
});
