/**
 * Element motion tokens: the small moves every screen shares.
 *
 * Source of truth: motion/elements (motion-graphics-mcp project), built by setupElements() in
 * motion/scripts/build.mjs. Its timing spec is motion/elements/exports/timing-spec/main.timing.json.
 * Change a number there first, rebuild, then update it here.
 *
 * | Motion  | Spec                                                         | Used by            |
 * | ------- | ------------------------------------------------------------ | ------------------ |
 * | Reveal  | rise 16 dp + fade, 420 ms easeOutCubic, 60 ms stagger        | Reveal             |
 * | Press   | scale 0.97 in 90 ms easeOutQuad; spring back 300 ms          | PressableScale     |
 * | Toggle  | 300 ms spring, thumb stretches 4 dp mid-travel, colour follows | CardStatusToggle |
 * | Value   | mask out 150 ms; amount rises 6 dp, digits roll up over 700 ms | BalanceCard      |
 * | Ticker  | changed digits roll 600 ms easeOutCubic, 40 ms apart from the right; tint 150 / 600 / 400 ms | RollingNumber, BalanceCard |
 * | Confirm | check pops 250 ms easeOutBack, holds 1.2 s, returns 200 ms   | CopyNumberCard     |
 * | Skeleton | band sweeps 1.1 s easeInOutSine, rests 400 ms; fades out 200 ms when data arrives | SkeletonGroup, SkeletonBlock |
 *
 * The ticker's source is its own project, motion/balance-ticker (PROJECTS['balance-ticker'] in
 * build.mjs); the skeleton's is motion/skeleton (PROJECTS.skeleton).
 *
 * The design draws overshoot with easeOutBack; the code uses springs (duration + damping ratio)
 * for the same moves, so an interrupted press or toggle carries its velocity instead of jumping.
 */
import { Easing } from 'react-native-reanimated';

/** cubic-bezier(0.33, 1, 0.68, 1), as the timing spec maps easeOutCubic. */
export const EASE_OUT_CUBIC = Easing.bezier(0.33, 1, 0.68, 1);
/** cubic-bezier(0.32, 0, 0.67, 0): easeInCubic, for things leaving. */
export const EASE_IN_CUBIC = Easing.bezier(0.32, 0, 0.67, 0);
/** cubic-bezier(0.5, 1, 0.89, 1): easeOutQuad, for the quick press-in. */
export const EASE_OUT_QUAD = Easing.bezier(0.5, 1, 0.89, 1);
/** cubic-bezier(0.34, 1.56, 0.64, 1): easeOutBack, a small overshoot for confirmations. */
export const EASE_OUT_BACK = Easing.bezier(0.34, 1.56, 0.64, 1);
/** cubic-bezier(0.37, 0, 0.63, 1): easeInOutSine, for the skeleton's sweeping band. */
export const EASE_IN_OUT_SINE = Easing.bezier(0.37, 0, 0.63, 1);

export const MOTION = {
  reveal: {
    durationMs: 420,
    riseDp: 16,
    staggerMs: 60,
    /** Items past this index share the last delay, so long lists don't trickle in. */
    maxSteps: 8,
    /** With Reduce Motion on: a plain fade, no rise, no stagger. */
    reducedMs: 200,
  },
  press: {
    inMs: 90,
    scale: 0.97,
    release: { duration: 300, dampingRatio: 0.6 },
  },
  toggle: {
    spring: { duration: 300, dampingRatio: 0.75 },
    stretchDp: 4,
  },
  value: {
    maskOutMs: 150,
    fadeInMs: 250,
    countMs: 700,
    riseDp: 6,
    /** Delay between masked dots when they come back. */
    dotStaggerMs: 30,
  },
  confirm: {
    popMs: 250,
    holdMs: 1200,
    backMs: 200,
  },
  ticker: {
    rollMs: 600,
    /** Between changed digit columns, rightmost first. */
    staggerMs: 40,
    /** The amount tints green (up) or red (down): in, held, back to white. */
    tintInMs: 150,
    tintHoldMs: 600,
    tintOutMs: 400,
  },
  skeleton: {
    /** The highlight band crosses the whole screen, then rests before the next pass. */
    sweepMs: 1100,
    restMs: 400,
    bandDp: 140,
    /** The band leans: its x shifts by this many dp per dp down the screen. */
    tilt: 0.35,
    /** When the data arrives, the skeleton fades out over the real content. */
    outMs: 200,
    /** With Reduce Motion on: no band; the blocks breathe between full and this opacity. */
    reducedMinOpacity: 0.55,
    reducedPulseMs: 900,
  },
} as const;
