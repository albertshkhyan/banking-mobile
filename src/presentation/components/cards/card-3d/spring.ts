/** A value pulled towards a target by a damped spring: it eases in, keeps momentum and lands softly. */
export interface SpringValue {
  value: number;
  /** Units per second. */
  velocity: number;
}

export interface SpringConfig {
  /** Seconds for one undamped oscillation: lower is snappier. */
  response: number;
  /** 1 settles without overshoot; below 1 overshoots slightly before settling. */
  dampingRatio: number;
}

/**
 * Flips, releases and the card's entrance. Slightly underdamped: the card speeds up, carries the
 * momentum of a fling and lands with a barely visible overshoot (~1.5%) instead of crawling to a
 * stop.
 */
export const TURN_SPRING: SpringConfig = { response: 0.6, dampingRatio: 0.8 };

/** Fixed integration step, so the spring moves the same at any frame rate. */
const STEP = 1 / 240;

/** Advances the spring by `dt` seconds. */
export function stepSpring(spring: SpringValue, target: number, config: SpringConfig, dt: number): void {
  const angularFrequency = (2 * Math.PI) / config.response;
  const stiffness = angularFrequency * angularFrequency;
  const damping = 2 * config.dampingRatio * angularFrequency;
  for (let left = dt; left > 0; left -= STEP) {
    const h = Math.min(STEP, left);
    spring.velocity += (stiffness * (target - spring.value) - damping * spring.velocity) * h;
    spring.value += spring.velocity * h;
  }
}

/** Whether the spring is close enough to `target`, and slow enough, to stop animating. */
export function isAtRest(spring: SpringValue, target: number, epsilon: number): boolean {
  return Math.abs(spring.value - target) < epsilon && Math.abs(spring.velocity) < epsilon * 10;
}

/** Exponential smoothing rate (1/s) while a value follows the finger, see MathUtils.damp. */
export const DRAG_RATE = 24;
