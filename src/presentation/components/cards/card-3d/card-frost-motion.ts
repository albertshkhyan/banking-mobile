/**
 * Freeze / unfreeze motion for the 3D card.
 *
 * Source of truth: motion/card-freeze (motion-graphics-mcp project), built by
 * PROJECTS['card-freeze'] in motion/scripts/build.mjs; its timing spec is
 * motion/card-freeze/exports/timing-spec/main.timing.json. Change a number there first.
 *
 * The animation follows the server, never runs ahead of it:
 *
 * | Moment                  | Frost (coverage 0..1)                         | Cracks (0..1)           | Melt (0..1)       |
 * | ----------------------- | --------------------------------------------- | ----------------------- | ----------------- |
 * | Freeze pressed          | edges ice over to `holdFrost` in `holdMs`, then creep to `creepFrost` while waiting | | |
 * | Server: frozen          | the rest freezes over `completeMs`            | settle to `restCrack`   |                   |
 * | Freeze failed           | ice retreats to the edges in `revertMs`       |                         |                   |
 * | Unfreeze pressed        |                                               | spread to `holdCrack` in `holdCrackMs` |    |
 * | Server: active          |                                               | break through in `breakMs` | melt in `meltMs` |
 * | Unfreeze failed         |                                               | heal to `restCrack` in `healMs` |           |
 *
 * Values are seconds in code (the scene runs on a seconds clock), milliseconds in the spec.
 */
export const FROST_MOTION = {
  freeze: {
    /** Coverage the ice reaches while the request is in flight: the edges and a little more. */
    holdFrost: 0.32,
    holdMs: 900,
    /** If the answer is slow, the ice keeps creeping, slower and slower, up to here. */
    creepFrost: 0.42,
    creepMs: 4000,
    /** From the hold to full coverage once the server confirms (scaled by what is left). */
    completeMs: 1500,
    /** Fine stress cracks appear in the last part of the freeze and stay while frozen. */
    restCrack: 0.22,
    crackDelayShare: 0.65,
    crackMs: 550,
    /** Coverage values at which a faint haptic tick marks the ice spreading. */
    crackleAt: [0.12, 0.3, 0.55, 0.8],
  },
  thaw: {
    /** While the request is in flight: the cracks run out from where the ice breaks. */
    holdCrack: 0.55,
    holdCrackMs: 380,
    /** Once confirmed: the cracks reach the edges... */
    breakMs: 260,
    /** ...and the ice melts, thinnest first, the frost blurring as it goes. */
    meltDelayMs: 160,
    meltMs: 1700,
  },
  revert: {
    /** A failed freeze: the ice retreats to the edges and is gone. */
    revertMs: 650,
    /** A failed unfreeze: the new cracks close up again. */
    healMs: 500,
  },
  /** With Reduce Motion on: every change is a short cross-fade, no particles, no ticks. */
  reducedMs: 200,
} as const;

/**
 * Where the ice breaks first, as fractions of the card face (x right, y down). Must match
 * CRACK_ORIGINS in motion/scripts/frost-textures.py, which draws the cracks from these points.
 */
export const CRACK_ORIGINS: readonly (readonly [number, number])[] = [
  [0.64, 0.4],
  [0.27, 0.7],
];

/** Particle counts and lifetimes per burst (see card-frost-particles.ts). */
export const FROST_PARTICLES = {
  /** Cold mist rolling off the edges as the ice forms; it sinks, being cold. */
  mist: { count: 12, lifeS: [1.8, 2.6], peakAlpha: 0.3 },
  /** Ice motes drifting in to the edges while the frost forms. */
  motes: { count: 18, lifeS: [0.9, 1.5] },
  /** Glints popping on the surface when the freeze is confirmed. */
  glints: { count: 7, lifeS: [0.5, 0.7], staggerS: 0.45 },
  /** Splinters thrown off where the ice breaks. */
  shards: { count: 14, lifeS: [0.55, 0.85] },
  /** Melt water running off the bottom edge. */
  droplets: { count: 12, lifeS: [0.8, 1.3] },
  /** Vapour rising from the melting surface. */
  steam: { count: 8, lifeS: [1.4, 2.0], peakAlpha: 0.18 },
} as const;
