#!/usr/bin/env node
// Rebuilds the motion projects in this folder by driving motion-graphics-mcp over stdio,
// exactly as an agent does from Cursor or Claude Code: every step is an MCP tool call.
// The server binary and the workspace root are read from the repo's .mcp.json, so this
// script and the editor agents always talk to the same server with the same sandbox.
//
//   node motion/scripts/build.mjs --check              # connectivity + tool catalogue only
//   node motion/scripts/build.mjs [project ...]        # rebuild one or every project
//
// Each project ends with: a contact-sheet preview, a critique, an export-compatibility report,
// a verified MP4 and GIF render, the editable bundle, a timing spec and a scored QA report.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const motionDir = path.join(repo, 'motion');
const mcpConfig = JSON.parse(fs.readFileSync(path.join(repo, '.mcp.json'), 'utf8'));
const server = mcpConfig.mcpServers['motion-graphics'];
if (!server) throw new Error('.mcp.json has no "motion-graphics" server');

// The MCP SDK ships with the motion-graphics-mcp checkout; import it from there so this repo
// needs no extra dependency.
const serverEntry = server.args[0];
const mgmHome = path.resolve(path.dirname(serverEntry), '..', '..', '..');
const sdk = (p) => import(pathToFileURL(path.join(mgmHome, 'node_modules/@modelcontextprotocol/sdk', p)).href);
const { Client } = await sdk('dist/esm/client/index.js');
const { StdioClientTransport } = await sdk('dist/esm/client/stdio.js');

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const only = args.filter((a) => !a.startsWith('--'));

const transport = new StdioClientTransport({
  command: server.command === 'node' ? process.execPath : server.command,
  args: server.args,
  env: { ...process.env, ...(server.env ?? {}) },
  stderr: 'inherit',
});
const client = new Client({ name: 'banking-mobile-motion', version: '0.1.0' });
await client.connect(transport);

async function callRaw(name, params = {}) {
  const r = await client.callTool({ name, arguments: params }, undefined, { timeout: 15 * 60_000 });
  const s = r.structuredContent ?? {};
  if (r.isError) throw new Error(`${name} failed: ${JSON.stringify(s.error ?? r.content)}`);
  for (const w of s.warnings ?? []) console.log(`    warning (${name}): ${w}`);
  return r;
}

async function call(name, params = {}) {
  const r = await callRaw(name, params);
  const s = r.structuredContent ?? {};
  return s.data ?? s;
}

/** Saves the first image a tool returned (e.g. preview_lottie's contact sheet) to `file`. */
function saveImage(result, file) {
  const img = (result.content ?? []).find((c) => c.type === 'image');
  if (!img) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(img.data, 'base64'));
  return true;
}

