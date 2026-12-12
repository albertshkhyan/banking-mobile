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

  // 4. Value reveal: masked dots shrink away, the amount rises in while its digits roll up from 0
  // (the roll is code, RollingNumber; motion/balance-ticker designs it).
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

// ---------------------------------------------------------------------------
// Sink-and-rise tab bar: a reference loop for the next tab bar motion. The active circle sinks
// into the bar, the U-shaped cutout travels on its own, and the circle rises at the destination
// with a small spring. A tilted phone on deep red, five tabs (Grid, List, Swap, Wallet, Profile),
// 4.2 s, first frame = last frame.

/**
 * Transitions: [from, to, start (s)]. Tabs: 0 Grid … 4 Profile. src/core/navigation/tab-bar-motion.ts
 * quotes these numbers (in ms); the app's spring for the rise stands in for easeOutBack.
 */
const SINK = {
  transitions: [
    [2, 1, 0.1],
    [1, 0, 1.1],
    [0, 4, 2.1],
    [4, 2, 3.3],
  ],
  // Cutout travel: one slot, plus a little per extra slot, easeInOutCubic.
  travel: (distance) => 0.44 + 0.07 * (distance - 1),
  sink: 0.18, // circle drops into the bar
  sunkScale: 0.8,
  riseLead: 0.08, // the rise starts this long before the cutout arrives
  rise: 0.3, // easeOutBack: the small spring as it lands
  end: 4.2,
};

const SINK_ICONS = {
  grid: 'M-9 -9 H-2 V-2 H-9 Z M2 -9 H9 V-2 H2 Z M-9 2 H-2 V9 H-9 Z M2 2 H9 V9 H2 Z',
  list: 'M-3 -7 H10 M-3 0 H10 M-3 7 H10 M-9 -7 H-8.9 M-9 0 H-8.9 M-9 7 H-8.9',
  swap: 'M-9 -4 H9 M5 -8 L9 -4 L5 0 M9 4 H-9 M-5 0 L-9 4 L-5 8',
  wallet: BANK_ICONS.wallet,
  profile: 'M0 -9 C2.8 -9 5 -6.8 5 -4 C5 -1.2 2.8 1 0 1 C-2.8 1 -5 -1.2 -5 -4 C-5 -6.8 -2.8 -9 0 -9 Z M-9 10 C-9 5.6 -5 3 0 3 C5 3 9 5.6 9 10',
};

