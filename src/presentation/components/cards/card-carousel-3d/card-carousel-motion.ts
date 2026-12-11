import { MathUtils } from 'three';

import { DRAG_RATE, isAtRest, stepSpring, TURN_SPRING, type SpringConfig, type SpringValue } from '../card-3d/spring';
import { type CarouselMetrics, frontIndex, restRotationFor } from './card-carousel-layout';

/** Settling on a card after a drag or a fling: the single card's own turn spring. */
export const SNAP_SPRING: SpringConfig = TURN_SPRING;
/** How far ahead (s) a release's speed is projected before picking the card to settle on. */
export const FLING_TIME = 0.25;
/** A fling moves at most this many cards. */
export const MAX_FLING_STEPS = 3;
/** rad/s. The drum starts in place and gets this nudge (peaking at about 8°), then springs back. */
export const ENTRANCE_KICK = -3.5;
/** rad: a third of a dp at the drum's surface. */
const REST_EPSILON = 1e-3;

const noop = () => {};

/**
 * The drum's rotation, driven by the screen (layout, touches) and stepped every frame by the
 * scene. One spring in radians, unbounded: the wrap-around falls out of sin and cos. A finger
 * turns the drum one for one with its surface; letting go flings it, and it settles on the
 * nearest card. `onFrontChange` fires as each card passes the front.
 */
export class CarouselMotion {
  readonly rotation: SpringValue;
  readonly step: number;
  dragging = false;
  metrics: CarouselMetrics | null = null;

  private readonly count: number;
  private readonly reduceMotion: boolean;
  /** The rotation to settle at, a multiple of `step`, except while a finger holds the drum. */
  private rest: number;
  private dragAngle = 0;
  private entered = false;
  private lastFront: number;
  private moving = false;
  private requestFrame: () => void = noop;
  private frontListener: (index: number) => void = noop;
  private movingListener: (moving: boolean) => void = noop;

  constructor(count: number, featured: number, reduceMotion: boolean) {
    this.count = Math.max(1, count);
    this.step = (2 * Math.PI) / this.count;
    this.reduceMotion = reduceMotion;
    this.rest = -featured * this.step;
    this.rotation = { value: this.rest, velocity: 0 };
    this.lastFront = featured;
  }

  get target(): number {
    return this.rest + this.dragAngle;
  }

  /** The card nearest the front right now. */
  get front(): number {
    return frontIndex(this.rotation.value, this.step, this.count);
  }

  setLayout(metrics: CarouselMetrics): void {
    this.metrics = metrics;
    this.requestFrame();
  }

  /** Once, when the front card shows: a nudge that settles back, so the wheel reads as one. */
  startEntrance(): void {
    if (this.entered) return;
    this.entered = true;
    if (this.reduceMotion) return;
    this.rotation.velocity = ENTRANCE_KICK;
    this.requestFrame();
  }

  /** A touch lands: a spinning drum stops under the finger, like a scroll view. */
  catch(): void {
    this.rest = this.rotation.value;
    this.dragAngle = 0;
    this.rotation.velocity = 0;
    this.requestFrame();
  }

  beginDrag(): void {
    this.rest = this.rotation.value;
    this.dragAngle = 0;
    this.dragging = true;
    this.requestFrame();
  }

  /** The finger has moved `translationY` dp since it landed: the drum's surface follows it. */
  drag(translationY: number): void {
    if (!this.metrics) return;
    this.dragAngle = translationY / this.metrics.radius;
    this.requestFrame();
  }

  /** The touch ends with `velocityY` dp/s: project the speed ahead and settle on a card. */
  release(velocityY: number): void {
    const radius = this.metrics?.radius ?? 1;
    const velocity = velocityY / radius;
    const current = this.target;
    const projected = MathUtils.clamp(
      current + velocity * FLING_TIME,
      current - MAX_FLING_STEPS * this.step,
      current + MAX_FLING_STEPS * this.step
    );
    this.rest = Math.round(projected / this.step) * this.step;
    this.dragAngle = 0;
    this.dragging = false;
    this.rotation.velocity = velocity;
    if (this.reduceMotion) this.settle();
    this.requestFrame();
  }

  /** Turns the drum the short way so card `index` is in front. */
  rotateTo(index: number): void {
    if (this.dragging) return;
    this.rest = restRotationFor(index, this.rotation.value, this.step);
    this.dragAngle = 0;
    if (this.reduceMotion) this.settle();
    this.requestFrame();
  }

  /** Advances the drum by `dt` seconds. Returns whether it is still moving. */
  advance(dt: number): boolean {
    if (!this.metrics) return false;
    const target = this.target;
    const { rotation } = this;
    if (this.dragging) {
      const previous = rotation.value;
      rotation.value = MathUtils.damp(rotation.value, target, DRAG_RATE, dt);
      rotation.velocity = dt > 0 ? (rotation.value - previous) / dt : 0;
    } else if (this.reduceMotion) {
      this.settle();
    } else {
      stepSpring(rotation, target, SNAP_SPRING, dt);
      if (isAtRest(rotation, target, REST_EPSILON)) this.settle();
    }
    this.notifyFront();
    return this.dragging || rotation.value !== target || rotation.velocity !== 0;
  }

  /** Called by the scene with its invalidate(), since the canvas only renders on demand. */
  attachRenderer(requestFrame: () => void): () => void {
    this.requestFrame = requestFrame;
    return () => {
      if (this.requestFrame === requestFrame) this.requestFrame = noop;
    };
  }

  onFrontChange(listener: (index: number) => void): () => void {
    this.frontListener = listener;
    return () => {
      if (this.frontListener === listener) this.frontListener = noop;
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

  /** Lands on the target at once and tells the screen, so the label never waits for a frame. */
  private settle(): void {
    this.rotation.value = this.target;
    this.rotation.velocity = 0;
    this.notifyFront();
  }

  private notifyFront(): void {
    const front = this.front;
    if (front === this.lastFront) return;
    this.lastFront = front;
    this.frontListener(front);
  }
}
