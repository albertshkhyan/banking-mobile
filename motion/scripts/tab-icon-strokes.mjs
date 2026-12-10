#!/usr/bin/env node
// Generates src/core/navigation/tab-icon-drawings.ts: the brush-drawn reveal of the active tab
// icons. Each icon is the exact Ionicons glyph (its fill path) plus brush strokes that trace the
// glyph's own contours in a hand-drawn order.
//
//   node motion/scripts/tab-icon-strokes.mjs            # write the TS data file
//   node motion/scripts/tab-icon-strokes.mjs --preview  # also write frame sheets to motion/qa/brush
//
// A stroke (STROKES below) is a contour of the glyph, the point it starts from (nearest outline
// point to `from`, in the glyph's 512-unit SVG box), the direction it runs (+1 follows the font's
// point order, -1 the reverse) and where it stops (`to`; omitted, it runs the whole loop). It
// starts `after` ms after the previous stroke starts, or `afterEnd` ms after it ends (negative:
// that much before).
//
// Each stroke is drawn as a tapered filled shape (thin where the brush touches down, a little
// wider through the middle, thin again as it lifts) laid along its centreline. The app reveals
// the shape through a mask: the centreline stroked wide, its strokeDashoffset running from the
// length to 0. A dot at the head, as wide as the brush there, is the visible brush tip.
//
// Speed: the brush accelerates out of its start, runs fastest along straight stretches and slows
// where the outline bends (turn angle per unit length, smoothed), then eases into the end. Each
// stroke stores its arc-length fraction at evenly spaced times, which the app interpolates.
//
// opentype.js and @resvg/resvg-js come from the motion-graphics-mcp checkout named in .mcp.json,
// as build.mjs does, so the app gains no dependency.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const mcpConfig = JSON.parse(fs.readFileSync(path.join(repo, '.mcp.json'), 'utf8'));
const mgmHome = path.resolve(path.dirname(mcpConfig.mcpServers['motion-graphics'].args[0]), '..', '..', '..');
const require = createRequire(path.join(mgmHome, 'node_modules', 'noop.js'));
const opentype = require('opentype.js');

