import { BufferGeometry, ExtrudeGeometry, ShapeGeometry } from 'three';
import { Font, type FontData } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Inter Bold (SIL OFL 1.1, see assets/fonts/inter-OFL-LICENSE.txt), subset to what a card
 * prints: digits, A–Z, Latin-1 capitals, space and • / - . '
 */
import typeface from '../../../../../assets/fonts/inter-bold.typeface.json';

const CURVE_SEGMENTS = 6;
const CAP_HEIGHT_EM = typeface.capHeight / typeface.resolution;

let font: Font | null = null;
function getFont(): Font {
  font ??= new Font(typeface as unknown as FontData);
  return font;
}

export interface TextGeometryOptions {
  /** Height of capitals and digits, in scene units. */
  capHeight: number;
  /** Extra space after each character, in em. */
  letterSpacing?: number;
  /** Characters laid out in equal-width cells, so e.g. masked and revealed numbers line up. */
  tabularChars?: string;
  /** Extrusion depth in scene units (embossed text); 0 for flat printed text. */
  depth?: number;
  align?: 'left' | 'right';
  /** Text wider than this (scene units) is scaled down to fit. */
  maxWidth?: number;
}

/**
 * Builds one merged geometry for a line of text with its baseline on y = 0, starting at x = 0
 * (left aligned) or ending at x = 0 (right aligned). Characters missing from the font take up
 * a space. The caller owns the returned geometry and must dispose it.
 */
export function createTextGeometry(text: string, options: TextGeometryOptions): BufferGeometry {
  const { capHeight, letterSpacing = 0, tabularChars = '', depth = 0, align = 'left', maxWidth } = options;
  const font = getFont();
  const { glyphs, resolution } = font.data;

  const cellAdvance = Math.max(0, ...Array.from(tabularChars, (c) => glyphs[c]?.ha ?? 0));
  const spaceAdvance = glyphs[' ']?.ha ?? resolution / 4;
  const tracking = letterSpacing * resolution;

  // Lay out in font units.
  const placed: { char: string; x: number }[] = [];
  let pen = 0;
  for (const char of text) {
    const glyph = glyphs[char];
    const tabular = glyph !== undefined && tabularChars.includes(char);
    const advance = tabular ? cellAdvance : (glyph?.ha ?? spaceAdvance);
    if (glyph) placed.push({ char, x: tabular ? pen + (cellAdvance - glyph.ha) / 2 : pen });
    pen += advance + tracking;
  }
  const widthUnits = Math.max(0, pen - tracking);

  let size = capHeight / CAP_HEIGHT_EM;
  if (maxWidth !== undefined && widthUnits * (size / resolution) > maxWidth) {
    size = (maxWidth / widthUnits) * resolution;
  }
  const scale = size / resolution;

  const parts: BufferGeometry[] = [];
  for (const { char, x } of placed) {
    const shapes = font.generateShapes(char, size);
    if (shapes.length === 0) continue; // whitespace
    const geometry =
      depth > 0
        ? new ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: CURVE_SEGMENTS })
        : new ShapeGeometry(shapes, CURVE_SEGMENTS);
    geometry.translate(x * scale, 0, 0);
    parts.push(geometry);
  }

  const merged = parts.length > 0 ? mergeGeometries(parts) : null;
  parts.forEach((part) => part.dispose());
  const result = merged ?? new BufferGeometry();
  if (align === 'right') result.translate(-widthUnits * scale, 0, 0);
  return result;
}
