#!/usr/bin/env node
// Generates src/core/navigation/tab-icon-drawings.ts: the brush-stroke reveal for the active tab
// icons. Each icon is the exact Ionicons glyph (its fill path) plus open stroke paths that trace
// the glyph's own contours in a hand-drawn order, with a per-stroke speed profile.
//
//   node motion/scripts/tab-icon-strokes.mjs            # write the TS data file
//   node motion/scripts/tab-icon-strokes.mjs --preview  # also write frame sheets to motion/qa/brush
//
// How a stroke is specified (STROKES below): a contour of the glyph, the point it starts from
// (nearest outline point to `from`, in the glyph's 512-unit SVG box), the direction it runs
// (+1 follows the font's point order, -1 the reverse) and where it stops (`to`; omitted, it runs
// the whole loop). `after` is the delay (ms) from the previous stroke's start.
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
/** Brush width in glyph units, centred on the outline and clipped to the glyph (so about half
 *  shows): 56 units is 2.6 dp at 24 dp, 1.3 dp of it inside the silhouette. */
const BRUSH_WIDTH = 56;
/** Whole reveal (ms): strokes, then the fill floods in over the last FILL_MS. */
const TOTAL_MS = 250;
const FILL_MS = 70;
/** Default gap (ms) between stroke starts. */
const STAGGER_MS = 40;
/** Time samples stored per stroke. */
const KNOTS = 13;

/**
 * Drawing order per glyph. Coordinates are in the 512 box (y down), read off the glyph sheets
 * this script's --preview writes.
 */