const FONT = path.join(repo, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf');
const OUT = path.join(repo, 'src/core/navigation/tab-icon-drawings.ts');

/** Font units to the glyph's SVG box: Ionicons draws in a 512 box with the baseline at 448. */
const BASELINE = 448;
/** Brush width at its widest (glyph units), centred on the outline and clipped to the glyph, so
 *  about half shows: 60 units is 2.8 dp at 24 dp, 1.4 dp of it inside the silhouette. */
const BRUSH_WIDTH = 60;
/** Width where the brush touches down and where it lifts, as a share of the full width, and over
 *  how many units it swells to full width and thins out again. */
const TIP_SCALE = 0.3;
const LIFT_SCALE = 0.25;
const TAPER_IN = 60;
const TAPER_OUT = 80;
/** The mask's stroke: a little wider than the brush so it uncovers the whole shape. */
const MASK_WIDTH = BRUSH_WIDTH + 4;
/** Spacing (units) of the brush-tip samples the app reads its head position and width from. */
const TIP_STEP = 8;
/** Drawing window (ms) from the moment the circle is halfway up: strokes land FILL_MS / 4 before
 *  its end, and the fill floods in over the last FILL_MS. */
const TOTAL_MS = 230;
const FILL_MS = 60;
/** Default gap (ms) between stroke starts. */
const STAGGER_MS = 40;
/** Time samples stored per stroke. */
const KNOTS = 13;

/**
 * Drawing order per glyph: each outline is one continuous gesture. Coordinates are in the 512 box
 * (y down), read off the glyph sheets in motion/qa/brush.
 */
const STROKES = {
  wallet: {
    codepoint: 0xf625,
    strokes: [
      // The outer shape in one gesture: from the top-left corner down, along the bottom, up the
      // right side, into and out of the slot, over the flap and back to the corner.
      { contour: 0, from: [33, 142], dir: -1 },
      // Then a short stroke for the clasp, as the outline closes.
      { contour: 1, from: [361, 257], dir: -1, afterEnd: -15 },
    ],
  },
  home: {
    codepoint: 0xf382,
    strokes: [
      // Roof: from the left eave up to the peak, over the chimney, down to the right eave and back
      // along the underside.
      { contour: 0, from: [20, 268], dir: 1 },
      // Walls: from the gable down the left wall, along the floor and through the doorway, up the
      // right wall and back to the gable.
      { contour: 1, from: [256, 103], dir: -1, after: 45 },
    ],
  },
  card: {
    codepoint: 0xf1e7,
    strokes: [
      // Top band: up from its bottom-left corner, across, and back.
      { contour: 0, from: [32, 162], dir: 1 },
      // Body: from its top-left corner down, along the bottom, up the right and back across.
      { contour: 1, from: [32, 222], dir: -1, after: 45 },
      // Chip, as the body closes.
      { contour: 2, from: [119, 270], dir: 1, afterEnd: -20 },
    ],
  },
  settings: {
    codepoint: 0xf56b,
    strokes: [
      // Gear: from the top tooth clockwise, every tooth in one gesture.
      { contour: 0, from: [256, 26], dir: 1 },
      // Ring, then hub, as the gear closes.
      { contour: 1, from: [256, 177], dir: -1, afterEnd: -40 },
      { contour: 2, from: [256, 208], dir: -1, after: 30 },
    ],
  },
};

// ---------------------------------------------------------------------------------------------

const buf = fs.readFileSync(FONT);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
/** A Text line starts at the font's hhea ascender, so the Ionicons glyph sits this many units
 *  lower than in its 512 box; the drawing's viewBox moves by the same amount to line up. */
const LINE_SHIFT = font.tables.hhea.ascender - BASELINE;
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

/** The glyph as an SVG path (512 box) and its contours flattened to ~1 unit polylines. */
function glyph(codepoint) {
  const cmds = font.charToGlyph(String.fromCodePoint(codepoint)).path.commands;
  const Y = (y) => BASELINE - y;
  let d = '';
  const contours = [];
  let pts = null;
  let last = null;
  for (const c of cmds) {
    if (c.type === 'M') {
      pts = [[c.x, Y(c.y)]];
      contours.push(pts);
      d += `M${r2(c.x)} ${r2(Y(c.y))}`;
    } else if (c.type === 'L') {
      const n = Math.max(1, Math.ceil(Math.hypot(c.x - last[0], Y(c.y) - last[1])));
      for (let i = 1; i <= n; i++) pts.push([last[0] + ((c.x - last[0]) * i) / n, last[1] + ((Y(c.y) - last[1]) * i) / n]);
      d += `L${r2(c.x)} ${r2(Y(c.y))}`;
    } else if (c.type === 'Q') {
      const [x0, y0] = last;
      const [x1, y1, x2, y2] = [c.x1, Y(c.y1), c.x, Y(c.y)];
      const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1)));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        pts.push([u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]);
      }
      d += `Q${r2(x1)} ${r2(y1)} ${r2(x2)} ${r2(y2)}`;
    } else if (c.type === 'C') {
      throw new Error('cubic outlines are not expected in a TrueType font');
    } else if (c.type === 'Z') {
      d += 'Z';
      // Close the polyline back to its first point.
      const [fx, fy] = pts[0];
      const n = Math.ceil(Math.hypot(fx - last[0], fy - last[1]));
      for (let i = 1; i <= n; i++) pts.push([last[0] + ((fx - last[0]) * i) / n, last[1] + ((fy - last[1]) * i) / n]);
      pts.pop(); // the first point again
      continue;
    }
    last = pts[pts.length - 1];
  }
  // Drop duplicate neighbours.
  return {
    d,
    contours: contours.map((c) => c.filter((p, i) => i === 0 || Math.hypot(p[0] - c[i - 1][0], p[1] - c[i - 1][1]) > 1e-6)),
  };
}

