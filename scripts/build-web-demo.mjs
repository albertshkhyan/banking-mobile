#!/usr/bin/env node
/**
 * Builds the web demo for GitHub Pages into dist-pages/:
 *
 *   /        the showcase (showcase/): the app running live on a 3D iPhone
 *   /app/    the Expo web export, with the mock API in a service worker (no server needed)
 *
 * PAGES_BASE is the path the site is served from: /banking-mobile on
 * https://albertshkhyan.github.io/banking-mobile/. PAGES_URL is its full address, for link previews.
 *
 *   npm run build:pages            then   npm run preview:pages
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-pages');
const base = (process.env.PAGES_BASE ?? '/banking-mobile').replace(/\/$/, '');
const siteUrl = process.env.PAGES_URL ?? `https://albertshkhyan.github.io${base}`;
const appBase = `${base}/app`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. The app. EXPO_BASE_URL prefixes its assets and routes (app.config.js); the EXPO_PUBLIC_ ones
//    turn on the in-browser mock API (src/shared/config/env.ts).
console.log(`Exporting the app for ${appBase}/ …`);
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', join(out, 'app'), '--clear'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_BASE_URL: appBase,
    EXPO_PUBLIC_BASE_URL: appBase,
    EXPO_PUBLIC_BROWSER_MOCKS: 'true',
    EXPO_PUBLIC_USE_MOCKS: 'true',
  },
});
// The MSW worker, from the installed msw so its version always matches.
copyFileSync(join(root, 'node_modules/msw/lib/mockServiceWorker.js'), join(out, 'app/mockServiceWorker.js'));

// 2. The showcase page, the phone model and three.js.
for (const file of ['index.html', 'showcase.css', 'showcase.js', 'iphone.glb', 'iphone.json']) {
  copyFileSync(join(root, 'showcase', file), join(out, file));
}
const index = join(out, 'index.html');
writeFileSync(index, readFileSync(index, 'utf8').replaceAll('%SITE_URL%', siteUrl));
copyFileSync(join(root, 'assets/images/favicon.png'), join(out, 'favicon.png'));
copyFileSync(join(root, 'assets/demo/banner.png'), join(out, 'og.png'));

const three = join(root, 'node_modules/three');
const vendor = join(out, 'vendor/three');
mkdirSync(join(vendor, 'addons'), { recursive: true });
for (const file of ['three.module.js', 'three.core.js']) {
  copyFileSync(join(three, 'build', file), join(vendor, file));
}
// The addons the page imports, plus every file they import in turn.
const addons = [
  'loaders/GLTFLoader.js',
  'renderers/CSS3DRenderer.js',
  'environments/RoomEnvironment.js',
];
const copied = new Set();
while (addons.length) {
  const addon = addons.pop();
  if (copied.has(addon)) continue;
  copied.add(addon);
  const source = join(three, 'examples/jsm', addon);
  mkdirSync(dirname(join(vendor, 'addons', addon)), { recursive: true });
  copyFileSync(source, join(vendor, 'addons', addon));
  for (const [, spec] of readFileSync(source, 'utf8').matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)) {
    addons.push(posix.join(posix.dirname(addon), spec));
  }
}
cpSync(join(three, 'LICENSE'), join(vendor, 'LICENSE'));

// 3. GitHub Pages: no Jekyll (it would hide the export's _expo folder), and send unknown paths home.
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(
  join(out, '404.html'),
  `<!doctype html><meta charset="utf-8"><title>Not found</title>` +
    `<meta http-equiv="refresh" content="0; url=${base}/"><a href="${base}/">Banking Mobile</a>`,
);

console.log(`\nBuilt dist-pages/ for ${siteUrl}/`);