function findLayer(layers, pred) {
  for (const l of layers) {
    if (pred(l)) return l;
    if (l.type === 'group') {
      const hit = findLayer(l.children ?? [], pred);
      if (hit) return hit;
    }
  }
  return null;
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

// ---------------------------------------------------------------------------
// Icons on the template's 24 px grid (centred on the origin, round strokes).
// The template only knows home/search/heart/user/bell/plus, so the banking icons are patched
// onto its layers after it has been applied. In the app the tab bar keeps using the Ionicons
// that app/(tabs)/_layout.tsx already declares; these are only for the design preview.

function gearPath(teeth = 8, outer = 10, inner = 7.6) {
  const pts = [];
  const step = (Math.PI * 2) / (teeth * 4);
  const radii = [inner, outer, outer, inner];
  for (let i = 0; i < teeth * 4; i++) {
    const r = radii[i % 4];
    const a = i * step - Math.PI / 2 - step / 2;
    pts.push(`${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`);
  }
  const ring = `M${pts[0]} L${pts.slice(1).join(' L')} Z`;
  const hub = 'M0 -3.2 C1.77 -3.2 3.2 -1.77 3.2 0 C3.2 1.77 1.77 3.2 0 3.2 C-1.77 3.2 -3.2 1.77 -3.2 0 C-3.2 -1.77 -1.77 -3.2 0 -3.2 Z';
  return `${ring} ${hub}`;
}

const BANK_ICONS = {
  home: 'M-10 -1 L0 -10 L10 -1 M-7.5 -3 L-7.5 9 L7.5 9 L7.5 -3',
  wallet: 'M-10 -5 L-10 7 C-10 8.1 -9.1 9 -8 9 L8 9 C9.1 9 10 8.1 10 7 L10 -3 C10 -4.1 9.1 -5 8 -5 Z M-10 -5 L-10 -7 C-10 -8.1 -9.1 -9 -8 -9 L5 -9 C6.1 -9 7 -8.1 7 -7 L7 -5 M4 2 L10 2',
  card: 'M-9 -7 L9 -7 C10.1 -7 11 -6.1 11 -5 L11 5 C11 6.1 10.1 7 9 7 L-9 7 C-10.1 7 -11 6.1 -11 5 L-11 -5 C-11 -6.1 -10.1 -7 -9 -7 Z M-11 -2.5 L11 -2.5 M-7 3.5 L-2 3.5',
  gear: gearPath(),
};

// ---------------------------------------------------------------------------
// Projects. Add a new animation as another entry: create it, apply presets, patch layers,
// and return the render target. The common tail (preview, critique, render, export, QA) runs
// for every project.

const PROJECTS = {
  // Floating bottom navigation whose notch follows the active tab.
  // Tab order matches app/(tabs)/_layout.tsx: Home, Accounts, Cards, Settings.
  // The sequence visits adjacent and non-adjacent tabs: 0→2 (jump), 2→1, 1→3 (jump), 3→0 (far jump).
  async 'bottom-nav-notch'() {
    const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
    await fresh('bottom-nav-notch', {
      name: 'Banking bottom nav notch',
      description: 'Floating tab bar for banking-mobile: Home, Accounts, Cards, Settings. Source of truth for the Reanimated implementation in src/core/navigation/banking-tab-bar.tsx.',
      width: 1080,
      height: 1920,
      fps: 60,
      duration: 4.6,
      background: theme.screen,
    });
    await call('apply_animation_preset', {
      presetId: 'ui-bottom-nav-notch',
      params: {
        icons: ['home', 'search', 'heart', 'user'],
        sequence: [0, 2, 1, 3, 0],
        hold: 0.9,
        move: 0.45,
        barColor: theme.bar,
        accent: theme.accent,
        iconColor: theme.icon,
        screenColor: theme.screen,
      },
    });
    // Swap the placeholder icons for banking ones (inactive copy in the bar, active copy in the bubble).
    const comp = await call('inspect_project', { compositionId: 'main' });
    const swaps = [
      ['search', 'wallet', 'Accounts'],
      ['heart', 'card', 'Cards'],
      ['user', 'gear', 'Settings'],
    ];
    for (const [from, to, label] of swaps) {
      for (const prefix of ['Icon', 'Active']) {
        const layer = findLayer(comp.layers, (l) => l.name === `${prefix} ${from}`);
        if (!layer) throw new Error(`template layer "${prefix} ${from}" not found`);
        await call('update_layer', { layerId: layer.id, patch: { name: `${prefix} ${to} (${label})`, shape: { d: BANK_ICONS[to] } } });
      }
    }
    const home = findLayer(comp.layers, (l) => l.name === 'Icon home');
    if (home) await call('update_layer', { layerId: home.id, patch: { name: 'Icon home (Home)' } });
    await call('add_marker', { time: 0, label: 'tab-0', kind: 'event' });
    return { target: 'main', scale: 0.5 };
  },
};

// ---------------------------------------------------------------------------
// Intro: the bank mark builds itself (foundation, columns, roof), then the wordmark and tagline
// rise in. Only the mark ships as Lottie; the words stay native Text in the app (system font,
// accessible, translatable) and follow this design's timing spec. In the design the words use
// Poppins, the engine's built-in font, as a stand-in for the system font.

/** Intro timing in seconds. The app's intro-timing.ts quotes the same numbers. */
const INTRO = {
  tileIn: [0, 0.4],
  ripple: [0.15, 0.8],
  base: [0.3, 0.6],
  columns: { start: 0.45, step: 0.06, duration: 0.3 },
  roof: [0.75, 1.15],
  pulse: [1.15, 1.27, 1.5],
  title: [1.05, 1.55],
  tagline: [1.3, 1.8],
  markEnd: 1.6,
  end: 2.2,
  reducedFade: [0, 0.3],
};

/** bank-building.svg, 48×48 viewBox, 4-unit round strokes. */
const BANK = {
  base: 'M6 44H42',
  columns: ['M12 36V22', 'M20 36V22', 'M28 36V22', 'M36 36V22'],
  roof: 'M24 4L40 14H8L24 4Z',
};

const kf = (time, value, easing = 'linear') => ({ time, value, easing });

/**
 * Adds the bank mark (tile, ripple, icon) centred at [cx, cy]; `u` is design pixels per dp.
 * `animated: false` draws it complete and fades it in, for the reduced-motion composition.
 */
async function addBankMark(compositionId, theme, [cx, cy], u, { animated = true } = {}) {
  const on = (layer, track, keyframes) => call('animate_property', { compositionId, layerId: layer.id, property: track, keyframes });
  const stroke = (extra = {}) => ({ paint: theme.onBrand, width: 4, lineCap: 'round', lineJoin: 'round', ...extra });

  let ripple = null;
  if (animated) {
    ripple = await call('add_layer', { compositionId, type: 'shape', layer: { name: 'Ripple', shape: { kind: 'ellipse', width: 88 * u, height: 88 * u }, fill: null, stroke: { paint: theme.onBrand, width: 2 * u }, opacity: 0, transform: { position: [cx, cy] } } });
    const [r0, r1] = INTRO.ripple;
    await on(ripple, 'transform.scale', [kf(r0, [1, 1], 'easeOutCubic'), kf(r1, [1.7, 1.7])]);
    await on(ripple, 'opacity', [kf(r0, 0, 'easeOutSine'), kf(r0 + 0.1, 0.45, 'easeOutCubic'), kf(r1, 0)]);
  }

  const tile = await call('add_layer', { compositionId, type: 'shape', layer: { name: 'Tile', shape: { kind: 'rect', width: 88 * u, height: 88 * u, cornerRadius: 24 * u }, fill: theme.tileOnBrand, transform: { position: [cx, cy] } } });
  const icon = await call('add_layer', { compositionId, type: 'group', layer: { name: 'Bank icon', parentId: tile.id, transform: { position: [0, 0], scale: [u, u] } } });
  const path = (name, d, extra = {}) =>
    call('add_layer', { compositionId, type: 'shape', groupId: icon.id, layer: { name, shape: { kind: 'path', d }, fill: null, stroke: stroke(extra.stroke), transform: { position: [-24, -24] }, inPoint: extra.inPoint ?? 0 } });

  if (!animated) {
    for (const [i, d] of [BANK.base, ...BANK.columns, BANK.roof].entries()) await path(`Part ${i + 1}`, d);
    const [f0, f1] = INTRO.reducedFade;
    await on(tile, 'opacity', [kf(f0, 0, 'easeOutCubic'), kf(f1, 1)]);
    await on(icon, 'opacity', [kf(f0, 0, 'easeOutCubic'), kf(f1, 1)]);
    return { tile, icon };
  }

  // Tile: pops in with overshoot, then one small pulse when the roof lands.
  const [t0, t1] = INTRO.tileIn;
  const [p0, p1, p2] = INTRO.pulse;
  await on(tile, 'transform.scale', [kf(t0, [0.6, 0.6], 'easeOutBack'), kf(t1, [1, 1], 'hold'), kf(p0, [1, 1], 'easeOutSine'), kf(p1, [1.05, 1.05], 'easeInOutSine'), kf(p2, [1, 1])]);
  await on(tile, 'opacity', [kf(t0, 0, 'easeOutCubic'), kf(t0 + 0.25, 1)]);

  // Foundation draws outward from the centre.
  const [b0, b1] = INTRO.base;
  const base = await path('Base', BANK.base, { inPoint: b0, stroke: { trimStart: 0.5, trimEnd: 0.5 } });
  await on(base, 'stroke.trimStart', [kf(b0, 0.5, 'easeOutCubic'), kf(b1, 0)]);
  await on(base, 'stroke.trimEnd', [kf(b0, 0.5, 'easeOutCubic'), kf(b1, 1)]);

  // Columns rise from the base, left to right.
  for (const [i, d] of BANK.columns.entries()) {
    const s = INTRO.columns.start + i * INTRO.columns.step;
    const col = await path(`Column ${i + 1}`, d, { inPoint: s, stroke: { trimEnd: 0 } });
    await on(col, 'stroke.trimEnd', [kf(s, 0, 'easeOutCubic'), kf(s + INTRO.columns.duration, 1)]);
  }

  // Roof draws last, from its apex.
  const [f0, f1] = INTRO.roof;
  const roof = await path('Roof', BANK.roof, { inPoint: f0, stroke: { trimEnd: 0 } });
  await on(roof, 'stroke.trimEnd', [kf(f0, 0, 'easeInOutCubic'), kf(f1, 1)]);
  return { tile, icon, ripple };
}

async function setupIntro() {
  const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
  await fresh('intro', {
    name: 'Banking intro',
    description: 'Cold-start intro for banking-mobile. "main" is the full design (phone, 360×640 dp at 3×); "mark" and "mark-reduced" ship as Lottie in assets/lottie/; the words are native Text timed from the timing spec.',
    width: 1080,
    height: 1920,
    fps: 60,
    duration: INTRO.end + 0.2,
    background: theme.gradientStart,
  });
  const u = 3;
  // Brand gradient behind everything, as GradientView draws it (top → bottom).
  await call('add_layer', { type: 'shape', layer: { name: 'Brand gradient', shape: { kind: 'rect', width: 1080, height: 1920 }, fill: { type: 'linearGradient', from: [0, -960], to: [0, 960], stops: [{ offset: 0, color: theme.gradientStart }, { offset: 1, color: theme.gradientEnd }] }, transform: { position: [540, 960] } } });
  // Lockup centred on screen: tile 88, gap 16, title 44, gap 12, tagline 24 (dp).
  const top = 320 - 184 / 2;
  const tileY = (top + 44) * u;
  const titleY = (top + 88 + 16 + 22) * u;
  const taglineY = (top + 88 + 16 + 44 + 12 + 12) * u;
  await addBankMark('main', theme, [540, tileY], u);
  const title = await call('add_layer', { type: 'text', layer: { name: 'Title (native in app)', text: { content: 'SecureBank', fontSize: 38 * u, fontWeight: 700 }, fill: theme.onBrand, opacity: 0, transform: { position: [540, titleY] } } });
  const tagline = await call('add_layer', { type: 'text', layer: { name: 'Tagline (native in app)', text: { content: 'Banking made simple', fontSize: 17 * u, fontWeight: 400 }, fill: theme.onBrand, opacity: 0, transform: { position: [540, taglineY] } } });
  const rise = 12 * u;
  for (const [layer, [a, b], y] of [[title, INTRO.title, titleY], [tagline, INTRO.tagline, taglineY]]) {
    await call('animate_property', { layerId: layer.id, property: 'transform.position', keyframes: [kf(a, [540, y + rise], 'easeOutCubic'), kf(b, [540, y])] });
    await call('animate_property', { layerId: layer.id, property: 'opacity', keyframes: [kf(a, 0, 'easeOutCubic'), kf(b, 1)] });
  }
  for (const [time, label] of [[INTRO.roof[1], 'mark-hit'], [INTRO.title[0], 'title-in'], [INTRO.tagline[0], 'tagline-in'], [INTRO.end, 'intro-end']]) {
    await call('add_marker', { compositionId: 'main', time, label, kind: 'cue' });
  }

  // The two compositions that ship as Lottie: 160 × 160 dp at 3×, transparent.
  await call('create_composition', { id: 'mark', name: 'Mark (Lottie)', width: 480, height: 480, fps: 60, duration: INTRO.markEnd, background: 'transparent' });
  await addBankMark('mark', theme, [240, 240], u);
  await call('add_marker', { compositionId: 'mark', time: INTRO.roof[1], label: 'mark-hit', kind: 'cue' });
  await call('create_composition', { id: 'mark-reduced', name: 'Mark, reduced motion (Lottie)', width: 480, height: 480, fps: 60, duration: 0.6, background: 'transparent' });
  await addBankMark('mark-reduced', theme, [240, 240], u, { animated: false });
  await call('update_composition', { compositionId: 'mark', reducedMotionCompositionId: 'mark-reduced' });
  await call('update_composition', { compositionId: 'main', reducedMotionCompositionId: 'mark-reduced' });
}

PROJECTS.intro = async function intro() {
  await setupIntro();
  return {
    target: 'main',
    scale: 0.5,
    lottie: [
      { target: 'mark', file: 'intro-mark.json', keyFrames: [0, 24, 36, 54, 69, 76, 90, 95] },
      { target: 'mark-reduced', file: 'intro-mark-reduced.json', keyFrames: [0, 9, 18, 35] },
    ],
  };
};

// ---------------------------------------------------------------------------
// Element motions: the small, repeated moves every screen shares. One storyboard shows each
// on a 390 × 844 dp phone at 2×, one after another, so the timing can be reviewed side by side.
// src/shared/motion/motion-tokens.ts quotes these numbers.

/** Element motion timing in seconds and distances in dp. */
const ELEMENTS = {
  reveal: { start: 0.3, duration: 0.42, rise: 16, stagger: 0.06 },
  press: { start: 1.0, in: 0.09, scale: 0.97, out: 0.3 },
  toggle: { start: 1.7, duration: 0.3, stretch: 4 },
  value: { start: 2.2, maskOut: 0.15, duration: 0.7, rise: 6 },
  confirm: { start: 3.2, pop: 0.25, hold: 1.2, back: 0.2 },
  end: 5.1,
};

async function setupElements() {
  const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
  const u = 2;
  const W = 390 * u;
  const cx = W / 2;
  await fresh('elements', {
    name: 'Element motions',
    description: 'Shared element motions for banking-mobile: reveal (entrance stagger), press, toggle, value reveal and confirm. Source of truth for src/shared/motion/motion-tokens.ts.',
    width: W,
    height: 844 * u,
    fps: 60,
    duration: ELEMENTS.end,
    background: theme.screen,
  });
  const add = (type, layer, extra = {}) => call('add_layer', { type, layer, ...extra });
  const on = (layer, property, keyframes) => call('animate_property', { layerId: layer.id, property, keyframes });
  const label = (text, y) => add('text', { name: `Label: ${text}`, text: { content: text, fontSize: 12 * u, fontWeight: 600 }, fill: '#4B5563', transform: { position: [cx, y * u] } });
  const marker = (time, text) => call('add_marker', { compositionId: 'main', time, label: text, kind: 'cue' });

  // 1. Reveal: three blocks rise and fade in with a stagger.
  const R = ELEMENTS.reveal;
  await label('REVEAL · 16 dp rise · 420 ms · 60 ms stagger', 40);
  for (let i = 0; i < 3; i++) {
    const y = (92 + i * 76) * u;
    const block = await add('shape', { name: `Reveal ${i + 1}`, shape: { kind: 'rect', width: 342 * u, height: 64 * u, cornerRadius: 16 * u }, fill: theme.bar, stroke: { paint: '#E5E7EB', width: u }, opacity: 0, transform: { position: [cx, y] } });
    const t0 = R.start + i * R.stagger;
    await on(block, 'opacity', [kf(t0, 0, 'easeOutCubic'), kf(t0 + R.duration, 1)]);
    await on(block, 'transform.position', [kf(t0, [cx, y + R.rise * u], 'easeOutCubic'), kf(t0 + R.duration, [cx, y])]);
  }
  await marker(R.start, 'reveal');

  // 2. Press: quick scale down while held, springy release.
  const P = ELEMENTS.press;
  await label('PRESS · 0.97 in 90 ms · spring back 300 ms', 330);
  const button = await add('shape', { name: 'Button', shape: { kind: 'rect', width: 342 * u, height: 52 * u, cornerRadius: 16 * u }, fill: theme.accent, transform: { position: [cx, 380 * u] } });
  await on(button, 'transform.scale', [kf(P.start, [1, 1], 'easeOutQuad'), kf(P.start + P.in, [P.scale, P.scale], 'hold'), kf(P.start + 0.25, [P.scale, P.scale], 'easeOutBack'), kf(P.start + 0.25 + P.out, [1, 1])]);
  await marker(P.start, 'press-in');
  await marker(P.start + 0.25, 'press-out');

  // 3. Toggle (drawn at 3× the app's size): thumb springs across and stretches mid-travel,
  // the track colour follows the same progress.
  const T = ELEMENTS.toggle;
  const k = 3 * u;
  await label('TOGGLE · 300 ms spring · 4 dp stretch', 450);
  const trackPos = [cx, 510 * u];
  const track = await add('shape', { name: 'Toggle track', shape: { kind: 'rect', width: 36 * k, height: 20 * k, cornerRadius: 10 * k }, fill: '#E0E0E0', transform: { position: trackPos } });
  const thumb = await add('shape', { name: 'Toggle thumb', shape: { kind: 'rect', width: 16 * k, height: 16 * k, cornerRadius: 8 * k }, fill: '#FFFFFF', transform: { position: [cx - 8 * k, 510 * u] } });
  const tMid = T.start + T.duration * 0.45;
  await on(thumb, 'transform.position', [kf(T.start, [cx - 8 * k, 510 * u], 'easeOutBack'), kf(T.start + T.duration, [cx + 8 * k, 510 * u])]);
  await on(thumb, 'shape.width', [kf(T.start, 16 * k, 'easeOutSine'), kf(tMid, (16 + T.stretch) * k, 'easeInOutSine'), kf(T.start + T.duration, 16 * k)]);
  await on(track, 'fill', [kf(T.start, '#E0E0E0', 'easeOutCubic'), kf(T.start + T.duration, theme.accent)]);
  await marker(T.start, 'toggle');

  // 4. Value reveal: masked dots shrink away, the amount rises in while it counts up (the count
  // itself is code; the design shows the move).
  const V = ELEMENTS.value;
  await label('VALUE · dots out 150 ms · rise 6 dp, 700 ms', 590);
  const cardY = 670 * u;
  await add('shape', { name: 'Balance card', shape: { kind: 'rect', width: 342 * u, height: 110 * u, cornerRadius: 24 * u }, fill: { type: 'linearGradient', from: [0, -55 * u], to: [0, 55 * u], stops: [{ offset: 0, color: theme.gradientStart }, { offset: 1, color: '#0E7490' }] }, transform: { position: [cx, cardY] } });
  for (let i = 0; i < 6; i++) {
    const x = cx - 171 * u + 24 * u + 5 * u + i * 18 * u;
    const dot = await add('shape', { name: `Mask dot ${i + 1}`, shape: { kind: 'ellipse', width: 10 * u, height: 10 * u }, fill: theme.onBrand, transform: { position: [x, cardY] } });
    await on(dot, 'transform.scale', [kf(V.start, [1, 1], 'easeInCubic'), kf(V.start + V.maskOut, [0.2, 0.2])]);
    await on(dot, 'opacity', [kf(V.start, 1, 'easeInCubic'), kf(V.start + V.maskOut, 0)]);
  }
  const amountY = cardY;
  const amount = await add('text', { name: 'Amount (native in app, counts up)', text: { content: '$12,480.50', fontSize: 34 * u, fontWeight: 700 }, fill: theme.onBrand, opacity: 0, transform: { position: [cx, amountY] } });
  const a0 = V.start + V.maskOut;
  await on(amount, 'opacity', [kf(a0, 0, 'easeOutCubic'), kf(a0 + 0.25, 1)]);
  await on(amount, 'transform.position', [kf(a0, [cx, amountY + V.rise * u], 'easeOutCubic'), kf(a0 + V.duration, [cx, amountY])]);
  await marker(V.start, 'value-reveal');

  // 5. Confirm: after copying, the copy icon gives way to a checkmark that pops in, holds, and
  // returns.
  const C = ELEMENTS.confirm;
  await label('COPIED · check pops 250 ms · holds 1.2 s', 770);
  const iconPos = [cx, 810 * u];
  const ic = 2.5 * u;
  const copy = await add('group', { name: 'Copy icon', transform: { position: iconPos, scale: [ic, ic] } });
  for (const [name, d] of [['Copy back', 'M-3 -9 H7 A2 2 0 0 1 9 -7 V3'], ['Copy front', 'M-9 -3 A2 2 0 0 1 -7 -5 H1 A2 2 0 0 1 3 -3 V7 A2 2 0 0 1 1 9 H-7 A2 2 0 0 1 -9 7 Z']]) {
    await add('shape', { name, shape: { kind: 'path', d }, fill: null, stroke: { paint: theme.accent, width: 2, lineCap: 'round', lineJoin: 'round' } }, { groupId: copy.id });
  }
  const check = await add('shape', { name: 'Checkmark', shape: { kind: 'path', d: 'M-8 0 L-2 6 L9 -6' }, fill: null, stroke: { paint: '#059669', width: 2.5, lineCap: 'round', lineJoin: 'round', trimEnd: 0 }, opacity: 0, transform: { position: iconPos, scale: [ic * 0.6, ic * 0.6] } });
  const back = C.start + C.pop + C.hold;
  await on(copy, 'opacity', [kf(C.start, 1, 'easeInCubic'), kf(C.start + 0.1, 0, 'hold'), kf(back, 0, 'easeOutCubic'), kf(back + C.back, 1)]);
  await on(check, 'opacity', [kf(C.start, 0, 'easeOutCubic'), kf(C.start + 0.1, 1, 'hold'), kf(back, 1, 'easeInCubic'), kf(back + C.back, 0)]);
  await on(check, 'transform.scale', [kf(C.start, [ic * 0.6, ic * 0.6], 'easeOutBack'), kf(C.start + C.pop, [ic, ic])]);
  await on(check, 'stroke.trimEnd', [kf(C.start, 0, 'easeOutCubic'), kf(C.start + C.pop, 1)]);
  await marker(C.start, 'confirm');
  await marker(back, 'confirm-back');
}

PROJECTS.elements = async function elements() {
  await setupElements();
  return { target: 'main', scale: 0.5 };
};

/**
 * lottie-ios (used by lottie-react-native on iOS) decodes a layer's start time `st` as required
 * and rejects the whole file, silently, when it is missing. motion-graphics-mcp omits the layer
 * fields the Lottie 1.0 spec gives defaults for, so fill those defaults in. Returns how many
 * fields were added.
 */
function normalizeForLottieIos(file) {
  const anim = JSON.parse(fs.readFileSync(file, 'utf8'));
  const defaults = { st: 0, sr: 1, ddd: 0, ao: 0, bm: 0 };
  let added = 0;
  const fix = (layers = []) => {
    for (const layer of layers) {
      for (const [k, v] of Object.entries(defaults)) {
        if (!(k in layer)) {
          layer[k] = v;
          added++;
        }
      }
    }
  };
  fix(anim.layers);
  for (const asset of anim.assets ?? []) fix(asset.layers);
  if (!('ddd' in anim)) anim.ddd = 0;
  fs.writeFileSync(file, JSON.stringify(anim));
  return added;
}

async function fresh(dir, params) {
  for (const sub of ['renders', 'reports', 'exports', '.mgm', 'assets']) {
    fs.rmSync(path.join(motionDir, dir, sub), { recursive: true, force: true });
  }
  fs.rmSync(path.join(motionDir, dir, 'project.mgm.json'), { force: true });
  return call('create_project', { dir, ...params });
}

async function finish(dir, { target, scale = 1, lottie = [] }) {
  const out = path.join(motionDir, dir);
  const validation = await call('validate_timeline', { target });
  console.log(`  validate_timeline: ${validation.errors?.length ?? 0} errors, ${validation.warnings?.length ?? 0} warnings`);
  const preview = await call('preview_scene', { target, count: 12, columns: 4, thumbWidth: 270 });
  console.log(`  preview: ${preview.path ?? preview.file ?? JSON.stringify(preview).slice(0, 120)}`);
  const critique = await call('critique_animation', { target });
  writeJson(path.join(out, 'reports', 'critique.json'), critique);
  console.log(`  critique: score ${critique.score ?? '?'} with ${critique.recommendations?.length ?? 0} recommendations`);
  const compat = await call('get_export_compatibility', { target, easings: true });
  writeJson(path.join(out, 'reports', 'export-compatibility.json'), compat);
  const mp4 = await call('render_video', { target, format: 'mp4', scale, quality: 'high', output: `${dir}/renders/${dir}.mp4`, overwrite: true });
  console.log(`  mp4: ${mp4.path ?? mp4.output ?? ''} ${mp4.verification ? `(${mp4.verification.frames ?? mp4.verification.frameCount ?? '?'} frames verified)` : ''}`);
  const gif = await call('render_video', { target, format: 'gif', scale: scale * 0.5, output: `${dir}/renders/${dir}.gif`, overwrite: true, preview: false });
  console.log(`  gif: ${gif.path ?? gif.output ?? ''}`);
  const spec = await call('export_project', { kind: 'timing-spec', target, output: `${dir}/exports/timing-spec`, overwrite: true });
  console.log(`  timing-spec: ${spec.path ?? spec.output ?? JSON.stringify(spec).slice(0, 120)}`);
  const bundle = await call('export_project', { kind: 'bundle', target, output: `${dir}/exports/bundle`, overwrite: true });
  console.log(`  bundle: ${bundle.path ?? bundle.output ?? ''}`);
  const qa = await call('generate_qa_report', { target, renderedFile: `${dir}/renders/${dir}.mp4` });
  console.log(`  qa report: score ${qa.score ?? '?'} → ${qa.markdown ?? qa.path ?? ''}`);

  // Lottie deliverables: exported, verified against Skottie, previewed at the key frames, then
  // copied into the app's assets (outside the MCP sandbox, so the script copies them).
  const lottieResults = [];
  for (const { target: lt, file, keyFrames } of lottie) {
    const rel = `${dir}/exports/lottie/${file}`;
    const expRaw = await callRaw('export_lottie', { target: lt, output: rel, overwrite: true, verifyFrames: 24 });
    const exp = expRaw.structuredContent?.data ?? {};
    // The worst verified frame comes back as an image: reference | Lottie | difference.
    saveImage(expRaw, path.join(out, 'reports', `lottie-${lt}-worst-frame.png`));
    writeJson(path.join(out, 'reports', `lottie-${lt}.json`), exp);
    const v = exp.verification ?? {};
    console.log(`  lottie ${lt}: ${exp.bytes} bytes, ${exp.frames} frames, schema ${exp.validation?.valid ? 'valid' : 'INVALID'}, skottie ${v.passed ? 'passed' : 'FAILED'}, omitted ${exp.omitted?.length ?? 0}, sampled ${JSON.stringify(exp.sampled ?? [])}`);
    const added = normalizeForLottieIos(path.join(motionDir, rel));
    const check = await call('validate_lottie', { file: rel });
    exp.lottieIosNormalization = { fieldsAdded: added, validAfter: check.validation?.valid ?? null, skottieLoadsAfter: check.player?.loads ?? null, bytesAfter: check.bytes };
    writeJson(path.join(out, 'reports', `lottie-${lt}.json`), exp);
    console.log(`    normalized for lottie-ios: ${added} default layer fields added; validate_lottie ${JSON.stringify(exp.lottieIosNormalization)}`);
    const prevRaw = await callRaw('preview_lottie', { file: rel, frames: keyFrames, columns: 4, thumbWidth: 240 });
    const prev = prevRaw.structuredContent?.data ?? {};
    saveImage(prevRaw, path.join(out, 'renders', `lottie-${lt}.png`));
    const dest = path.join(repo, 'assets', 'lottie', file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(motionDir, rel), dest);
    lottieResults.push({ target: lt, file: path.relative(repo, dest), export: exp, preview: prev });
  }
  return { validation, critique, compat, mp4, gif, spec, bundle, qa, lottie: lottieResults };
}

try {
  const tools = await client.listTools();
  console.log(`Connected to motion-graphics-mcp: ${tools.tools.length} tools`);
  if (checkOnly) {
    const caps = await call('list_capabilities', {});
    const deps = await call('check_dependencies', {});
    const presets = await call('list_presets', {});
    writeJson(path.join(motionDir, 'reports', 'capabilities.json'), { tools: tools.tools.map((t) => t.name), capabilities: caps, dependencies: deps, presets });
    console.log(`Dependencies: ${JSON.stringify(deps).slice(0, 600)}`);
    console.log(`Presets: ${(presets.presets ?? presets).length ?? ''}`);
    console.log('Wrote motion/reports/capabilities.json');
  } else {
    const names = only.length ? only : Object.keys(PROJECTS);
    const results = {};
    for (const name of names) {
      if (!PROJECTS[name]) throw new Error(`unknown project "${name}"; known: ${Object.keys(PROJECTS).join(', ')}`);
      console.log(`\n▶ ${name}`);
      const opts = await PROJECTS[name]();
      results[name] = await finish(name, opts);
    }
    const lastBuild = path.join(motionDir, 'reports', 'last-build.json');
    const previous = fs.existsSync(lastBuild) ? JSON.parse(fs.readFileSync(lastBuild, 'utf8')).results ?? {} : {};
    writeJson(lastBuild, { at: new Date().toISOString(), results: { ...previous, ...results } });
  }
} finally {
  await client.close();
}
