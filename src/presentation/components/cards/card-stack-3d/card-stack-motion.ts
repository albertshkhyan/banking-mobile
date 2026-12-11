import { MOTION } from '../../../../shared/motion/motion-tokens';
import { isAtRest, stepSpring, TURN_SPRING, type SpringConfig, type SpringValue } from '../card-3d/spring';
import { slotFor, stackMetrics, type Slot, type StackMetrics, type StackSize } from './card-stack-layout';

/** The entrance and the re-fan after a selection: the single card's own turn spring. */
export const DEAL_SPRING: SpringConfig = TURN_SPRING;
/** The tapped card, a little quicker and firmer, so it lands in about 400 ms. */
export const SELECT_SPRING: SpringConfig = { response: 0.42, dampingRatio: 0.85 };
/** Cards start their entrance this long apart, from the featured card outwards. */
export const STAGGER_MS = MOTION.reveal.staggerMs;
/** dp: below what the eye can see. */
const REST_EPSILON = 0.5;
const SCALE_EPSILON = 0.002;

const noop = () => {};

export interface CardPose {
  y: SpringValue;
  z: SpringValue;
  scale: SpringValue;
}

function spring(value: number): SpringValue {
  return { value, velocity: 0 };
}

function settle(pose: CardPose, slot: Slot) {
  pose.y = spring(slot.y);
  pose.z = spring(slot.z);
  pose.scale = spring(slot.scale);
}

/**
 * Pose targets for the stack, written by the screen (layout, taps) and stepped every frame by
 * the scene. Each card has springs for its height, depth and size. On its entrance every card
 * starts at the featured slot, hidden behind the front card, and deals out to its own slot once
 * its stagger has passed. A tap makes another card the featured one: it springs to the front
 * while the rest re-fan around it, and `onSettled` fires when it has landed.
 */
export class CardStackMotion {
  readonly poses: CardPose[];
  featured: number;
  /** The card springing to the front after a tap, until it lands. */
  selecting: number | null = null;
  metrics: StackMetrics | null = null;

  private readonly count: number;
  private readonly reduceMotion: boolean;
  private targets: Slot[] = [];
  private entranceStart: number | null = null;
  private readonly entranceDistance: number[];
  private selectionReported = false;
  private moving = false;
  private requestFrame: () => void = noop;
  private settledListener: (index: number) => void = noop;
  private movingListener: (moving: boolean) => void = noop;

  constructor(count: number, featured: number, reduceMotion: boolean) {
    this.count = count;
    this.featured = featured;
    this.reduceMotion = reduceMotion;
    this.poses = Array.from({ length: count }, () => ({ y: spring(0), z: spring(0), scale: spring(1) }));
    this.entranceDistance = Array.from({ length: count }, (_, i) => Math.abs(i - featured));
  }

  /** Called with the canvas size; the first call seeds the entrance poses. */
  setLayout(size: StackSize): void {
    const first = this.metrics === null;
    this.metrics = stackMetrics(size, this.count);
    this.retarget();
    if (first) {
      const front = this.targets[this.featured];
      this.targets.forEach((slot, i) => {
        // Reduce Motion: already in place. Otherwise stacked behind the featured card, same size.
        settle(this.poses[i], this.reduceMotion ? slot : { y: front.y, z: slot.z, scale: 1 });
      });
    }
    this.requestFrame();
  }

  /** The entrance's clock starts now; cards deal out as their stagger passes. */
  startEntrance(now: number): void {
    if (this.reduceMotion || this.entranceStart !== null) return;
    this.entranceStart = now;
    this.requestFrame();
  }

  /** Brings card `index` to the front. Ignored while a selection is already on its way. */
  feature(index: number): void {
    if (this.selecting !== null || index < 0 || index >= this.count) return;
    this.featured = index;
    this.selecting = index;
    this.selectionReported = false;
    this.entranceStart = null; // a tap ends the entrance: every card moves now
    this.retarget();
    if (this.reduceMotion) this.targets.forEach((slot, i) => settle(this.poses[i], slot));
    this.requestFrame();
  }

  /** Advances every card by `dt` seconds. Returns whether anything is still moving. */
  step(dt: number, now: number): boolean {
    if (this.metrics === null) return false;
    let moving = false;
    for (let i = 0; i < this.count; i += 1) {
      const pose = this.poses[i];
      const target = this.targets[i];
      if (this.reduceMotion) {
        settle(pose, target);
        continue;
      }
      if (this.entranceStart !== null && now - this.entranceStart < this.entranceDistance[i] * STAGGER_MS) {
        moving = true; // waiting for its turn
        continue;
      }
      const config = i === this.selecting ? SELECT_SPRING : DEAL_SPRING;
      stepSpring(pose.y, target.y, config, dt);
      stepSpring(pose.z, target.z, config, dt);
      stepSpring(pose.scale, target.scale, config, dt);
      if (
        isAtRest(pose.y, target.y, REST_EPSILON) &&
        isAtRest(pose.z, target.z, REST_EPSILON) &&
        isAtRest(pose.scale, target.scale, SCALE_EPSILON)
      ) {
        settle(pose, target);
      } else {
        moving = true;
      }
    }
    if (this.selecting !== null && !this.selectionReported) {
      const pose = this.poses[this.selecting];
      const target = this.targets[this.selecting];
      if (pose.y.value === target.y && pose.z.value === target.z && pose.scale.value === target.scale) {
        this.selectionReported = true;
        this.settledListener(this.selecting);
      }
    }
    return moving;
  }

  /** Called by the scene with its invalidate(), since the canvas only renders on demand. */
  attachRenderer(requestFrame: () => void): () => void {
    this.requestFrame = requestFrame;
    return () => {
      if (this.requestFrame === requestFrame) this.requestFrame = noop;
    };
  }

  /** Fires once per tap, when the tapped card has landed in front. */
  onSettled(listener: (index: number) => void): () => void {
    this.settledListener = listener;
    return () => {
      if (this.settledListener === listener) this.settledListener = noop;
    };
  }

  onMovingChange(listener: (moving: boolean) => void): () => void {
    this.movingListener = listener;
    return () => {
      if (this.movingListener === listener) this.movingListener = noop;
    };
  }

  /** Reported by the scene every frame; listeners only hear about changes. */
  reportMoving(moving: boolean): void {
    if (moving === this.moving) return;
    this.moving = moving;
    this.movingListener(moving);
  }

  private retarget(): void {
    if (this.metrics === null) return;
    const m = this.metrics;
    this.targets = Array.from({ length: this.count }, (_, i) => slotFor(i, this.featured, this.count, m));
  }
}
