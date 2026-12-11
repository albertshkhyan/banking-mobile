import { Spacing } from '../../../../shared/config/theme';
import { CARD_ASPECT, CARD_WIDTH } from '../card-3d/card-layout';

/**
 * Where each card of the stack sits. Pure functions in dp: the stack's canvas uses an orthographic
 * camera whose frustum is the view's size, so one scene unit is one dp, +y up, origin at the
 * canvas centre. The featured card is drawn at full size in front; the others recede behind it,
 * above and below, each a little smaller, like a fanned hand of cards.
 */

/** Screen padding either side of the featured card. */
export const SIDE_PADDING = 24;
/** Room above the top card and below the bottom one. */
export const STACK_MARGIN = Spacing.lg;
/** How much smaller each card is than the one in front of it. */
export const SCALE_PER_STEP = 0.025;
export const SCALE_MIN = 0.84;
/** Depth between neighbours (dp). The card itself is about 3 dp thick at this size. */
export const Z_STEP = 8;
/** The visible strip of each receding card, as a share of the card height. */
export const STEP_MIN_RATIO = 0.22;
export const STEP_MAX_RATIO = 0.5;

export interface StackSize {
  width: number;
  height: number;
}

export interface StackMetrics {
  /** Size of the featured card. */
  cardWidth: number;
  cardHeight: number;
  /** Vertical distance between the centres of neighbouring cards. */
  step: number;
  /** Group scale that makes the model (CARD_WIDTH units wide) `cardWidth` dp wide. */
  unitsPerModel: number;
}

/** A card's pose: scene units (dp), y up, origin at the canvas centre. */
export interface Slot {
  y: number;
  z: number;
  scale: number;
}

/** A card's screen rectangle, in dp from the canvas's top-left corner. */
export interface CardRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Scale of a card `distance` places behind the featured one. */
export function scaleAt(distance: number): number {
  return Math.max(SCALE_MIN, 1 - SCALE_PER_STEP * Math.abs(distance));
}

/** Sizes the cards and their spacing so `count` cards fit the canvas without scrolling. */
export function stackMetrics(size: StackSize, count: number): StackMetrics {
  const available = Math.max(0, size.height - 2 * STACK_MARGIN);
  const steps = Math.max(count - 1, 0);
  let cardWidth = Math.max(0, size.width - 2 * SIDE_PADDING);
  let cardHeight = cardWidth / CARD_ASPECT;
  // Tallest the stack can be: every step, plus a whole card when the featured one is at an end.
  let step = steps > 0 ? (available - cardHeight) / steps : 0;
  if (step < STEP_MIN_RATIO * cardHeight) {
    // Too tight: shrink the cards until the stack fits at the minimum spacing.
    cardHeight = available / (1 + steps * STEP_MIN_RATIO);
    cardWidth = cardHeight * CARD_ASPECT;
    step = STEP_MIN_RATIO * cardHeight;
  } else {
    step = Math.min(step, STEP_MAX_RATIO * cardHeight);
  }
  return { cardWidth, cardHeight, step, unitsPerModel: cardWidth / CARD_WIDTH };
}

/** The pose of card `index` (0 at the top) when `featured` is in front. The stack is centred. */
export function slotFor(index: number, featured: number, count: number, m: StackMetrics): Slot {
  const distance = index - featured;
  const above = featured * m.step + (scaleAt(featured) * m.cardHeight) / 2;
  const below = (count - 1 - featured) * m.step + (scaleAt(count - 1 - featured) * m.cardHeight) / 2;
  const featuredY = (below - above) / 2;
  return {
    y: featuredY + (featured - index) * m.step,
    z: -Math.abs(distance) * Z_STEP,
    scale: scaleAt(distance),
  };
}

/** The screen rectangle a slot covers, for hit testing and the placeholder. */
export function rectFor(slot: Slot, size: StackSize, m: StackMetrics): CardRect {
  const width = slot.scale * m.cardWidth;
  const height = slot.scale * m.cardHeight;
  return {
    left: size.width / 2 - width / 2,
    top: size.height / 2 - slot.y - height / 2,
    width,
    height,
  };
}

/**
 * The part of card `index` that shows: its own rectangle minus what the neighbour in front of it
 * (one place nearer the featured card) covers. Cards below the featured one show their bottom
 * strip, cards above it their top strip, and the featured card shows whole. Nearer cards are also
 * wider, so a neighbour always covers the full width of the strip it hides.
 */
export function visibleRectFor(
  index: number,
  featured: number,
  count: number,
  size: StackSize,
  m: StackMetrics
): CardRect {
  const rect = rectFor(slotFor(index, featured, count, m), size, m);
  if (index === featured) return rect;
  const nearer = index > featured ? index - 1 : index + 1;
  const cover = rectFor(slotFor(nearer, featured, count, m), size, m);
  const top = index > featured ? Math.max(rect.top, cover.top + cover.height) : rect.top;
  const bottom = index > featured ? rect.top + rect.height : Math.min(rect.top + rect.height, cover.top);
  return { left: rect.left, top, width: rect.width, height: Math.max(0, bottom - top) };
}

/** Card indices from the farthest back to the featured one in front. */
export function drawOrder(featured: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => Math.abs(b - featured) - Math.abs(a - featured) || a - b
  );
}
