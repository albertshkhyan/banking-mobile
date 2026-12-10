/**
 * Motion constants and geometry for the floating bottom tab bar.
 *
 * Source of truth: motion/bottom-nav-sink (motion-graphics-mcp project, `SINK` in
 * motion/scripts/build.mjs). Its timing spec is motion/bottom-nav-sink/exports/timing-spec/.
 * The design is a five-tab reference loop; the app keeps its own four tabs and the same moves:
 *
 * | Track                 | Design                                          | Here                                |
 * | --------------------- | ----------------------------------------------- | ----------------------------------- |
 * | cutout x              | 0.44 s + 0.07 s per extra slot, easeInOutCubic  | `travelMs(distance)`, same curve    |
 * | circle sinks          | 0.18 s easeInCubic, to 0.78 × its diameter down, scale 0.8 | `sinkMs`, `sinkDepth`, `sunkScale` |
 * | circle out of sight   | fades over the last 0.1 s of the sink           | opacity follows the sink amount     |
 * | circle rises          | from 0.08 s before the cutout arrives, 0.3 s easeOutBack | `riseLeadMs`, `RISE_SPRING`  |
 * | bar icon, old tab     | fades in 0.12 → 0.36 s (as the circle goes)     | `barIconIn*`                        |
 * | bar icon, new tab     | fades out 0.26 → 0.08 s before arrival          | `barIconOut*`                       |
 * | cutout stretch        | (app only) leading shoulder +12 dp on long jumps | `stretch*`, `stretchDp(distance)`   |
 * | active icon drawn     | (app only) 60 ms after the circle settles, 550 ms | `brush*`, tab-icon-drawings.ts     |
 *
 * The circle's tab changes only while it is out of sight under the bar, so its icon simply
 * follows the tab it sits at. Every track is its own animation from its current value, so a
 * press that lands mid-transition carries on from wherever things are.
 */
import { Easing, ReduceMotion, type WithSpringConfig } from 'react-native-reanimated';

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
  /** Cutout travel for one slot (ms); farther tabs add `travelPerSlotMs` per extra slot. */
  travelBaseMs: 440,
  travelPerSlotMs: 70,
  /** The circle drops out of sight in this long (ms), easing in. */
  sinkMs: 180,
  /** How far it drops, as a share of its diameter: deep enough to hide under the pill. */
  sinkDepth: 0.78,
  /** Its scale once sunk. */
  sunkScale: 0.8,
  /** The rise starts this long (ms) before the cutout arrives, so the two land together. */
  riseLeadMs: 80,
  /** The bar icon of the tab the circle leaves returns this long (ms) before the circle is out
   *  of sight (120 ms into an uninterrupted sink), then fades in. */
  barIconInLeadMs: 60,
  barIconInMs: 240,
  /** The new tab's bar icon clears before the circle rises: lead before arrival and fade (ms). */
  barIconOutLeadMs: 260,
  barIconOutMs: 180,
  /** The active icon draws itself `brushDelayMs` after its circle settles: back within
   *  `brushSettledSink` of rest (about 0.4 dp) and moving less than `brushSettledStep` a frame.
   *  Its strokes and timing are generated (BRUSH in tab-icon-drawings.ts: 550 ms of drawing,
   *  then the finished glyph fades in). App only: the design loop shows its icons whole. */
  brushDelayMs: 60,
  brushSettledSink: 0.01,
  brushSettledStep: 0.002,
  /** On a jump of more than one slot the cutout's leading shoulder reaches further in the
   *  direction of travel: up to `stretchMaxDp` from three slots, eased in over this share of the
   *  travel, and back to the resting curve over `stretchOutMs` as the circle rises. */
  stretchMaxDp: 12,
  stretchInShare: 0.45,
  stretchOutMs: 220,
} as const;

/** How far (dp) the cutout's leading shoulder stretches for a jump of `distance` slots: none for
 *  a neighbour, half at two slots, all of `stretchMaxDp` from three. */
export function stretchDp(distance: number): number {
  return MOTION.stretchMaxDp * Math.min(Math.max((distance - 1) / 2, 0), 1);
}

/** Cutout travel time for a move of `distance` slots (may be fractional when interrupted). */
export function travelMs(distance: number): number {
  return MOTION.travelBaseMs + MOTION.travelPerSlotMs * Math.max(distance - 1, 0);
}

/** easeInOutCubic: the cutout's travel. */
export const EASE_IN_OUT_CUBIC = Easing.bezier(0.65, 0, 0.35, 1);

/**
 * The circle's rise: about 10 % overshoot over 300 ms, the design's easeOutBack as a spring so a
 * press that interrupts it carries the velocity on.
 */
export const RISE_SPRING: WithSpringConfig = {
  duration: 300,
  dampingRatio: 0.6,
  reduceMotion: ReduceMotion.Never,
};

/**
 * Opacity of the circle for a sink amount `s` (0 up, 1 sunk; slightly below 0 while the rise
 * overshoots). It fades over the second half of the sink, when it is already inside the cutout,
 * so its shadow never shows under the pill.
 */
export function circleOpacity(s: number): number {
  'worklet';
  return 1 - Math.min(Math.max((s - 0.1) / 0.9, 0), 1);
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
 * SVG path of the pill with a notch centred at `cx` (its leading shoulder `stretch` dp longer). Runs on the UI thread inside useAnimatedProps.
 * The notch is two cubic Béziers with horizontal tangents at the shoulders and at the bottom, which
 * reads as a smooth U and stays continuous while `cx` moves.
 */
export function notchedBarPath(cx: number, width: number, stretch = 0): string {
  'worklet';
  const { height: h, radius: r, notchRadius, notchLead, notchDepth: d } = TAB_BAR;
  const hw = notchRadius + notchLead;
  // `stretch` (dp, + to the right) lengthens the leading shoulder only; never into the corners.
  const l = Math.max(cx - hw - Math.max(-stretch, 0), r);
  const rt = Math.min(cx + hw + Math.max(stretch, 0), width - r);
  const kl = (cx - l) * 0.55;
  const kr = (rt - cx) * 0.55;
  return (
    `M${r} 0 H${l.toFixed(2)} ` +
    `C${(l + kl).toFixed(2)} 0 ${(cx - kl).toFixed(2)} ${d} ${cx.toFixed(2)} ${d} ` +
    `C${(cx + kr).toFixed(2)} ${d} ${(rt - kr).toFixed(2)} 0 ${rt.toFixed(2)} 0 ` +
    `H${width - r} A${r} ${r} 0 0 1 ${width} ${r} V${h - r} A${r} ${r} 0 0 1 ${width - r} ${h} ` +
    `H${r} A${r} ${r} 0 0 1 0 ${h - r} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`
  );
}
