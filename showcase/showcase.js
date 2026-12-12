/**
 * The live Banking Mobile web app on the screen of a 3D iPhone.
 *
 * Two layers share one camera: a CSS3D layer holds the screen (status bar + the app in an iframe),
 * and a transparent WebGL canvas on top draws the phone. Where the glass is, the canvas draws a
 * mesh that writes alpha 0, so the screen shows through it; when the phone turns, its body still
 * hides the screen as a solid object would. The phone model and its screen rectangle come from
 * motion/scripts/iphone-model.py (iphone.glb, iphone.json).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';

/** The app's viewport width in CSS pixels: an iPhone 13 Pro is 390 points wide. */
const SCREEN_WIDTH_PX = 390;
/** Share of the stage height the phone fills, and the largest it gets on tall screens (px). */
const FILL = 0.84;
const MAX_PHONE_PX = 980;
/** How far the phone turns toward the pointer (radians), and how quickly it follows (1/s). */
const MAX_YAW = 0.3;
const MAX_PITCH = 0.16;
const FOLLOW_RATE = 5;
/** The turn-in when the page opens. */
const INTRO_MS = 1700;
const INTRO_YAW = -0.95;
const INTRO_PITCH = 0.14;
const INTRO_DROP = 0.1;

const stage = document.getElementById('stage');
const screenEl = document.getElementById('screen');
const iframe = document.getElementById('app');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// The app reports whether its status bar should be light or dark (src/core/device-frame.web.tsx).
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.data?.source !== 'banking-mobile') return;
  screenEl.dataset.statusBar = event.data.statusBar === 'light' ? 'light' : 'dark';
});

function loadApp() {
  // Set only once the screen sits where it will stay: moving an iframe in the DOM reloads it.
  if (!iframe.src) iframe.src = iframe.dataset.src;
}

