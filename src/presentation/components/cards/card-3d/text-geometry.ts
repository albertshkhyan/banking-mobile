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

/** Parses the font ahead of the first text, off the screens' critical path. */
export function warmFont(): void {
  getFont();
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

/**
 * Cache of built text geometries, shared by every card on screen and across canvases (three
 * keeps GL buffers per renderer). Entries are reference counted by the meshes using them;
 * unreferenced ones stay cached, warm for the next screen, until the cache outgrows its cap.
 */
const TEXT_GEOMETRY_CACHE_MAX = 48;

interface CacheEntry {
  geometry: BufferGeometry;
  refs: number;
  lastUsed: number;
}

const cache = new Map<string, CacheEntry>();
const keyOf = new WeakMap<BufferGeometry, string>();
let clock = 0;

export function textGeometryKey(text: string, o: TextGeometryOptions): string {
  return `${o.capHeight}|${o.letterSpacing ?? 0}|${o.tabularChars ?? ''}|${o.depth ?? 0}|${o.align ?? 'left'}|${o.maxWidth ?? ''}|${text}`;
}

function entryFor(text: string, options: TextGeometryOptions): CacheEntry {
  const key = textGeometryKey(text, options);
  let entry = cache.get(key);
  if (!entry) {
    entry = { geometry: createTextGeometry(text, options), refs: 0, lastUsed: 0 };
    cache.set(key, entry);
    keyOf.set(entry.geometry, key);
  }
  entry.lastUsed = ++clock;
  return entry;
}

/** Drops the least recently used unreferenced entries while the cache is over its cap. */
function evict(): void {
  while (cache.size > TEXT_GEOMETRY_CACHE_MAX) {
    let oldest: [string, CacheEntry] | null = null;
    for (const pair of cache) {
      if (pair[1].refs === 0 && (oldest === null || pair[1].lastUsed < oldest[1].lastUsed)) oldest = pair;
    }
    if (!oldest) return;
    cache.delete(oldest[0]);
    keyOf.delete(oldest[1].geometry);
    oldest[1].geometry.dispose();
  }
}

/** The geometry for `text`, built or cached. Pair with releaseTextGeometry when done with it. */
export function acquireTextGeometry(text: string, options: TextGeometryOptions): BufferGeometry {
  const entry = entryFor(text, options);
  entry.refs += 1;
  return entry.geometry;
}

export function releaseTextGeometry(geometry: BufferGeometry): void {
  const key = keyOf.get(geometry);
  const entry = key === undefined ? undefined : cache.get(key);
  if (!entry) {
    geometry.dispose(); // not ours any more (evicted meanwhile): nobody else will
    return;
  }
  entry.refs = Math.max(0, entry.refs - 1);
  evict();
}

/** Builds `text` into the cache so the screen that needs it finds it ready. */
export function warmTextGeometry(text: string, options: TextGeometryOptions): void {
  entryFor(text, options);
  evict();
}