PROJECTS['bottom-nav-sink'] = async function bottomNavSink() {
  await fresh('bottom-nav-sink', {
    name: 'Bottom nav: sink and rise',
    description: 'Reference loop for the tab bar motion: the active circle sinks into the bar, the U cutout travels alone, the circle rises at the destination with a spring. Phone mock with five tabs; the app keeps its own four.',
    width: 1080,
    height: 1920,
    fps: 60,
    duration: SINK.end,
    background: '#7A0E1B',
  });
  const add = (type, layer, extra = {}) => call('add_layer', { type, layer, ...extra });
  const on = (layer, property, keyframes) => call('animate_property', { layerId: layer.id, property, keyframes });

  // Phone (local coordinates centred on the phone), tilted a little and fixed; as large as the
  // frame allows, shifted so the bar is centred. (A drop shadow on the phone body crashed the
  // renderer while the phone overflowed the frame, so it has none.)
  const phone = await add('group', { name: 'Phone', transform: { position: [480, 960], rotation: -6, scale: [1.15, 1.15] } });
  const inPhone = (type, layer) => add(type, layer, { groupId: phone.id });
  await inPhone('shape', { name: 'Phone body', shape: { kind: 'rect', width: 700, height: 1440, cornerRadius: 104 }, fill: '#15161A' });
  await inPhone('shape', { name: 'Screen', shape: { kind: 'rect', width: 664, height: 1404, cornerRadius: 86 }, fill: '#E8EAEE' });
  await inPhone('shape', { name: 'Island', shape: { kind: 'rect', width: 150, height: 40, cornerRadius: 20 }, fill: '#000000', transform: { position: [0, -650] } });
  // Placeholder content, quiet so the bar stays the subject.
  await inPhone('shape', { name: 'Title', shape: { kind: 'rect', width: 260, height: 34, cornerRadius: 17 }, fill: '#D9DCE1', transform: { position: [-152, -540] } });
  await inPhone('shape', { name: 'Hero card', shape: { kind: 'rect', width: 584, height: 300, cornerRadius: 40 }, fill: '#FFFFFF', transform: { position: [0, -330] } });
  for (let i = 0; i < 4; i++) {
    await inPhone('shape', { name: `Row ${i + 1}`, shape: { kind: 'rect', width: 584, height: 104, cornerRadius: 28 }, fill: '#FFFFFF', transform: { position: [0, -90 + i * 128] } });
  }

  // Bar geometry.
  const barW = 610;
  const barH = 112;
  const barY = 588;
  const barTop = barY - barH / 2;
  const slotX = (i) => -barW / 2 + (barW / 5) * (i + 0.5);
  const R = 46;
  const restY = barTop - 2; // circle centre: 8 px clear of the cutout's bottom
  const sunkY = barTop + 70;
  const names = Object.keys(SINK_ICONS);
  const first = SINK.transitions[0][0];

  // The circle sits under the bar: sinking hides it behind the bar's surface, and it shows
  // through the cutout wherever the cutout is.
  const circle = await inPhone('group', { name: 'Active circle', transform: { position: [slotX(first), restY] } });
  await add('shape', { name: 'Circle', shape: { kind: 'ellipse', width: R * 2, height: R * 2 }, fill: '#FFFFFF', effects: [{ type: 'dropShadow', offset: [0, 10], blur: 22, color: 'rgba(15,23,42,0.22)' }] }, { groupId: circle.id });
  const active = [];
  for (const [i, name] of names.entries()) {
    active.push(await add('shape', { name: `Active ${name}`, opacity: i === first ? 1 : 0, shape: { kind: 'path', d: SINK_ICONS[name] }, fill: null, stroke: { paint: '#0B0B0F', width: 2.4, lineCap: 'round', lineJoin: 'round' }, transform: { scale: [1.5, 1.5] } }, { groupId: circle.id }));
  }

  // A smooth U (horizontal tangents at the shoulders and at the bottom, like the app's notch),
  // closed above the bar so it removes everything over the cutout.
  const S = 92;
  const D = 52;
  const matte = await inPhone('shape', { name: 'Cutout matte', shape: { kind: 'path', d: `M${-S} -60 L${-S} 0 C${-S + 30} 0 -62 ${D} 0 ${D} C62 ${D} ${S - 30} 0 ${S} 0 L${S} -60 Z` }, fill: '#000000', transform: { position: [slotX(first), barTop] } });
  await inPhone('shape', { name: 'Nav bar', shape: { kind: 'rect', width: barW, height: barH, cornerRadius: barH / 2 }, fill: '#FFFFFF', mask: { layerId: matte.id, mode: 'alpha', invert: true }, transform: { position: [0, barY] }, effects: [{ type: 'dropShadow', offset: [0, 6], blur: 26, color: 'rgba(15,23,42,0.14)' }] });
  const inactive = [];
  for (const [i, name] of names.entries()) {
    inactive.push(await inPhone('shape', { name: `Icon ${name}`, opacity: i === first ? 0 : 1, shape: { kind: 'path', d: SINK_ICONS[name] }, fill: null, stroke: { paint: '#A9AEB8', width: 2.2, lineCap: 'round', lineJoin: 'round' }, transform: { position: [slotX(i), barY], scale: [1.5, 1.5] } }));
  }

  const matteKeys = [kf(0, [slotX(first), barTop], 'hold')];
  const circlePos = [kf(0, [slotX(first), restY], 'hold')];
  const circleScale = [kf(0, [1, 1], 'hold')];
  const circleOpacity = [kf(0, 1, 'hold')];
  const activeKeys = active.map((_, i) => [kf(0, i === first ? 1 : 0, 'hold')]);
  const inactiveKeys = inactive.map((_, i) => [kf(0, i === first ? 0 : 1, 'hold')]);
  for (const [from, to, t0] of SINK.transitions) {
    const travel = SINK.travel(Math.abs(to - from));
    const sunk = t0 + SINK.sink;
    const arrive = t0 + travel;
    const riseStart = arrive - SINK.riseLead;
    const riseEnd = riseStart + SINK.rise;
    matteKeys.push(kf(t0, [slotX(from), barTop], 'easeInOutCubic'), kf(arrive, [slotX(to), barTop], 'hold'));
    // Sink at the start; out of sight it moves to the destination; rise with overshoot.
    circlePos.push(kf(t0, [slotX(from), restY], 'easeInCubic'), kf(sunk, [slotX(from), sunkY], 'hold'), kf(riseStart, [slotX(to), sunkY], 'easeOutBack'), kf(riseEnd, [slotX(to), restY], 'hold'));
    circleScale.push(kf(t0, [1, 1], 'easeInCubic'), kf(sunk, [SINK.sunkScale, SINK.sunkScale], 'hold'), kf(riseStart, [SINK.sunkScale, SINK.sunkScale], 'easeOutBack'), kf(riseEnd, [1, 1], 'hold'));
    // Under the bar the circle is out of sight, but its shadow would leak below the bar: fade it
    // out as it settles into the cutout, and in as it starts to rise.
    circleOpacity.push(kf(t0 + 0.08, 1, 'easeInQuad'), kf(sunk, 0, 'hold'), kf(riseStart, 0, 'easeOutQuad'), kf(riseStart + 0.08, 1, 'hold'));
    activeKeys[from].push(kf(t0, 1, 'easeInCubic'), kf(sunk, 0, 'hold'));
    activeKeys[to].push(kf(riseStart, 0, 'easeOutCubic'), kf(riseStart + 0.15, 1, 'hold'));
    // The bar icon returns where the circle left and clears before it rises; others stay put.
    inactiveKeys[from].push(kf(t0 + 0.12, 0, 'easeOutCubic'), kf(t0 + 0.36, 1, 'hold'));
    inactiveKeys[to].push(kf(arrive - 0.26, 1, 'easeInCubic'), kf(arrive - 0.08, 0, 'hold'));
    await call('add_marker', { compositionId: 'main', time: t0, label: `${names[from]}→${names[to]}`, kind: 'event' });
  }
  await on(matte, 'transform.position', matteKeys);
  await on(circle, 'transform.position', circlePos);
  await on(circle, 'transform.scale', circleScale);
  await on(circle, 'opacity', circleOpacity);
  for (const [i, layer] of active.entries()) if (activeKeys[i].length > 1) await on(layer, 'opacity', activeKeys[i]);
  for (const [i, layer] of inactive.entries()) if (inactiveKeys[i].length > 1) await on(layer, 'opacity', inactiveKeys[i]);
  return { target: 'main', scale: 0.5 };
};

