import { MathUtils } from 'three';

import { Spacing } from '../../../../shared/config/theme';
import { CAMERA_FOV, CARD_ASPECT, CARD_WIDTH } from '../card-3d/card-layout';

/**
 * Where each card of the wheel sits. Pure functions in dp. The wheel is a drum whose axis runs
 * left to right through (0, 0, −radius): the cards are tangent to it, the front card at the
 * origin facing the viewer, the others above and below leaning away, the back half hidden. A
 * perspective camera on the z axis is placed so that one scene unit is one dp on the z = 0
 * plane, which makes the front card's hit rectangle trivial and keeps the single card's look.
 */

/** Screen padding either side of the front card. */
export const SIDE_PADDING = 24;
/** Room above and below the wheel's silhouette. */
export const CAROUSEL_MARGIN = Spacing.lg;
/** Radius over the one at which neighbouring cards would touch, so a gap shows between them. */
export const GAP = 1.15;
/** Near and far planes hug the scene (in card heights): a near plane of 1 would z-fight the print. */
export const NEAR_SLACK = 2;
export const FAR_SLACK = 1;
const FIT_ITERATIONS = 4;

export interface CarouselSize {
  width: number;
  height: number;
}

export interface CarouselMetrics {
  /** Size of the front card. */
  cardWidth: number;
  cardHeight: number;
  /** Of the drum the cards sit on. */
  radius: number;
  /** Angle between neighbouring cards. */
  step: number;
  /** Camera distance from the z = 0 plane. */
  cameraZ: number;
  near: number;
  far: number;
  /** Group scale that makes the model (CARD_WIDTH units wide) `cardWidth` dp wide. */
  unitsPerModel: number;
}

/** A card's pose on the drum: scene units (dp), y up, origin at the front card's centre. */
export interface Pose {
  y: number;
  z: number;
  rotationX: number;
}

/** A card's screen rectangle, in dp from the wheel area's top-left corner. */
export interface CardRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where a hit target sits; the screen keeps one view per slot across detents. */
export type HitSlot = 'above' | 'front' | 'below';

export interface HitRect {
  index: number;
  rect: CardRect;
  isFront: boolean;
  slot: HitSlot;
}

/** Camera distance at which one scene unit is one dp on the z = 0 plane. */
export function cameraDistance(height: number): number {
  return height / 2 / Math.tan(MathUtils.degToRad(CAMERA_FOV / 2));
}

/**
 * Tangent cards of height `h` spaced 2π/n apart touch when h/2 = R·tan(π/n); the drum is GAP
 * times that. Fewer than three cards have no neighbours to clear, so they get one card height.
 */
export function drumRadius(cardHeight: number, count: number): number {
  if (count < 3) return cardHeight;
  return (GAP * cardHeight) / (2 * Math.tan(Math.PI / count));
}

/** The pose of a card at angle `theta` round the drum (0 = front, positive = below). */
export function poseAt(theta: number, radius: number): Pose {
  return {
    y: -radius * Math.sin(theta),
    z: radius * Math.cos(theta) - radius,
    rotationX: theta,
  };
}

/** The angle of card `index` for a given rotation of the drum. */
export function angleOf(index: number, rotation: number, step: number): number {
  return index * step + rotation;
}

/** The card nearest the front for a rotation of the drum. */
export function frontIndex(rotation: number, step: number, count: number): number {
  const index = Math.round(-rotation / step);
  return ((index % count) + count) % count;
}

/** The rotation that puts card `index` in front, going the short way from `nearRotation`. */
export function restRotationFor(index: number, nearRotation: number, step: number): number {
  const turn = 2 * Math.PI;
  return -index * step + turn * Math.round((nearRotation + index * step) / turn);
}

/**
 * How far past edge-on a card must turn before it shows: at exactly ±90° a card's
 * thickness still paints a hairline, so hide it a degree early (cos 89° ≈ 0.017).
 */
const EDGE_ON_COS = 0.02;

/** The back half of the drum is hidden, and so are the cards within a degree of edge-on. */
export function isVisible(theta: number): boolean {
  return Math.cos(theta) > EDGE_ON_COS;
}

/** Perspective projection of a scene point onto the wheel area, in dp from its top-left. */
export function projectPoint(
  point: { x: number; y: number; z: number },
  size: CarouselSize,
  cameraZ: number
): { x: number; y: number } {
  const depth = cameraZ / (cameraZ - point.z);
  return { x: size.width / 2 + point.x * depth, y: size.height / 2 - point.y * depth };
}

