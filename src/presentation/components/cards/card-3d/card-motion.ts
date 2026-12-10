import type { CardFace } from './card-layout';

/** How far a fling carries the card, as a fraction of a half-turn per (stage width / second). */
const FLING_FACTOR = 0.2;

const noop = () => {};

function faceAt(angle: number): CardFace {
  return Math.round(angle / Math.PI) % 2 === 0 ? 'front' : 'back';
}

/**
 * Card rotation target, written by gestures on the JS thread and read every frame by the
 * scene. Angles are radians around the vertical axis; the card rests on multiples of π.
 */
export class CardMotion {
  private restAngle = 0;
  private dragAngle = 0;
  private requestFrame: () => void = noop;
  private faceListener: (face: CardFace) => void = noop;
  private movingListener: (moving: boolean) => void = noop;
  private moving = false;

  dragging = false;
  /** Small extra rotation (radians) from the phone's own movement: see DeviceTilt. */
  deviceTiltX = 0;
  deviceTiltY = 0;

  get targetAngle(): number {
    return this.restAngle + this.dragAngle;
  }

  get face(): CardFace {
    return faceAt(this.restAngle);
  }

  /** Called by the scene with its invalidate(), since the canvas only renders on demand. */
  attachRenderer(requestFrame: () => void): () => void {
    this.requestFrame = requestFrame;
    return () => {
      if (this.requestFrame === requestFrame) this.requestFrame = noop;
    };
  }

  onFaceChange(listener: (face: CardFace) => void): () => void {
    this.faceListener = listener;
    return () => {
      if (this.faceListener === listener) this.faceListener = noop;
    };
  }

  /** Notified when the card starts turning and when it comes to rest. */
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

  /** Called as the phone turns; the scene applies it directly (it is already smoothed). */
  setDeviceTilt(x: number, y: number): void {
    if (x === this.deviceTiltX && y === this.deviceTiltY) return;
    this.deviceTiltX = x;
    this.deviceTiltY = y;
    this.requestFrame();
  }

  flip(): void {
    this.settle(this.restAngle + Math.PI);
  }

  /** Follows the finger: dragging across the whole stage turns the card half a turn. */
  drag(translationX: number, stageWidth: number): void {
    if (stageWidth <= 0) return;
    this.dragging = true;
    this.dragAngle = (translationX / stageWidth) * Math.PI;
    this.requestFrame();
  }

  /** Lets go: settles on the nearest face, a fast fling carries it at most one face further. */
  release(velocityX: number, stageWidth: number): void {
    const current = this.targetAngle;
    const fling = stageWidth > 0 ? (velocityX / stageWidth) * Math.PI * FLING_FACTOR : 0;
    const projected = current + Math.max(-Math.PI / 2, Math.min(Math.PI / 2, fling));
    this.dragging = false;
    this.dragAngle = 0;
    this.settle(Math.round(projected / Math.PI) * Math.PI);
  }

  private settle(angle: number): void {
    const previous = this.face;
    this.restAngle = angle;
    this.requestFrame();
    if (this.face !== previous) this.faceListener(this.face);
  }
}