// ---------------------------------------------------------------------------
// Balance ticker: when the balance changes, each changed digit rolls to its new value, the
// columns staggered from the right like an odometer, and the amount tints briefly green (up) or
// red (down). The balance card at 2×, rising by $1,111.22 and falling back, so the loop is
// seamless. src/shared/motion/motion-tokens.ts (MOTION.ticker) quotes these numbers in ms.

const TICKER = {
  values: ['$62,500.50', '$63,611.72'], // +$1,111.22: small steps keep each strip inside the frame
  changes: [0.4, 1.9], // up, then back down
  roll: 0.6, // easeOutCubic
  stagger: 0.04, // between changed columns, rightmost first
  tintIn: 0.15,
  tintHold: 0.6,
  tintOut: 0.4,
  up: '#86EFAC',
  down: '#FCA5A5',
  end: 3.2,
};

PROJECTS['balance-ticker'] = async function balanceTicker() {
  const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
  const u = 2;
  const W = 390 * u;
  const H = 300 * u;
  const cx = W / 2;
  await fresh('balance-ticker', {
    name: 'Balance ticker',
    description: 'Balance changes: changed digits roll to their new value, staggered from the right, and the amount tints green or red for a moment. Source of truth for MOTION.ticker in src/shared/motion/motion-tokens.ts.',
    width: W,
    height: H,
    fps: 60,
    duration: TICKER.end,
    // The card sits on the Home header's blue gradient in the app.
    background: theme.gradientStart,
  });
  const add = (type, layer, extra = {}) => call('add_layer', { type, layer, ...extra });
  const on = (layer, property, keyframes) => call('animate_property', { layerId: layer.id, property, keyframes });

  await add('text', { name: 'Label', text: { content: 'TICKER · roll 600 ms · stagger 40 ms', fontSize: 12 * u, fontWeight: 600 }, fill: '#E0F2FE', transform: { position: [cx, 40 * u] } });
  const cardW = 342 * u;
  const cardH = 150 * u;
  const cardY = 160 * u;
  await add('shape', { name: 'Balance card', shape: { kind: 'rect', width: cardW, height: cardH, cornerRadius: 24 * u }, fill: { type: 'linearGradient', from: [0, -cardH / 2], to: [0, cardH / 2], stops: [{ offset: 0, color: theme.gradientStart }, { offset: 1, color: '#0E7490' }] }, transform: { position: [cx, cardY] } });
  const left = cx - cardW / 2 + 24 * u;
  await add('text', { name: 'Total Balance', text: { content: 'Total Balance', fontSize: 14 * u, fontWeight: 600, align: 'left' }, fill: '#E0F2FE', transform: { position: [left, cardY - 40 * u] } }); // align left: x is the left edge

  // The amount, one layer per character at fixed advances (the app uses tabular figures).
  const fontSize = 38 * u;
  const lineH = 44 * u;
  const amountY = cardY + 12 * u;
  const advance = (ch) => (/\d|\$/.test(ch) ? 0.64 : 0.3) * fontSize;
  const [a, b] = TICKER.values;
  const textLayers = [];
  const columns = []; // { strip, from, to, rank }
  let x = left;
  const changed = [...a].map((ch, i) => ch !== b[i]);
  const ranks = new Map([...changed.keys()].filter((i) => changed[i]).reverse().map((i, r) => [i, r]));
  for (const [i, ch] of [...a].entries()) {
    const w = advance(ch);
    const centre = x + w / 2;
    x += w;
    if (!changed[i]) {
      textLayers.push(await add('text', { name: `Char ${i} "${ch}"`, text: { content: ch, fontSize, fontWeight: 700 }, fill: theme.onBrand, transform: { position: [centre, amountY] } }));
      continue;
    }
    // A clipped window one line tall; inside it a strip of digits slides so the digit shows. The
    // app's strip holds 0–9; here it holds only the digits this roll passes, because the QA
    // checks count clipped-away digits as off-frame.
    const window = await add('group', { name: `Column ${i}`, clip: { width: w + 8, height: lineH }, transform: { position: [centre, amountY] } });
    const strip = await add('group', { name: `Strip ${i}`, transform: { position: [0, -Number(ch) * lineH] } }, { groupId: window.id });
    const lo = Math.min(Number(ch), Number(b[i]));
    const hi = Math.max(Number(ch), Number(b[i]));
    for (let d = lo; d <= hi; d++) {
      textLayers.push(await add('text', { name: `Strip ${i} digit ${d}`, text: { content: String(d), fontSize, fontWeight: 700 }, fill: theme.onBrand, transform: { position: [0, d * lineH] } }, { groupId: strip.id }));
    }
    columns.push({ strip, from: Number(ch), to: Number(b[i]), rank: ranks.get(i) });
  }

  // Roll each changed column, rightmost first; then back down for the loop.
  for (const { strip, from, to, rank } of columns) {
    const keys = [kf(0, [0, -from * lineH], 'hold')];
    for (const [k, t] of TICKER.changes.entries()) {
      const [d0, d1] = k === 0 ? [from, to] : [to, from];
      const t0 = t + rank * TICKER.stagger;
      keys.push(kf(t0, [0, -d0 * lineH], 'easeOutCubic'), kf(t0 + TICKER.roll, [0, -d1 * lineH], 'hold'));
    }
    await on(strip, 'transform.position', keys);
  }
  // Tint: every character of the amount, the same way.
  for (const layer of textLayers) {
    const keys = [kf(0, theme.onBrand, 'hold')];
    for (const [k, t] of TICKER.changes.entries()) {
      const tint = k === 0 ? TICKER.up : TICKER.down;
      const hold = t + TICKER.tintIn + TICKER.tintHold;
      keys.push(kf(t, theme.onBrand, 'easeOutCubic'), kf(t + TICKER.tintIn, tint, 'hold'), kf(hold, tint, 'easeInOutCubic'), kf(hold + TICKER.tintOut, theme.onBrand, 'hold'));
    }
    await on(layer, 'fill', keys);
  }
  for (const [k, t] of TICKER.changes.entries()) {
    await call('add_marker', { compositionId: 'main', time: t, label: k === 0 ? 'balance up' : 'balance down', kind: 'event' });
  }
  return { target: 'main', scale: 0.5 };
};