const nearest = (pts, [x, y]) => {
  let best = 0;
  let bestD = Infinity;
  pts.forEach(([px, py], i) => {
    const dd = (px - x) ** 2 + (py - y) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  });
  if (Math.sqrt(bestD) > 12) throw new Error(`no outline point near ${x},${y} (closest ${Math.sqrt(bestD).toFixed(1)} away)`);
  return best;
};

/** The part of a closed polyline from `from` to `to` (or the whole loop) in direction `dir`. */
function walk(pts, spec) {
  const n = pts.length;
  const a = nearest(pts, spec.from);
  const b = spec.to ? nearest(pts, spec.to) : a;
  const out = [pts[a]];
  let i = a;
  do {
    i = (i + spec.dir + n) % n;
    out.push(pts[i]);
  } while (i !== b);
  return out;
}

/** Ramer–Douglas–Peucker: the polyline's corners within `eps` units. */
function simplify(pts, eps) {
  // A closed loop (ends on its start): simplify each half, split at the point farthest away.
  const [fx, fy] = pts[0];
  const [lx, ly] = pts[pts.length - 1];
  if (Math.hypot(lx - fx, ly - fy) < 1e-6 && pts.length > 3) {
    let far = 1;
    pts.forEach(([x, y], i) => {
      if (Math.hypot(x - fx, y - fy) > Math.hypot(pts[far][0] - fx, pts[far][1] - fy)) far = i;
    });
    return [...simplify(pts.slice(0, far + 1), eps).slice(0, -1), ...simplify(pts.slice(far), eps)];
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s];
    const [bx, by] = pts[e];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = -1;
    let worstD = 0;
    for (let i = s + 1; i < e; i++) {
      const dd = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (dd > worstD) {
        worstD = dd;
        worst = i;
      }
    }
    if (worstD > eps) {
      keep[worst] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const polylineLength = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Resample at an even spacing (units). */
function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    let [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    let seg = Math.hypot(x1 - x0, y1 - y0);
    while (carry + seg >= step) {
      const t = (step - carry) / seg;
      x0 += (x1 - x0) * t;
      y0 += (y1 - y0) * t;
      out.push([x0, y0]);
      seg = Math.hypot(x1 - x0, y1 - y0);
      carry = 0;
    }
    carry += seg;
  }
  if (carry > step * 0.25) out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Time cost of each step along the stroke: 1 on a straight, up to ~2.6 in a tight corner, with a
 * slower start (the brush picking up speed) and a gentle stop.
 */
function speedProfile(pts, step) {
  const n = pts.length;
  const turn = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    const b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    let t = Math.abs(b - a);
    if (t > Math.PI) t = 2 * Math.PI - t;
    turn[i] = t;
  }
  // Bend density (radians per unit), smoothed over about ±20 units so the brush starts slowing
  // before a corner and picks up after it.
  const sigma = 10 / step;
  const half = Math.ceil(sigma * 2.5);
  const weights = Array.from({ length: half * 2 + 1 }, (_, k) => Math.exp(-((k - half) ** 2) / (2 * sigma * sigma)));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const total = n * step;
  const ramp = Math.min(48, total / 4);
  const cost = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let b = 0;
    for (let k = -half; k <= half; k++) {
      const j = i + k;
      if (j >= 0 && j < n) b += turn[j] * weights[k + half];
    }
    const bend = b / wsum / step;
    const s = i * step;
    const ease = (x) => x * x * (3 - 2 * x);
    const startFactor = 0.45 + 0.55 * ease(Math.min(s / ramp, 1));
    const endFactor = 0.7 + 0.3 * ease(Math.min((total - s) / ramp, 1));
    const v = (1 / (1 + 40 * bend)) * startFactor * endFactor;
    cost[i] = 1 / v;
  }
  return cost;
}

const smooth = (x) => x * x * (3 - 2 * x);