function roundedRect(width, height, radius) {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

/** A soft shadow behind the phone, so it sits in the page rather than on it. */
function shadowPlane(device) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(4, 16, 48, 0.55)');
  gradient.addColorStop(0.55, 'rgba(4, 16, 48, 0.22)');
  gradient.addColorStop(1, 'rgba(4, 16, 48, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(device.width * 1.9, device.height * 1.3),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.position.set(0.04, -0.05, -0.12);
  return mesh;
}

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** No WebGL: a flat CSS phone with the app live inside it. */
function showFlat(screenHeight) {
  stage.classList.add('flat', 'ready');
  const fit = () => {
    const scale = Math.min(1, (stage.clientHeight * 0.92) / (screenHeight + 28));
    stage.style.setProperty('--flat-scale', scale.toFixed(3));
  };
  fit();
  new ResizeObserver(fit).observe(stage);
  loadApp();
}

async function main() {
  const meta = await fetch('iphone.json').then((response) => response.json());
  const { screen, device } = meta;
  const pxPerUnit = SCREEN_WIDTH_PX / screen.width;
  const screenHeight = Math.round(SCREEN_WIDTH_PX / meta.screenAspect);
  const root = document.documentElement.style;
  root.setProperty('--screen-h', `${screenHeight}px`);
  root.setProperty('--screen-r', `${Math.round(screen.radius * pxPerUnit)}px`);

  if (!webglAvailable()) {
    showFlat(screenHeight);
    return;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const css = new CSS3DRenderer();
  css.domElement.className = 'css-layer';
  // The canvas goes after the CSS layer, so it is drawn on top of it.
  stage.append(css.domElement, renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-2, 3, 4);
  scene.add(key);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const phone = new THREE.Group();
  scene.add(phone, shadowPlane(device));

  // The live screen, laid over the glass (in front of the painted wallpaper).
  const glassZ = screen.z + 0.0008;
  const cssScreen = new CSS3DObject(screenEl);
  cssScreen.position.set(screen.centerX, screen.centerY, glassZ);
  cssScreen.scale.setScalar(1 / pxPerUnit);
  phone.add(cssScreen);

  // The black border around the display, over the glass the model paints with wallpaper.
  const { glass } = meta;
  const bezel = new THREE.Mesh(
    new THREE.ShapeGeometry(
      roundedRect(glass.right - glass.left, glass.top - glass.bottom, glass.radius),
      12,
    ),
    new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.12, metalness: 0 }),
  );
  bezel.position.set((glass.left + glass.right) / 2, (glass.top + glass.bottom) / 2, screen.z + 0.0004);
  phone.add(bezel);

  // Where the screen is, write alpha 0 so the CSS layer behind shows through.
  const hole = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRect(screen.width, screen.height, screen.radius), 12),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0,
      blending: THREE.NoBlending,
    }),
  );
  hole.position.set(screen.centerX, screen.centerY, glassZ);
  hole.renderOrder = 2;
  phone.add(hole);

  const gltf = await new GLTFLoader().loadAsync('iphone.glb');
  phone.add(gltf.scene);

  // ---- Motion --------------------------------------------------------------------------------
  const pose = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };
  let introStart = reduceMotion.matches ? -Infinity : performance.now();
  let frameId = 0;
  let last = performance.now();

  const ease = (t) => 1 - Math.pow(1 - t, 4);

  function aim(yaw, pitch) {
    pose.targetYaw = yaw;
    pose.targetPitch = pitch;
    kick();
  }

  window.addEventListener('pointermove', (event) => {
    if (reduceMotion.matches || event.pointerType === 'touch') return;
    const box = stage.getBoundingClientRect();
    const nx = (event.clientX - (box.left + box.width / 2)) / (innerWidth / 2);
    const ny = (event.clientY - (box.top + box.height / 2)) / (innerHeight / 2);
    aim(THREE.MathUtils.clamp(nx, -1, 1) * MAX_YAW, THREE.MathUtils.clamp(ny, -1, 1) * MAX_PITCH);
  });
  // On the screen, face the visitor squarely so the app is easy to use.
  iframe.addEventListener('pointerenter', () => aim(0, 0));
  document.documentElement.addEventListener('pointerleave', () => aim(0, 0));
  reduceMotion.addEventListener('change', () => {
    if (reduceMotion.matches) introStart = -Infinity;
    aim(0, 0);
  });

  function step(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const follow = 1 - Math.exp(-FOLLOW_RATE * dt);
    pose.yaw += (pose.targetYaw - pose.yaw) * follow;
    pose.pitch += (pose.targetPitch - pose.pitch) * follow;

    const t = Math.min(1, (now - introStart) / INTRO_MS);
    const rest = 1 - ease(t);
    phone.rotation.set(pose.pitch + INTRO_PITCH * rest, pose.yaw + INTRO_YAW * rest, 0);
    phone.position.y = -INTRO_DROP * rest;
    screenEl.style.setProperty('--glare', `${(50 - (pose.yaw + INTRO_YAW * rest) * 90).toFixed(1)}%`);

    renderer.render(scene, camera);
    css.render(scene, camera);

    const settled =
      t >= 1 &&
      Math.abs(pose.targetYaw - pose.yaw) < 1e-4 &&
      Math.abs(pose.targetPitch - pose.pitch) < 1e-4;
    return !settled;
  }

  function frame(now) {
    frameId = 0;
    if (step(now)) frameId = requestAnimationFrame(frame);
  }

  function kick() {
    if (frameId) return;
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function fit() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    renderer.setSize(width, height);
    css.setSize(width, height);
    camera.aspect = width / height;
    // Distance at which the phone fills FILL of the height, without overflowing the width.
    const phonePx = Math.min(height * FILL, MAX_PHONE_PX);
    const viewHeight = (device.height * height) / phonePx;
    const viewForWidth = (device.width / 0.9) / camera.aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0, Math.max(viewHeight, viewForWidth) / (2 * tan) + device.depth / 2);
    camera.updateProjectionMatrix();
    kick();
  }

  new ResizeObserver(fit).observe(stage);
  fit();
  step(performance.now());
  loadApp();
  stage.classList.add('ready');
  kick();
}

main().catch((error) => {
  console.error('Showcase failed to start', error);
  // Still let people use the app.
  showFlat(Math.round(SCREEN_WIDTH_PX / 0.4664));
});