// ---------------------------------------------------------------------------
// Card freeze / unfreeze: the timing of the 3D card's ice, as one storyboard with the server in
// it. The app's ice is a shader (src/presentation/components/cards/card-3d/card-frost-material.ts);
// here the same tracks drive 2D stand-ins: the frost image (the shader's full-coverage look, from
// motion/scripts/frost-textures.py) shows outside a clear window that shrinks to nothing as the
// frost spreads in from the edges and grows back as the ice melts from the middle; the cracks
// show inside a circle growing from where the ice breaks. Bars underneath plot the three tracks
// and the two requests. FROST_MOTION in card-frost-motion.ts quotes these numbers in ms.

const FREEZE = {
  press: 0.4, // Freeze card pressed
  latency: 0.9, // the mock API's typical answer time
  holdFrost: 0.32,
  hold: 0.9, // easeOutCubic to holdFrost
  complete: 1.5, // easeOutQuad, from the hold to full cover, after the server confirms
  restCrack: 0.22,
  crackDelayShare: 0.65, // of `complete`, then crackMs easeOutCubic
  crack: 0.55,
  glints: 0.45, // stagger of the glints popping at the end of the freeze
  unfreeze: 4.0, // Unfreeze card pressed
  holdCrack: 0.55,
  holdCrackT: 0.38, // easeOutCubic
  breakT: 0.26, // cracks run to the edges, easeOutCubic
  meltDelay: 0.16,
  melt: 1.7, // easeInOutSine
  end: 7.3,
};