/** Brush width (units) `s` units into a stroke `length` long. */
function brushWidth(s, length) {
  const tin = Math.min(TAPER_IN, length * 0.3);
  const tout = Math.min(TAPER_OUT, length * 0.3);
  const down = TIP_SCALE + (1 - TIP_SCALE) * smooth(Math.min(Math.max(s / tin, 0), 1));
  const lift = LIFT_SCALE + (1 - LIFT_SCALE) * smooth(Math.min(Math.max((length - s) / tout, 0), 1));
  const belly = 0.88 + 0.12 * Math.sin((Math.PI * Math.min(Math.max(s, 0), length)) / length);
  return BRUSH_WIDTH * belly * down * lift;
}

/** The point `s` units along a polyline. */
function pointAt(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + seg >= s) {
      const t = seg ? (s - acc) / seg : 0;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    }
    acc += seg;
  }
  return pts[pts.length - 1];
}

const unit = ([x, y]) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/** The tapered brush shape along a centreline: both offset edges plus a round cap at each end. */
function brushShape(drawn, length) {
  const step = 3;
  const P = resample(drawn, step);
  if (Math.hypot(P[P.length - 1][0] - drawn[drawn.length - 1][0], P[P.length - 1][1] - drawn[drawn.length - 1][1]) > 1e-6) {
    P.push(drawn[drawn.length - 1]);
  }
  const n = P.length;
  const left = [];
  const right = [];
  const tangents = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(i - 1, 0)];
    const b = P[Math.min(i + 1, n - 1)];
    const t = unit([b[0] - a[0], b[1] - a[1]]);
    tangents.push(t);
    let scale = 1;
    if (i > 0 && i < n - 1) {
      // Keep the width through a corner: offset along the bisector by w / 2 / cos(half angle).
      const d1 = unit([P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]]);
      const d2 = unit([P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]]);
      const cosHalf = Math.sqrt(Math.max((1 + d1[0] * d2[0] + d1[1] * d2[1]) / 2, 0));
      scale = 1 / Math.max(cosHalf, 0.6);
    }
    const w = (brushWidth(Math.min(i * step, length), length) / 2) * scale;
    const nx = -t[1];
    const ny = t[0];
    left.push([P[i][0] + nx * w, P[i][1] + ny * w]);
    right.push([P[i][0] - nx * w, P[i][1] - ny * w]);
  }
  const cap = (c, t, r, from) => {
    // Half circle round `c`, from the `from` side (+1 left, -1 right) through the direction `t`.
    const out = [];
    const nx = -t[1] * from;
    const ny = t[0] * from;
    for (let k = 1; k < 8; k++) {
      const a = (Math.PI * k) / 8;
      out.push([c[0] + (nx * Math.cos(a) + t[0] * Math.sin(a)) * r, c[1] + (ny * Math.cos(a) + t[1] * Math.sin(a)) * r]);
    }
    return out;
  };
  const tEnd = tangents[n - 1];
  const tStart = tangents[0];
  const ring = [
    ...simplify(left, 0.4),
    ...cap(P[n - 1], tEnd, brushWidth(length, length) / 2, 1),
    ...simplify(right, 0.4).reverse(),
    ...cap(P[0], [-tStart[0], -tStart[1]], brushWidth(0, length) / 2, 1),
  ];
  return ring.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('') + 'Z';
}