function corners(theta: number, cardWidth: number, cardHeight: number, radius: number) {
  const halfW = cardWidth / 2;
  const halfH = cardHeight / 2;
  const centre = poseAt(theta, radius);
  // The card's local y axis, rotated about x by theta.
  const up = { y: halfH * Math.cos(theta), z: halfH * Math.sin(theta) };
  return [
    { x: -halfW, y: centre.y + up.y, z: centre.z + up.z },
    { x: halfW, y: centre.y + up.y, z: centre.z + up.z },
    { x: -halfW, y: centre.y - up.y, z: centre.z - up.z },
    { x: halfW, y: centre.y - up.y, z: centre.z - up.z },
  ];
}

function boundsOf(
  theta: number,
  size: CarouselSize,
  cardWidth: number,
  cardHeight: number,
  radius: number,
  cameraZ: number
): CardRect {
  const points = corners(theta, cardWidth, cardHeight, radius).map((p) => projectPoint(p, size, cameraZ));
  const left = Math.min(...points.map((p) => p.x));
  const right = Math.max(...points.map((p) => p.x));
  const top = Math.min(...points.map((p) => p.y));
  const bottom = Math.max(...points.map((p) => p.y));
  return { left, top, width: right - left, height: bottom - top };
}

/** Sizes the cards and the drum so the whole wheel fits the area without clipping. */
export function carouselMetrics(size: CarouselSize, count: number): CarouselMetrics {
  const n = Math.max(1, count);
  const step = (2 * Math.PI) / n;
  const cameraZ = cameraDistance(size.height);
  const available = Math.max(0, size.height / 2 - CAROUSEL_MARGIN);
  let cardWidth = Math.max(0, size.width - 2 * SIDE_PADDING);
  let cardHeight = cardWidth / CARD_ASPECT;
  let radius = drumRadius(cardHeight, n);

  for (let i = 0; i < FIT_ITERATIONS && cardWidth > 0; i += 1) {
    let extent = 0;
    for (let index = 0; index < n; index += 1) {
      const theta = index * step;
      if (!isVisible(theta)) continue;
      const rect = boundsOf(theta, size, cardWidth, cardHeight, radius, cameraZ);
      extent = Math.max(extent, size.height / 2 - rect.top, rect.top + rect.height - size.height / 2);
    }
    if (extent <= available) break;
    const scale = available / extent;
    cardWidth *= scale;
    cardHeight *= scale;
    radius *= scale;
  }

  return {
    cardWidth,
    cardHeight,
    radius,
    step,
    cameraZ,
    near: Math.max(1, cameraZ - NEAR_SLACK * cardHeight),
    far: cameraZ + 2 * radius + FAR_SLACK * cardHeight,
    unitsPerModel: cardWidth / CARD_WIDTH,
  };
}

/** The screen rectangle a card at angle `theta` covers (the box round its projected corners). */
export function cardRect(theta: number, size: CarouselSize, m: CarouselMetrics): CardRect {
  return boundsOf(theta, size, m.cardWidth, m.cardHeight, m.radius, m.cameraZ);
}

/**
 * Hit targets for the drum at rest with `front` in front: that card, and the visible part of
 * each neighbour (clipped where the front card overlaps it), nearest last.
 */
export function hitRects(front: number, count: number, size: CarouselSize, m: CarouselMetrics): HitRect[] {
  const frontRect = cardRect(0, size, m);
  const frontBottom = frontRect.top + frontRect.height;
  const targets: HitRect[] = [];
  if (count > 1) {
    for (const offset of [-1, 1]) {
      const index = (((front + offset) % count) + count) % count;
      if (index === front) continue;
      const theta = offset * m.step;
      if (!isVisible(theta)) continue;
      const rect = cardRect(theta, size, m);
      const top = offset > 0 ? Math.max(rect.top, frontBottom) : rect.top;
      const bottom = offset > 0 ? rect.top + rect.height : Math.min(rect.top + rect.height, frontRect.top);
      if (bottom - top <= 0) continue;
      targets.push({
        index,
        rect: { left: rect.left, top, width: rect.width, height: bottom - top },
        isFront: false,
        slot: offset < 0 ? 'above' : 'below',
      });
    }
  }
  targets.push({ index: front, rect: frontRect, isFront: true, slot: 'front' });
  return targets;
}