PROJECTS['card-freeze'] = async function cardFreeze() {
  const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
  const F = FREEZE;
  const u = 2;
  const W = 390 * u;
  const H = 600 * u;
  const cx = W / 2;
  await fresh('card-freeze', {
    name: 'Card freeze',
    description: 'Freeze / unfreeze of the 3D card: the ice holds at the edges while the request runs, completes when the server confirms; cracks spread, break and the ice melts middle-first on unfreeze. Source of truth for FROST_MOTION in src/presentation/components/cards/card-3d/card-frost-motion.ts.',
    width: W,
    height: H,
    fps: 60,
    duration: F.end,
    background: '#111827',
  });
  const add = (type, layer, extra = {}) => call('add_layer', { type, layer, ...extra });
  const on = (layer, property, keyframes) => call('animate_property', { layerId: layer.id, property, keyframes });
  const marker = (time, label) => call('add_marker', { compositionId: 'main', time, label, kind: 'event' });
  const frostAsset = await call('import_asset', { source: 'frost/source/frost-overlay.png', name: 'Frost (full cover)', license: { id: 'proprietary', attribution: 'Generated by motion/scripts/frost-textures.py' }, origin: 'motion/scripts/frost-textures.py' });
  const crackAsset = await call('import_asset', { source: 'frost/source/cracks-overlay.png', name: 'Cracks', license: { id: 'proprietary', attribution: 'Generated by motion/scripts/frost-textures.py' }, origin: 'motion/scripts/frost-textures.py' });
  const assetId = (a) => a.asset?.id ?? a.id;

  // Times of the events.
  const confirm1 = F.press + F.latency;
  const frozenAt = confirm1 + F.complete;
  const crackAt = confirm1 + F.complete * F.crackDelayShare;
  const confirm2 = F.unfreeze + F.latency;
  const meltAt = confirm2 + F.meltDelay;
  const clearAt = meltAt + F.melt;

  // Track values over time, with the app's easings.
  const frostKeys = (map) => [
    kf(0, map(0), 'hold'),
    kf(F.press, map(0), 'easeOutCubic'),
    kf(F.press + F.hold, map(F.holdFrost), 'hold'),
    kf(confirm1, map(F.holdFrost), 'easeOutQuad'),
    kf(frozenAt, map(1), 'hold'),
  ];
  const crackKeys = (map) => [
    kf(0, map(0), 'hold'),
    kf(crackAt, map(0), 'easeOutCubic'),
    kf(crackAt + F.crack, map(F.restCrack), 'hold'),
    kf(F.unfreeze, map(F.restCrack), 'easeOutCubic'),
    kf(F.unfreeze + F.holdCrackT, map(F.holdCrack), 'hold'),
    kf(confirm2, map(F.holdCrack), 'easeOutCubic'),
    kf(confirm2 + F.breakT, map(1), 'hold'),
    kf(clearAt, map(1), 'hold'),
    kf(clearAt + 1 / 60, map(0), 'hold'),
  ];
  const meltKeys = (map) => [
    kf(0, map(0), 'hold'),
    kf(meltAt, map(0), 'easeInOutSine'),
    kf(clearAt, map(1), 'hold'),
    kf(clearAt + 1 / 60, map(0), 'hold'),
  ];

  // The card.
  const cardW = 342 * u;
  const cardH = 221 * u;
  const cardY = 170 * u;
  const card = await add('group', { name: 'Card', transform: { position: [cx, cardY] } });
  const inCard = (type, layer) => add(type, layer, { groupId: card.id });
  await inCard('shape', { name: 'Card body', shape: { kind: 'rect', width: cardW, height: cardH, cornerRadius: 14 * u }, fill: { type: 'linearGradient', from: [0, -cardH / 2], to: [0, cardH / 2], stops: [{ offset: 0, color: '#1E3F85' }, { offset: 1, color: '#2E7A8B' }] } });
  await inCard('shape', { name: 'Chip', shape: { kind: 'rect', width: 40 * u, height: 30 * u, cornerRadius: 6 * u }, fill: '#E0B860', transform: { position: [-cardW / 2 + 44 * u, -cardH / 2 + 40 * u] } });
  await inCard('text', { name: 'Number', text: { content: '•••• •••• •••• 4242', fontSize: 20 * u, fontWeight: 600 }, fill: '#FFFFFF', transform: { position: [0, 6 * u] } });
  await inCard('text', { name: 'Holder', text: { content: 'ALEX MORGAN          12/28', fontSize: 14 * u, fontWeight: 700 }, fill: '#FFFFFF', transform: { position: [0, cardH / 2 - 32 * u] } });
  // Chill: the card's colours shift to icy blue behind the ice (a wash here; a material change in the app).
  const chill = await inCard('shape', { name: 'Chill (colour shift)', shape: { kind: 'rect', width: cardW, height: cardH, cornerRadius: 14 * u }, fill: '#BFD9F2', opacity: 0 });
  await on(chill, 'opacity', [...frostKeys((v) => 0.32 * Math.max(0, (v - 0.08) / 0.85)).slice(0, -1), kf(frozenAt, 0.32, 'hold'), kf(meltAt, 0.32, 'easeInOutSine'), kf(clearAt, 0, 'hold')]);
  // Frost: shows outside a clear window. The window shrinks as the frost spreads in from the
  // edges, and grows back as the ice melts from the middle.
  const window = await inCard('shape', { name: 'Clear window (matte)', shape: { kind: 'rect', width: cardW, height: cardH, cornerRadius: 14 * u }, fill: '#000000' });
  const frost = await inCard('image', { name: 'Frost', assetId: assetId(frostAsset), width: cardW, height: cardH, mask: { layerId: window.id, mode: 'alpha', invert: true } });
  for (const [prop, size] of [['shape.width', cardW], ['shape.height', cardH]]) {
    await on(window, prop, [
      ...frostKeys((v) => Math.max(1, size * (1 - v))),
      kf(meltAt, 1, 'easeInOutSine'),
      kf(clearAt, size, 'hold'),
    ]);
  }
  await on(frost, 'opacity', [kf(0, 1, 'hold'), kf(clearAt - 0.25, 1, 'easeOutCubic'), kf(clearAt, 0, 'hold')]);
  // Cracks: revealed inside a circle growing from where the ice breaks first (CRACK_ORIGINS[0]).
  const origin = [(0.64 - 0.5) * cardW, (0.4 - 0.5) * cardH];
  const reachPx = 1.55 * (cardW / 1.903);
  const reach = await inCard('shape', { name: 'Crack reach (matte)', shape: { kind: 'ellipse', width: 1, height: 1 }, fill: '#000000', transform: { position: origin } });
  const cracks = await inCard('image', { name: 'Cracks', assetId: assetId(crackAsset), width: cardW, height: cardH, mask: { layerId: reach.id, mode: 'alpha' } });
  for (const prop of ['shape.width', 'shape.height']) await on(reach, prop, crackKeys((v) => Math.max(1, 2 * reachPx * v)));
  await on(cracks, 'opacity', [kf(0, 1, 'hold'), kf(meltAt, 1, 'easeInOutSine'), kf(clearAt, 0, 'hold')]);
  // Glints when the freeze is confirmed complete.
  const star = 'M0 -12 L2 -2 L12 0 L2 2 L0 12 L-2 2 L-12 0 L-2 -2 Z';
  for (const [i, [fx, fy]] of [[0.1, 0.3], [0.88, 0.2], [0.15, 0.85], [0.92, 0.75], [0.5, 0.1]].entries()) {
    const g = await inCard('shape', { name: `Glint ${i + 1}`, shape: { kind: 'path', d: star }, fill: '#FFFFFF', opacity: 0, transform: { position: [(fx - 0.5) * cardW, (fy - 0.5) * cardH], scale: [0, 0] }, effects: [{ type: 'glow', radius: 8, color: 'rgba(200,230,255,0.9)' }] });
    const t = frozenAt + (i / 5) * F.glints;
    await on(g, 'transform.scale', [kf(t, [0, 0], 'easeOutBack'), kf(t + 0.3, [u, u], 'easeInCubic'), kf(t + 0.6, [0, 0])]);
    await on(g, 'opacity', [kf(t, 0, 'easeOutCubic'), kf(t + 0.15, 1, 'hold'), kf(t + 0.4, 1, 'easeInCubic'), kf(t + 0.6, 0)]);
  }

  // Status tile label: what the app says at each moment.
  const statusY = cardY + cardH / 2 + 46 * u;
  const states = [
    ['Active', '#D1D5DB', 0, F.press],
    ['Freezing…', '#D1D5DB', F.press, confirm1],
    ['Frozen', '#8CCBFF', confirm1, F.unfreeze],
    ['Unfreezing…', '#D1D5DB', F.unfreeze, confirm2],
    ['Active', '#D1D5DB', confirm2, F.end],
  ];
  for (const [i, [text, color, from, to]] of states.entries()) {
    const l = await add('text', { name: `Status: ${text} (${i})`, text: { content: text, fontSize: 15 * u, fontWeight: 600 }, fill: color, opacity: from === 0 ? 1 : 0, transform: { position: [cx, statusY] } });
    if (from > 0) await on(l, 'opacity', [kf(0, 0, 'hold'), kf(from, 1, 'hold'), kf(to, 0, 'hold')]);
    else await on(l, 'opacity', [kf(0, 1, 'hold'), kf(to, 0, 'hold')]);
  }

  // Tracks: frost, cracks, melt (0..1) and the two requests, against time.
  const left = 70 * u;
  const barW = W - left - 24 * u;
  const rowY = (i) => statusY + (48 + i * 34) * u;
  const rows = [['Frost', frostKeys, '#8CCBFF'], ['Cracks', crackKeys, '#FFFFFF'], ['Melt', meltKeys, '#5EEAD4']];
  for (const [i, [name, keys, color]] of rows.entries()) {
    await add('text', { name: `Track label ${name}`, text: { content: name, fontSize: 12 * u, fontWeight: 600, align: 'left' }, fill: '#9CA3AF', transform: { position: [24 * u, rowY(i)] } });
    await add('shape', { name: `Track ${name}`, shape: { kind: 'rect', width: barW, height: 10 * u, cornerRadius: 5 * u }, fill: '#1F2937', transform: { position: [left + barW / 2, rowY(i)] } });
    const bar = await add('shape', { name: `Value ${name}`, shape: { kind: 'rect', width: 1, height: 10 * u, cornerRadius: 5 * u }, fill: color, transform: { position: [left, rowY(i)] } });
    await on(bar, 'shape.width', keys((v) => Math.max(1, barW * v)));
    await on(bar, 'transform.position', keys((v) => [left + Math.max(1, barW * v) / 2, rowY(i)]));
  }
  const ry = rowY(3);
  await add('text', { name: 'Track label Server', text: { content: 'Server', fontSize: 12 * u, fontWeight: 600, align: 'left' }, fill: '#9CA3AF', transform: { position: [24 * u, ry] } });
  const tx = (t) => left + (t / F.end) * barW;
  for (const [from, to, text] of [[F.press, confirm1, 'freeze'], [F.unfreeze, confirm2, 'unfreeze']]) {
    await add('shape', { name: `Request ${text}`, shape: { kind: 'rect', width: tx(to) - tx(from), height: 10 * u, cornerRadius: 5 * u }, fill: '#F59E0B', transform: { position: [(tx(from) + tx(to)) / 2, ry] } });
  }
  const playhead = await add('shape', { name: 'Playhead', shape: { kind: 'rect', width: 2 * u, height: 130 * u, cornerRadius: u }, fill: 'rgba(255,255,255,0.35)', transform: { position: [tx(0), rowY(0) + 51 * u] } });
  await on(playhead, 'transform.position', [kf(0, [tx(0), rowY(0) + 51 * u]), kf(F.end, [tx(F.end), rowY(0) + 51 * u])]);

  await marker(F.press, 'freeze pressed: edges ice over, mist + motes');
  await marker(confirm1, 'server: frozen — the rest freezes');
  await marker(frozenAt, 'frozen: glints, success haptic');
  await marker(F.unfreeze, 'unfreeze pressed: cracks spread, rigid haptic');
  await marker(confirm2, 'server: active — ice breaks, shards');
  await marker(meltAt, 'melt starts: droplets + steam');
  await marker(clearAt, 'clear');
  void theme;
  return { target: 'main', scale: 0.5 };
};

