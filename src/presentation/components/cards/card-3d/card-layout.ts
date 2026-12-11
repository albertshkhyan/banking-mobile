/**
 * Measurements of assets/models/card/card.glb, in model units.
 *
 * The card lies in the XY plane, front face towards +Z. Both faces are mapped linearly onto one
 * 2048×2048 texture (front = top half, back = bottom half, mirrored horizontally):
 *   front: u = 0.525486·x + 0.5,  v = 0.25 − 0.396332·y
 *   back:  u = 0.5 − 0.525486·x,  v = 0.75 − 0.396332·y
 * so a pixel position on the texture can be converted to a point on the card face exactly.
 */

export const CARD_WIDTH = 1.903;
export const CARD_HEIGHT = 1.232;
export const CARD_ASPECT = CARD_WIDTH / CARD_HEIGHT;
/** Distance from the card's centre plane to either face. */
export const CARD_FACE_Z = 0.00845;

const TEXTURE_SIZE = 2048;
const U_PER_UNIT = 0.525486;
const V_PER_UNIT = 0.396332;

export type CardFace = 'front' | 'back';

/**
 * Texture pixel → point on a face. The back face is expressed in its own frame (as seen when
 * looking at it), which is the frame of a group rotated by π around Y.
 */
function texelToFace(face: CardFace, px: number, py: number): { x: number; y: number } {
  const vCentre = face === 'front' ? 0.25 : 0.75;
  return {
    x: (px / TEXTURE_SIZE - 0.5) / U_PER_UNIT,
    y: (vCentre - py / TEXTURE_SIZE) / V_PER_UNIT,
  };
}

const texelsToHeight = (px: number) => px / TEXTURE_SIZE / V_PER_UNIT;
const texelsToWidth = (px: number) => px / TEXTURE_SIZE / U_PER_UNIT;

export interface TextSlot {
  /** Baseline anchor: left end for left-aligned text, right end for right-aligned text. */
  x: number;
  y: number;
  capHeight: number;
  maxWidth: number;
  align: 'left' | 'right';
}

/** Defines a slot from where the value sits on the texture (pixels). */
function slot(
  face: CardFace,
  anchorPx: number,
  baselinePx: number,
  capHeightPx: number,
  maxWidthPx: number,
  align: 'left' | 'right' = 'left'
): TextSlot {
  const { x, y } = texelToFace(face, anchorPx, baselinePx);
  return { x, y, capHeight: texelsToHeight(capHeightPx), maxWidth: texelsToWidth(maxWidthPx), align };
}

/**
 * Where the dynamic values go. They were baked into the original Meshy texture at these
 * positions and have been removed from card-base-color.jpg, which keeps the static labels
 * ("CARD HOLDER", "EXPIRES", "Security code", …).
 */
export const TEXT_SLOTS = {
  number: slot('front', 120, 536, 66, 1808),
  holder: slot('front', 120, 904, 52, 1400),
  expiry: slot('front', 1928, 904, 52, 400, 'right'),
  cvv: slot('back', 608, 1864, 52, 1300),
} as const;

/**
 * Camera field of view (degrees) for every card scene: narrow enough to read as 3D without
 * distorting the card. Shared by the single card (card-scene.tsx) and the wheel.
 */
export const CAMERA_FOV = 22;
