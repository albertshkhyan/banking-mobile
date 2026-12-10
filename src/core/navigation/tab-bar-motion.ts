/**
 * Motion constants and geometry for the floating bottom tab bar.
 *
 * Source of truth: motion/bottom-nav-notch (motion-graphics-mcp project). The numbers below come
 * from its timing spec, motion/bottom-nav-notch/exports/timing-spec/main.timing.json, scaled from
 * the 1080 px design canvas to dp (design unit u = 2 px ≈ 0.72 dp at 390 dp wide):
 *
 * | Track                      | Spec                                          | Here                     |
 * | -------------------------- | --------------------------------------------- | ------------------------ |
 * | notch + bubble x           | 450 ms, easeInOutBack (overshoot ~9%)         | spring, 450 ms, ζ = 0.68 |
 * | bubble y dip (arc)         | +26u at mid-travel, easeInOutSine → easeOutBack | DIP · sin(π·p)          |
 * | bubble squash & stretch    | [1.12, 0.86] at mid-travel                    | STRETCH_X / SQUASH_Y     |
 * | inactive icon fade out     | 0 → 50 % of travel, easeOutCubic              | progress 0 → 0.5         |
 * | inactive icon fade in      | 30 % → 100 %, easeOutCubic                    | progress 0.3 → 1         |
 * | active icon fade out       | 0 → 40 %, easeOutCubic                        | progress 0 → 0.4         |
 * | active icon fade in        | 45 % → 100 %, easeOutCubic                    | progress 0.45 → 1        |
 *
 * One shared `progress` value drives every track, so the notch, the bubble and the icons can never
 * drift apart, and an interrupted transition simply restarts from the current fractional position.
 * The spring replaces the bezier so that overshoot stays physical when a tab press lands mid-flight.
 */
import {
  Extrapolation,
  interpolate,
  ReduceMotion,
  type WithSpringConfig,
} from 'react-native-reanimated';

export const TAB_BAR = {
  /** Height of the pill (dp). */
  height: 64,
  /** Corner radius of the pill. */
  radius: 20,
  /** Horizontal margin between the pill and the screen edge. */
  marginH: 12,
  /** Space between the pill and the bottom safe-area inset. */
  marginBottom: 8,
  /** Diameter of the floating active bubble. */
  bubble: 56,
  /** Radius of the notch cut into the pill (bubble radius + gap). */
  notchRadius: 36,
  /** How far the notch's shoulders extend past its radius on each side. */
  notchLead: 12,
  /** Depth of the notch below the pill's top edge. */
  notchDepth: 32,
  /** Bubble centre sits this far above the pill's top edge at rest. */
  bubbleLift: 4,
  /** Icon size passed to tabBarIcon. */
  iconSize: 24,
} as const;

export const MOTION = {
  /** Travel duration from the timing spec (ms). */
  travelMs: 450,
  /** Damping ratio: ~6 % overshoot, close to the spec's easeInOutBack without its anticipation. */
  dampingRatio: 0.68,
  /** Bubble dip below its rest position at mid-travel (dp). 26u on the design canvas. */
  dip: 18,
  /** Stretch along the travel axis at peak speed. */
  stretchX: 0.12,
  /** Squash across the travel axis at peak speed. */
  squashY: 0.14,
  /** Progress windows for the icon cross-fades (fractions of travel). */
  inactiveOut: [0, 0.5] as const,
  inactiveIn: [0.3, 1] as const,
  activeOut: [0, 0.4] as const,
  activeIn: [0.45, 1] as const,
  labelIn: [0.6, 1] as const,
} as const;

/**
 * Spring that drives `progress` 0 → 1. `ReduceMotion.System` makes the spring finish instantly when
 * the OS "reduce motion" setting is on, which snaps every derived track in the same frame.
 */
export const TRAVEL_SPRING: WithSpringConfig = {
  duration: MOTION.travelMs,
  dampingRatio: MOTION.dampingRatio,
  reduceMotion: ReduceMotion.System,
};

/**
 * Each tab's icon opacities at the start of the current transition. From rest that is the active
 * tab's bubble icon shown and every other tab's bar icon shown; when a press interrupts a
 * transition it is wherever the icons were, so the cross-fades carry on without a jump.
 */
export type IconFadeStart = {
  /** Opacity of each tab's icon in the bubble. */
  active: readonly number[];
  /** Opacity of each tab's icon in the bar. */
  inactive: readonly number[];
};

export function restingIcons(activeIndex: number, count: number): IconFadeStart {
  return {
    active: Array.from({ length: count }, (_, i) => (i === activeIndex ? 1 : 0)),
    inactive: Array.from({ length: count }, (_, i) => (i === activeIndex ? 0 : 1)),
  };
}

/**
 * Opacities of tab `index`'s two icons at progress `p` of a transition to `to`. The target fades
 * its bubble icon in and its bar icon out; every other tab heads back to its bar icon. Each fade
 * starts from the value in `start`, which from rest reproduces the designed cross-fade exactly.
 */
export function iconOpacity(
  index: number,
  to: number,
  start: IconFadeStart,
  p: number,
): { active: number; inactive: number } {
  'worklet';
  const active = start.active[index] ?? 0;
  const inactive = start.inactive[index] ?? 1;
  if (index === to) {
    return {
      active: interpolate(p, MOTION.activeIn, [active, 1], Extrapolation.CLAMP),
      inactive: interpolate(p, MOTION.inactiveOut, [inactive, 0], Extrapolation.CLAMP),
    };
  }
  return {
    active: interpolate(p, MOTION.activeOut, [active, 0], Extrapolation.CLAMP),
    inactive: interpolate(p, MOTION.inactiveIn, [inactive, 1], Extrapolation.CLAMP),
  };
}

/** Slot centres are spread between these limits so the notch never cuts into the pill's corners. */
export function slotEdge(): number {
  'worklet';
  return TAB_BAR.radius + TAB_BAR.notchRadius + TAB_BAR.notchLead;
}

/** X of tab `index` (may be fractional during a transition) inside a pill `width` dp wide. */
export function slotCenter(index: number, count: number, width: number): number {
  'worklet';
  const edge = slotEdge();
  if (count <= 1) return width / 2;
  return edge + ((width - 2 * edge) * index) / (count - 1);
}

/**
 * SVG path of the pill with a notch centred at `cx`. Runs on the UI thread inside useAnimatedProps.
 * The notch is two cubic Béziers with horizontal tangents at the shoulders and at the bottom, which
 * reads as a smooth U and stays continuous while `cx` moves.
 */
export function notchedBarPath(cx: number, width: number): string {
  'worklet';
  const { height: h, radius: r, notchRadius, notchLead, notchDepth: d } = TAB_BAR;
  const hw = notchRadius + notchLead;
  const l = cx - hw;
  const rt = cx + hw;
  const k = hw * 0.55;
  return (
    `M${r} 0 H${l.toFixed(2)} ` +
    `C${(l + k).toFixed(2)} 0 ${(cx - k).toFixed(2)} ${d} ${cx.toFixed(2)} ${d} ` +
    `C${(cx + k).toFixed(2)} ${d} ${(rt - k).toFixed(2)} 0 ${rt.toFixed(2)} 0 ` +
    `H${width - r} A${r} ${r} 0 0 1 ${width} ${r} V${h - r} A${r} ${r} 0 0 1 ${width - r} ${h} ` +
    `H${r} A${r} ${r} 0 0 1 0 ${h - r} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`
  );
}