// ---------------------------------------------------------------------------
// Skeleton loading: Home's layout drawn as placeholder blocks while its data loads. One soft
// highlight band sweeps the whole screen on a diagonal, so every block lights up as the band
// passes it; then the data arrives and the skeleton fades out over the real content.
// src/shared/motion/motion-tokens.ts (MOTION.skeleton) quotes these numbers in ms, and
// src/presentation/components/home/home-skeleton.tsx draws the same blocks.

const SKELETON = {
  sweeps: [0.3, 1.8], // two passes of the band
  sweep: 1.1, // easeInOutSine, across the whole screen
  rest: 0.4, // between passes: the period is 1.5 s
  bandDp: 140, // width of the highlight band
  tilt: 0.35, // the band leans: x shifts by 0.35 dp per dp down the screen
  handoff: 3.4, // data arrives
  out: 0.2, // skeleton fades out, easeOutCubic
  end: 4.4,
  onBrand: { base: 'rgba(255,255,255,0.16)', highlight: 'rgba(255,255,255,0.30)' },
  surface: { base: '#E9EDF3', highlight: 'rgba(255,255,255,0.75)' },
};

/** Home's skeleton in dp on a 390 × 844 screen with a 59 dp top inset: [tone, x, y, w, h, r]. */
/** Measured from the app on a 390 × 844 screen with a 59 dp top inset (iPhone 17 Pro). */
const SKELETON_ROWS_TOP = 403;