const STROKES = {
  home: {
    codepoint: 0xf382,
    strokes: [
      // Roof: from the peak down the left slope, then (a beat later) down the right through the
      // chimney; both meet under the peak.
      { contour: 0, from: [256, 31], to: [256, 66], dir: -1 },
      { contour: 0, from: [256, 31], to: [256, 66], dir: 1, after: 30 },
      // Walls: from the gable down each side, along the floor, into the doorway.
      { contour: 1, from: [256, 103], to: [256, 320], dir: -1 },
      { contour: 1, from: [256, 103], to: [256, 320], dir: 1, after: 30 },
    ],
  },
  wallet: {
    codepoint: 0xf625,
    strokes: [
      // Body: from the top-left corner down, along the bottom, up the right, into the slot.
      { contour: 0, from: [33, 142], to: [146, 116], dir: -1 },
      // Flap: from the same corner over the top and back along the slot.
      { contour: 0, from: [33, 142], to: [146, 116], dir: 1 },
      // Clasp.
      { contour: 1, from: [361, 257], dir: -1 },
    ],
  },
  card: {
    codepoint: 0xf1e7,
    strokes: [
      // Top band: up from its bottom-left corner, across, and back.
      { contour: 0, from: [32, 162], dir: 1 },
      // Body: from the top-left corner, both ways round to the bottom-right corner.
      { contour: 1, from: [32, 222], to: [448, 426], dir: -1 },
      { contour: 1, from: [32, 222], to: [448, 426], dir: 1, after: 30 },
      // Chip.
      { contour: 2, from: [119, 270], dir: 1 },
    ],
  },
  settings: {
    codepoint: 0xf56b,
    strokes: [
      // Gear: from the top tooth both ways round to the bottom tooth.
      { contour: 0, from: [256, 26], to: [257, 485], dir: -1 },
      { contour: 0, from: [256, 26], to: [257, 485], dir: 1, after: 30 },
      // Ring, then hub.
      { contour: 1, from: [256, 177], dir: -1, after: 50 },
      { contour: 2, from: [256, 208], dir: -1 },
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
  const d = drawn.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('');
  return { d, pts: drawn, length, cost: T * step, ease };
}

/** Lay the strokes out in time: staggered starts, one brush speed, last stroke ends at TOTAL - FILL/2. */
function schedule(strokes, specs) {
  const starts = [];
  specs.forEach((s, i) => starts.push(i === 0 ? 0 : starts[i - 1] + (s.after ?? STAGGER_MS)));
  const strokeEnd = TOTAL_MS - FILL_MS / 2;
  // ms per unit of cost so that the latest stroke ends at strokeEnd.
  let lo = 0;
  let hi = 10;
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    const end = Math.max(...strokes.map((s, i) => starts[i] + s.cost * mid));
    if (end > strokeEnd) hi = mid;
    else lo = mid;
  }
  return strokes.map((s, i) => ({ startMs: r2(starts[i]), durationMs: r2(s.cost * lo) }));
}

const drawings = {};
for (const [name, spec] of Object.entries(STROKES)) {
  const g = glyph(spec.codepoint);
  const strokes = spec.strokes.map((s) => buildStroke(walk(g.contours[s.contour], s)));
  const timing = schedule(strokes, spec.strokes);
  drawings[name] = {
    glyph: g.d,
    strokes: strokes.map((s, i) => ({ d: s.d, length: r2(s.length), ...timing[i], ease: s.ease.map(r3) })),
    debug: strokes,
  };
}

// --- TS data file ---
const lines = [];
lines.push('// Generated by motion/scripts/tab-icon-strokes.mjs from Ionicons.ttf. Edit the script, not this file.');
lines.push('');
lines.push('/** One brush stroke: an open path traced along the glyph outline, in drawing order. */');
lines.push('export type BrushStroke = {');
lines.push('  /** Open path in the 512-unit glyph box. */');
lines.push('  d: string;');
lines.push('  /** Its length in glyph units (the dash length to animate). */');
lines.push('  length: number;');
lines.push('  /** When it starts and how long it takes, in ms of the reveal. */');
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
lines.push('  /** Glyph box (units); the baseline sits at 448, as Ionicons draws it. */');
lines.push('  box: 512,');
lines.push('  /** Top of the viewBox (units): the Ionicons Text line starts at the hhea ascender, this much');
lines.push('   *  above the box, so the finished drawing lands where the font glyph does. */');
lines.push(`  viewBoxTop: ${-LINE_SHIFT},`);
lines.push(`  /** Stroke width (units), centred on the outline and clipped to the glyph. */`);
lines.push(`  width: ${BRUSH_WIDTH},`);
lines.push('  /** Whole reveal (ms); the fill floods in over the last `fillMs`. */');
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
    lines.push(`        d: '${s.d}',`);
    lines.push(`        length: ${s.length},`);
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
console.log(`wrote ${path.relative(repo, OUT)}`);
for (const [name, dr] of Object.entries(drawings)) {
  console.log(
    name.padEnd(9),
    dr.strokes.map((s) => `${s.startMs}+${s.durationMs}ms (${Math.round(s.length)}u, ${s.d.split('L').length} pts)`).join('  '),
  );
}

// --- Frame sheets (--preview): the reveal at 24 dp ×8, every 25 ms, as the app should draw it ---
if (process.argv.includes('--preview')) {
  const { Resvg } = require('@resvg/resvg-js');
  const dir = path.join(repo, 'motion/qa/brush');
  fs.mkdirSync(dir, { recursive: true });
  const at = (s, ms) => {
    const t = Math.min(Math.max((ms - s.startMs) / s.durationMs, 0), 1);
    const x = t * (KNOTS - 1);
    const k = Math.min(Math.floor(x), KNOTS - 2);
    return s.ease[k] + (s.ease[k + 1] - s.ease[k]) * (x - k);
  };
  const frames = [];
  for (let ms = 0; ms <= TOTAL_MS + 25; ms += 25) frames.push(ms);
  const cell = 200;
  const cols = frames.length;
  let body = '';
  Object.entries(drawings).forEach(([name, dr], row) => {
    frames.forEach((ms, col) => {
      const fill = Math.min(Math.max((ms - (TOTAL_MS - FILL_MS)) / FILL_MS, 0), 1);
      const id = `c-${name}-${col}`;
      let strokes = '';
      for (const s of dr.strokes) {
        const f = at(s, ms);
        if (f <= 0) continue;
        strokes += `<path d="${s.d}" fill="none" stroke="#fff" stroke-width="${BRUSH_WIDTH}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${s.length} ${s.length}" stroke-dashoffset="${s.length * (1 - f)}"/>`;
      }
      body += `<g transform="translate(${col * cell + 20} ${row * cell + 30}) scale(${160 / 512})">`;
      body += '<rect x="-64" y="-64" width="640" height="640" rx="320" fill="#1E3A5F"/>';
      body += `<clipPath id="${id}"><path d="${dr.glyph}"/></clipPath>`;
      body += `<g clip-path="url(#${id})">${strokes}</g>`;
      body += `<path d="${dr.glyph}" fill="#fff" opacity="${fill}"/>`;
      body += '</g>';
      if (row === 0) body += `<text x="${col * cell + 100}" y="18" font-size="16" text-anchor="middle" font-family="Helvetica" fill="#334155">${ms} ms</text>`;
    });
  });
  const W = cols * cell;
  const H = Object.keys(drawings).length * cell + 20;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#f1f5f9"/>${body}</svg>`;
  fs.writeFileSync(path.join(dir, 'reveal-frames.png'), new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng());
  // Speed along each stroke: thicker, warmer dots where the brush is slow.
  let paths = '';
  Object.entries(drawings).forEach(([name, dr], col) => {
    paths += `<g transform="translate(${col * 560 + 24} 24)"><path d="${dr.glyph}" fill="#e2e8f0"/>`;
    dr.strokes.forEach((s, si) => {
      const hue = [350, 215, 140, 35, 270][si % 5];
      paths += `<path d="${s.d}" fill="none" stroke="hsl(${hue} 70% 45%)" stroke-width="3"/>`;
      for (let k = 1; k < KNOTS; k++) {
        // A dot every 1/(KNOTS-1) of the stroke's time: close together where it is slow.
        const target = s.ease[k] * s.length;
        let acc = 0;
        const p = dr.debug[si].pts;
        for (let i = 1; i < p.length; i++) {
          const seg = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
          if (acc + seg >= target) {
            const t = (target - acc) / seg;
            paths += `<circle cx="${p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t}" cy="${p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t}" r="6" fill="hsl(${hue} 70% 45%)"/>`;
            break;
          }
          acc += seg;
        }
      }
      const [sx, sy] = dr.debug[si].pts[0];
      paths += `<text x="${sx + 8}" y="${sy - 8}" font-size="28" font-family="Helvetica" fill="hsl(${hue} 70% 35%)">${si + 1}</text>`;
    });
    paths += '</g>';
  });
  const svg2 = `<svg xmlns="http://www.w3.org/2000/svg" width="${4 * 560}" height="560" viewBox="0 0 ${4 * 560} 560"><rect width="100%" height="100%" fill="#fff"/>${paths}</svg>`;
  fs.writeFileSync(path.join(dir, 'stroke-order.png'), new Resvg(svg2, { font: { loadSystemFonts: true } }).render().asPng());
  console.log(`wrote ${path.relative(repo, dir)}/reveal-frames.png, stroke-order.png`);
}