function buildStroke(pts) {
  const drawn = simplify(pts, 0.35);
  const length = polylineLength(drawn);
  const step = 2;
  const even = resample(drawn, step);
  const cost = speedProfile(even, step);
  // Cumulative time at each sample, then the arc-length fraction at evenly spaced times.
  const time = [0];
  for (let i = 1; i < even.length; i++) time.push(time[i - 1] + (cost[i - 1] + cost[i]) / 2);
  const T = time[time.length - 1];
  const ease = [];
  let j = 0;
  for (let k = 0; k < KNOTS; k++) {
    const t = (T * k) / (KNOTS - 1);
    while (j < time.length - 2 && time[j + 1] < t) j++;
    const f = time[j + 1] > time[j] ? (t - time[j]) / (time[j + 1] - time[j]) : 0;
    ease.push(Math.min(1, ((j + Math.min(Math.max(f, 0), 1)) * step) / ((even.length - 1) * step)));
  }
  ease[0] = 0;
  ease[KNOTS - 1] = 1;
  const centre = drawn.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('');
  // Brush tip samples: position and width every TIP_STEP units, the last one at the very end.
  const tip = [];
  const count = Math.ceil(length / TIP_STEP);
  for (let i = 0; i <= count; i++) {
    const s = Math.min(i * TIP_STEP, length);
    const [x, y] = pointAt(drawn, s);
    tip.push(r2(x), r2(y), r2(brushWidth(s, length)));
  }
  return { centre, shape: brushShape(drawn, length), tip, pts: drawn, length, cost: T * step, ease };
}

/** Lay the strokes out in time: one brush speed, the last stroke landing at TOTAL - FILL / 4. */
function schedule(strokes, specs) {
  const strokeEnd = TOTAL_MS - FILL_MS / 4;
  const lay = (k) => {
    const out = [];
    specs.forEach((spec, i) => {
      const durationMs = strokes[i].cost * k;
      let startMs = 0;
      if (i > 0) {
        const prev = out[i - 1];
        startMs =
          spec.afterEnd !== undefined
            ? prev.startMs + prev.durationMs + spec.afterEnd
            : prev.startMs + (spec.after ?? STAGGER_MS);
      }
      out.push({ startMs: Math.max(startMs, 0), durationMs });
    });
    return out;
  };
  // ms per unit of cost so that the latest stroke ends at strokeEnd.
  let lo = 0;
  let hi = 10;
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    const end = Math.max(...lay(mid).map((t) => t.startMs + t.durationMs));
    if (end > strokeEnd) hi = mid;
    else lo = mid;
  }
  return lay(lo).map((t) => ({ startMs: r2(t.startMs), durationMs: r2(t.durationMs) }));
}

const drawings = {};
for (const [name, spec] of Object.entries(STROKES)) {
  const g = glyph(spec.codepoint);
  const strokes = spec.strokes.map((s) => buildStroke(walk(g.contours[s.contour], s)));
  const timing = schedule(strokes, spec.strokes);
  drawings[name] = {
    glyph: g.d,
    strokes: strokes.map((s, i) => ({
      mask: s.centre,
      length: r2(s.length),
      shape: s.shape,
      tip: s.tip,
      ...timing[i],
      ease: s.ease.map(r3),
    })),
    debug: strokes,
  };
}