function homeSkeletonBlocks() {
  const blocks = [
    ['onBrand', 24, 63, 110, 14, 7], // "Welcome back,"
    ['onBrand', 24, 84, 150, 28, 8], // name
    ['onBrand', 332, 59, 34, 34, 17], // bell
    // The balance card starts masked, so its blocks follow the dots, not the amounts.
    ['onBrand', 48, 180, 100, 14, 7], // "Total Balance"
    ['onBrand', 314, 175, 24, 24, 12], // eye
    ['onBrand', 48, 211, 150, 14, 7], // masked amount
    ['onBrand', 48, 246, 110, 12, 6], // "Available funds"
    ['onBrand', 48, 267, 90, 8, 4], // masked available funds
    ['surface', 24, 358, 190, 22, 8], // "Recent Transactions"
    ['surface', 302, 361, 64, 16, 8], // "View All"
  ];
  for (let i = 0; i < 5; i++) {
    const top = SKELETON_ROWS_TOP + i * 68;
    blocks.push(['surface', 48, top + 12, 44, 44, 12], ['surface', 104, top + 15, 130, 16, 8], ['surface', 104, top + 40, 70, 12, 6], ['surface', 278, top + 26, 64, 16, 8]);
  }
  return blocks;
}

PROJECTS.skeleton = async function skeleton() {
  const theme = JSON.parse(fs.readFileSync(path.join(motionDir, 'theme.json'), 'utf8'));
  const u = 2;
  const W = 390 * u;
  const H = 844 * u;
  await fresh('skeleton', {
    name: 'Skeleton loading',
    description: "Home's loading state: placeholder blocks in the dashboard's layout, a diagonal highlight band sweeping the screen, then a 200 ms hand-off to the real content. Source of truth for MOTION.skeleton in src/shared/motion/motion-tokens.ts.",
    width: W,
    height: H,
    fps: 60,
    duration: SKELETON.end,
    background: theme.screen,
  });
  const add = (type, layer, extra = {}) => call('add_layer', { type, layer, ...extra });
  const on = (layer, property, keyframes) => call('animate_property', { layerId: layer.id, property, keyframes });
  const rect = (x, y, w, h, r) => ({ kind: 'rect', width: w * u, height: h * u, cornerRadius: r * u });
  const at = (x, y, w, h) => [(x + w / 2) * u, (y + h / 2) * u];
  const S = SKELETON;
  const fadeIn = (layer) => on(layer, 'opacity', [kf(S.handoff, 0, 'easeOutCubic'), kf(S.handoff + S.out, 1)]);

  // The frame both states share: the header gradient and the two cards.
  await add('shape', { name: 'Header gradient', shape: { kind: 'rect', width: W, height: 331 * u + 24 * u, cornerRadius: 24 * u }, fill: { type: 'linearGradient', from: [0, -H / 4], to: [0, H / 4], stops: [{ offset: 0, color: theme.gradientStart }, { offset: 1, color: theme.gradientEnd }] }, transform: { position: [W / 2, (331 - 24) * u / 2] } });
  await add('shape', { name: 'Balance card', shape: rect(0, 0, 342, 152, 24), fill: { type: 'linearGradient', from: [0, -76 * u], to: [0, 76 * u], stops: [{ offset: 0, color: theme.gradientStart }, { offset: 1, color: '#0E7490' }] }, transform: { position: at(24, 147, 342, 152) } });
  await add('shape', { name: 'Transactions card', shape: rect(0, 0, 342, 356, 24), fill: theme.bar, transform: { position: at(24, SKELETON_ROWS_TOP - 8, 342, 356) } });

  // The real content, faded in at the hand-off.
  const text = (name, content, x, y, size, weight, fill, align = 'left') => add('text', { name, text: { content, fontSize: size * u, fontWeight: weight, align }, fill, opacity: 0, transform: { position: [x * u, y * u] } });
  const content = [
    await text('Welcome back,', 'Welcome back,', 24, 70, 15, 400, 'rgba(255,255,255,0.85)'),
    await text('Alex', 'Alex', 24, 98, 28, 700, theme.onBrand),
    await text('Total Balance', 'Total Balance', 48, 187, 14, 600, '#E0F2FE'),
    await text('Available funds', 'Available funds', 48, 252, 13, 400, '#7DD3FC'),
    await text('Recent Transactions', 'Recent Transactions', 24, 369, 22, 600, '#1A1A1A'),
    await text('View All', 'View All', 366, 369, 15, 400, theme.accent, 'right'),
  ];
  content.push(await add('shape', { name: 'Bell', shape: rect(0, 0, 34, 34, 17), fill: 'rgba(255,255,255,0.25)', opacity: 0, transform: { position: at(332, 59, 34, 34) } }));
  for (let d = 0; d < 6; d++) {
    content.push(await add('shape', { name: `Mask dot ${d + 1}`, shape: { kind: 'ellipse', width: 10 * u, height: 10 * u }, fill: theme.onBrand, opacity: 0, transform: { position: [(53 + d * 18) * u, 216 * u] } }));
    content.push(await add('shape', { name: `Small mask dot ${d + 1}`, shape: { kind: 'ellipse', width: 8 * u, height: 8 * u }, fill: 'rgba(255,255,255,0.9)', opacity: 0, transform: { position: [(52 + d * 14) * u, 271 * u] } }));
  }
  const rows = [['Starbucks Coffee', 'Today', '$8.50'], ['Salary Deposit', 'Yesterday', '+$5250.00'], ['Amazon Purchase', 'Dec 9', '$156.42'], ['Netflix Subscription', 'Dec 8', '$15.99'], ['Whole Foods', 'Dec 7', '$50.00']];
  for (const [i, [title, date, amount]] of rows.entries()) {
    const top = SKELETON_ROWS_TOP + i * 68;
    content.push(await add('shape', { name: `Row ${i + 1} icon`, shape: rect(0, 0, 44, 44, 12), fill: 'rgba(75,85,99,0.12)', opacity: 0, transform: { position: at(48, top + 12, 44, 44) } }));
    content.push(await text(`Row ${i + 1} title`, title, 104, top + 23, 16, 600, '#1A1A1A'));
    content.push(await text(`Row ${i + 1} date`, date, 104, top + 46, 15, 400, '#6B7280'));
    content.push(await text(`Row ${i + 1} amount`, amount, 342, top + 34, 16, 600, amount.startsWith('+') ? '#059669' : '#1A1A1A', 'right'));
  }
  for (const layer of content) await fadeIn(layer);

  // The skeleton: each block clips its own copy of the band, placed where the shared band is.
  const c0 = -S.bandDp / 2 - S.tilt * 844;
  const c1 = 390 + S.bandDp / 2;
  for (const [i, [tone, x, y, w, h, r]] of homeSkeletonBlocks().entries()) {
    const colours = S[tone];
    const block = await add('group', { name: `Block ${i + 1} (${tone})`, clip: { width: w * u, height: h * u, cornerRadius: r * u }, transform: { position: at(x, y, w, h) } });
    await add('shape', { name: `Block ${i + 1} base`, shape: rect(0, 0, w, h, 0), fill: colours.base }, { groupId: block.id });
    const band = await add('shape', { name: `Block ${i + 1} band`, shape: rect(0, 0, S.bandDp, h, 0), fill: { type: 'linearGradient', from: [-S.bandDp / 2 * u, 0], to: [S.bandDp / 2 * u, 0], stops: [{ offset: 0, color: 'rgba(255,255,255,0)' }, { offset: 0.5, color: colours.highlight }, { offset: 1, color: 'rgba(255,255,255,0)' }] } }, { groupId: block.id });
    // Band centre in block-local dp: the shared centre, shifted by the lean at this block's row.
    const cy = y + h / 2;
    const local = (c) => [(c + S.tilt * cy - (x + w / 2)) * u, 0];
    const keys = [kf(0, local(c0), 'hold')];
    for (const t of S.sweeps) keys.push(kf(t, local(c0), 'easeInOutSine'), kf(t + S.sweep, local(c1), 'hold'));
    await on(band, 'transform.position', keys);
    await on(block, 'opacity', [kf(S.handoff, 1, 'easeOutCubic'), kf(S.handoff + S.out, 0)]);
  }
  for (const [k, t] of S.sweeps.entries()) await call('add_marker', { compositionId: 'main', time: t, label: `sweep ${k + 1}`, kind: 'cue' });
  await call('add_marker', { compositionId: 'main', time: S.handoff, label: 'data arrives', kind: 'event' });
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
