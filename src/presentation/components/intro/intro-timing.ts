/**
 * Intro timing, in milliseconds from the start of the mark animation.
 *
 * Source of truth: motion/intro (motion-graphics-mcp project). The numbers come from its timing
 * spec, motion/intro/exports/timing-spec/main.timing.json, and from INTRO in
 * motion/scripts/build.mjs, which built the design. The bank mark itself is the Lottie file
 * assets/lottie/intro-mark.json exported from the same project; only the words are timed here.
 *
 * | Track          | Spec                                                        | Key in INTRO_TIMING |
 * | -------------- | ----------------------------------------------------------- | ------------------- |
 * | Mark           | Lottie, 1.6 s: tile, ripple, base, columns, roof, pulse at 1.15 s | markMs        |
 * | Title          | rises 12 dp and fades in, 1.05 → 1.55 s, easeOutCubic       | title, riseDp       |
 * | Tagline        | same move, 1.30 → 1.80 s                                    | tagline             |
 * | Hold           | the full lockup stays until 2.2 s                           | endMs               |
 * | Reduced motion | mark fades in over 0.3 s (intro-mark-reduced.json), words fade with it, no rise | reduced |
 * | Exit           | not in the design: lockup fades 180 ms, then the gradient 220 ms | exit           |
 */
/** easeOutCubic, shared with the element motions: cubic-bezier(0.33, 1, 0.68, 1). */
export { EASE_OUT_CUBIC } from '../../../shared/motion';

export const INTRO_TIMING = {
  markMs: 1600,
  title: { delayMs: 1050, durationMs: 500 },
  tagline: { delayMs: 1300, durationMs: 500 },
  /** Distance the words rise while fading in (dp). */
  riseDp: 12,
  endMs: 2200,
  /** Exit once the intro has ended and the first screen is ready: lockup first, then background. */
  exit: { contentMs: 180, backgroundMs: 220 },
  /** If the first screen still isn't ready this long after the end, reveal whatever is there. */
  maxWaitAfterEndMs: 4000,
  /** If the Lottie hasn't reported loaded by then, start the timeline anyway. */
  loadTimeoutMs: 800,
  reduced: { fadeMs: 300, endMs: 900 },
} as const;

/** Layout of the lockup (dp), matching the welcome screen's hero. */
export const INTRO_LAYOUT = {
  tile: 88,
  /** The Lottie canvas is 160 dp square with the tile centred, so it overhangs the tile by 36 dp. */
  lottie: 160,
  gapBelowTile: 16,
  gapBelowTitle: 12,
} as const;