// --- TS data file ---
const lines = [];
lines.push('// Generated by motion/scripts/tab-icon-strokes.mjs from Ionicons.ttf. Edit the script, not this file.');
lines.push('');
lines.push('/** One brush stroke along the glyph outline, in drawing order (all in the 512-unit glyph box). */');
lines.push('export type BrushStroke = {');
lines.push('  /** Open centreline, stroked BRUSH.maskWidth wide in the mask that reveals `shape`. */');
lines.push('  mask: string;');
lines.push('  /** Its length (the dash length to animate). */');
lines.push('  length: number;');
lines.push('  /** The tapered brush shape laid along the centreline (filled). */');
lines.push('  shape: string;');
lines.push('  /** Brush tip every BRUSH.tipStep units along the centreline: x, y, width, repeated. */');
lines.push('  tip: readonly number[];');
lines.push('  /** When it starts and how long it takes, in ms of the drawing window. */');
lines.push('  startMs: number;');
lines.push('  durationMs: number;');
lines.push('  /** Share of the length drawn at evenly spaced times through its duration (0 → 1). */');
lines.push('  ease: readonly number[];');
lines.push('};');
lines.push('');
lines.push('export type TabIconDrawing = {');
lines.push('  /** The glyph itself (filled, nonzero), in the same box: the finished icon and the clip. */');
lines.push('  glyph: string;');
lines.push('  strokes: readonly BrushStroke[];');
lines.push('};');
lines.push('');
lines.push('export const BRUSH = {');
lines.push('  /** Glyph box (units). */');
lines.push('  box: 512,');
lines.push('  /** Top of the viewBox (units): the Ionicons Text line starts at the hhea ascender, this much');
lines.push('   *  above the box, so the finished drawing lands where the font glyph does. */');
lines.push(`  viewBoxTop: ${-LINE_SHIFT},`);
lines.push('  /** Width (units) of the mask stroke that uncovers each brush shape. */');
lines.push(`  maskWidth: ${MASK_WIDTH},`);
lines.push('  /** Spacing (units) of the `tip` samples. */');
lines.push(`  tipStep: ${TIP_STEP},`);
lines.push('  /** Drawing window (ms) from the moment the circle is halfway up; the fill floods in over the');
lines.push('   *  last `fillMs`. */');
lines.push(`  totalMs: ${TOTAL_MS},`);
lines.push(`  fillMs: ${FILL_MS},`);
lines.push('} as const;');
lines.push('');
lines.push('/** Keyed by Ionicons glyph name (the filled, focused icon). */');
lines.push('export const TAB_ICON_DRAWINGS: Record<string, TabIconDrawing> = {');
for (const [name, dr] of Object.entries(drawings)) {
  lines.push(`  ${name}: {`);
  lines.push(`    glyph: '${dr.glyph}',`);
  lines.push('    strokes: [');
  for (const s of dr.strokes) {
    lines.push('      {');
    lines.push(`        mask: '${s.mask}',`);
    lines.push(`        length: ${s.length},`);
    lines.push(`        shape: '${s.shape}',`);
    lines.push(`        tip: [${s.tip.join(', ')}],`);
    lines.push(`        startMs: ${s.startMs},`);
    lines.push(`        durationMs: ${s.durationMs},`);
    lines.push(`        ease: [${s.ease.join(', ')}],`);
    lines.push('      },');
  }
  lines.push('    ],');
  lines.push('  },');
}
lines.push('};');
lines.push('');
fs.writeFileSync(OUT, lines.join('\n'));
console.log(`wrote ${path.relative(repo, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB)`);
for (const [name, dr] of Object.entries(drawings)) {
  console.log(
    name.padEnd(9),
    dr.strokes.map((s) => `${s.startMs}+${s.durationMs}ms (${Math.round(s.length)}u)`).join('  '),
  );
}

// --- Frame sheets (--preview): the app's technique (mask + dash offset, tip dot, clip, fill) ---
if (process.argv.includes('--preview')) {
  const { Resvg } = require('@resvg/resvg-js');
  const dir = path.join(repo, 'motion/qa/brush');
  fs.mkdirSync(dir, { recursive: true });
  const share = (s, ms) => {
    const t = Math.min(Math.max((ms - s.startMs) / s.durationMs, 0), 1);
    const x = t * (KNOTS - 1);
    const k = Math.min(Math.floor(x), KNOTS - 2);
    return s.ease[k] + (s.ease[k + 1] - s.ease[k]) * (x - k);
  };
  const tipAt = (s, at) => {
    const x = at / TIP_STEP;
    const k = Math.min(Math.floor(x), s.tip.length / 3 - 2);
    const f = Math.min(x - k, 1);
    const v = (o) => s.tip[k * 3 + o] + (s.tip[(k + 1) * 3 + o] - s.tip[k * 3 + o]) * f;
    return [v(0), v(1), v(2)];
  };
  const frame = (name, dr, ms, id) => {
    const fill = Math.min(Math.max((ms - (TOTAL_MS - FILL_MS)) / FILL_MS, 0), 1);
    let defs = `<clipPath id="c${id}"><path d="${dr.glyph}"/></clipPath>`;
    let body = '';
    dr.strokes.forEach((s, i) => {
      const f = share(s, ms);
      if (f <= 0 || ms >= TOTAL_MS) return;
      defs += `<mask id="m${id}-${i}" maskUnits="userSpaceOnUse" x="-64" y="-64" width="640" height="640"><path d="${s.mask}" fill="none" stroke="#fff" stroke-width="${MASK_WIDTH}" stroke-linejoin="round" stroke-dasharray="${s.length} ${s.length}" stroke-dashoffset="${s.length * (1 - f)}"/></mask>`;
      body += `<path d="${s.shape}" fill="#fff" mask="url(#m${id}-${i})"/>`;
      if (f < 1) {
        const [x, y, w] = tipAt(s, f * s.length);
        body += `<circle cx="${x}" cy="${y}" r="${w / 2}" fill="#fff"/>`;
      }
    });
    return { defs, body: `<g clip-path="url(#c${id})">${body}</g><path d="${dr.glyph}" fill="#fff" opacity="${fill}"/>` };
  };
  const sheet = (names, frames, cell, file) => {
    let defs = '';
    let body = '';
    names.forEach((name, row) => {
      const dr = drawings[name];
      frames.forEach((ms, col) => {
        const f = frame(name, dr, ms, `${row}-${col}`);
        defs += f.defs;
        const s = (cell * 0.8) / 512;
        body += `<g transform="translate(${col * cell} ${row * cell + 20})"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell / 2}" fill="#1E3A5F"/>`;
        body += `<g transform="translate(${cell * 0.1} ${cell * 0.1}) scale(${s}) translate(0 ${LINE_SHIFT})">${f.body}</g></g>`;
        if (row === 0) body += `<text x="${col * cell + cell / 2}" y="15" font-size="14" text-anchor="middle" font-family="Helvetica" fill="#334155">${ms} ms</text>`;
      });
    });
    const W = frames.length * cell;
    const H = names.length * cell + 20;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs><rect width="${W}" height="${H}" fill="#f1f5f9"/>${body}</svg>`;
    fs.writeFileSync(path.join(dir, file), new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng());
  };
  const every = (step) => Array.from({ length: Math.floor((TOTAL_MS + step) / step) + 1 }, (_, i) => i * step);
  sheet(Object.keys(drawings), every(20), 160, 'reveal-frames.png');
  sheet(['wallet'], every(10), 220, 'wallet-frames.png');
  // Stroke order and speed: dots at equal time steps, closer together where the brush slows.
  let paths = '';
  Object.entries(drawings).forEach(([name, dr], col) => {
    paths += `<g transform="translate(${col * 560 + 24} 24)"><path d="${dr.glyph}" fill="#e2e8f0"/>`;
    dr.strokes.forEach((s, si) => {
      const hue = [350, 215, 140, 35, 270][si % 5];
      paths += `<path d="${s.shape}" fill="hsl(${hue} 70% 45%)" fill-opacity="0.3"/><path d="${s.mask}" fill="none" stroke="hsl(${hue} 70% 40%)" stroke-width="2"/>`;
      for (let k = 1; k < KNOTS; k++) {
        const [x, y] = pointAt(dr.debug[si].pts, s.ease[k] * s.length);
        paths += `<circle cx="${x}" cy="${y}" r="6" fill="hsl(${hue} 70% 40%)"/>`;
      }
      const [sx, sy] = dr.debug[si].pts[0];
      paths += `<text x="${sx + 8}" y="${sy - 8}" font-size="28" font-family="Helvetica" fill="hsl(${hue} 70% 30%)">${si + 1}</text>`;
    });
    paths += '</g>';
  });
  const svg2 = `<svg xmlns="http://www.w3.org/2000/svg" width="${4 * 560}" height="560" viewBox="0 0 ${4 * 560} 560"><rect width="100%" height="100%" fill="#fff"/>${paths}</svg>`;
  fs.writeFileSync(path.join(dir, 'stroke-order.png'), new Resvg(svg2, { font: { loadSystemFonts: true } }).render().asPng());
  console.log(`wrote ${path.relative(repo, dir)}/reveal-frames.png, wallet-frames.png, stroke-order.png`);
}
