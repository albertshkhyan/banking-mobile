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
/**
 * The reveal when the page opens (seconds). The phone starts with its back to the visitor in near
 * darkness, a rim light finds its silhouette, it rises and comes closer while it turns half a turn,
 * a light sweeps across the steel frame, and the screen wakes into the app's own launch animation.
 * Played once per session; skipped with Reduce Motion.
 */
const REVEAL = {
  duration: 2.5,
  light: [0, 1.0],
  fade: [0, 0.6],
  rim: [0, 0.5, 2.0],
  turn: [0.3, 2.1],
  travel: [0, 2.3],
  sweep: [1.0, 1.9],
  screenOn: 1.8,
  startYaw: -Math.PI,
  startDrop: 0.09,
  startDistance: 0.45,
  startPitch: 0.06,
};
const REVEAL_PLAYED = 'banking-mobile.reveal-played';
/** Start anyway if the app hasn't reported ready by then (ms after the phone loaded). */
const APP_READY_TIMEOUT = 4000;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, [from, to]) => clamp01((t - from) / (to - from));
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const smooth = (x) => x * x * (3 - 2 * x);

const stage = document.getElementById('stage');
const screenEl = document.getElementById('screen');
const iframe = document.getElementById('app');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Messages from the app (src/core/device-frame.web.tsx): its status bar colour, and that it has
// booted and is waiting for the screen to come on before it starts its launch animation.
let appReady = false;
let screenIsOn = false;
const appReadyListeners = new Set();

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.data?.source !== 'banking-mobile') return;
  if (event.data.type === 'ready') {
    appReady = true;
    appReadyListeners.forEach((listener) => listener());
    if (screenIsOn) tellApp('screen-on');
    return;
  }
  screenEl.dataset.statusBar = event.data.statusBar === 'light' ? 'light' : 'dark';
});

function tellApp(type) {
  iframe.contentWindow?.postMessage({ source: 'banking-mobile-showcase', type }, location.origin);
}

/** Wake the screen: the glass brightens and the app starts its launch animation. */
function screenOn() {
  if (screenIsOn) return;
  screenIsOn = true;
  screenEl.classList.remove('off');
  if (appReady) tellApp('screen-on');
}

function whenAppReady(timeout) {
  if (appReady) return Promise.resolve();
  return new Promise((resolve) => {
    appReadyListeners.add(resolve);
    setTimeout(resolve, timeout);
  });
}

function loadApp() {
  // Set only once the screen sits where it will stay: moving an iframe in the DOM reloads it.
  if (!iframe.src) iframe.src = iframe.dataset.src;
}

/** A rounded rectangle with circular corners, matching CSS border-radius on the screen. */
function roundedRect(width, height, radius) {
  const x = -width / 2;
  const y = -height / 2;
  const r = radius;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.absarc(x + width - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + height - r);
  shape.absarc(x + width - r, y + height - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + height);
  shape.absarc(x + r, y + height - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** A soft shadow behind the phone, so it sits in the page rather than on it. */
function shadowPlane(device) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(4, 16, 48, 0.5)');
  gradient.addColorStop(0.5, 'rgba(4, 16, 48, 0.2)');
  gradient.addColorStop(1, 'rgba(4, 16, 48, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Kept narrower than the view, which is device.width / 0.9 wide at its tightest (fit()), so the
  // canvas edges never cut it off on narrow screens.
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(device.width * 1.15, device.height * 1.25),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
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
  screenOn();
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
  // Key light from the upper left; a rim light from behind that finds the silhouette in the dark;
  // a narrow sweep that crosses the steel frame as the phone turns.
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-2, 3, 4);
  const rim = new THREE.DirectionalLight(0xdbe8ff, 0);
  rim.position.set(2.5, 1.5, -3);
  const sweep = new THREE.DirectionalLight(0xffffff, 0);
  scene.add(key, rim, sweep);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const phone = new THREE.Group();
  const shadow = shadowPlane(device);
  scene.add(phone, shadow);

  // The live screen, laid over the glass (in front of the painted wallpaper).
  const glassZ = screen.z + 0.0008;
  const cssScreen = new CSS3DObject(screenEl);
  cssScreen.position.set(screen.centerX, screen.centerY, glassZ);
  cssScreen.scale.setScalar(1 / pxPerUnit);
  phone.add(cssScreen);
  // Place the screen in the CSS layer, then start loading the app behind the dark glass.
  css.render(scene, camera);
  loadApp();

  // The black border around the display, over the glass the model paints with wallpaper.
  const { glass } = meta;
  const bezel = new THREE.Mesh(
    new THREE.ShapeGeometry(
      roundedRect(glass.right - glass.left, glass.top - glass.bottom, glass.radius),
      12,
    ),
    new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.12, metalness: 0 }),
  );
  bezel.position.set(
    (glass.left + glass.right) / 2,
    (glass.top + glass.bottom) / 2,
    screen.z + 0.0004,
  );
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
  // Two bodies (motion/scripts/iphone-model.py): the screen side and the camera side. Only the one
  // facing the camera is drawn; they swap when the phone is edge-on, where neither face shows.
  const front = gltf.scene.getObjectByName('Front');
  const back = gltf.scene.getObjectByName('Back');
  const frontParts = [front, bezel, hole, cssScreen];
  const toCamera = new THREE.Vector3();
  const facing = new THREE.Vector3();

  // ---- Motion --------------------------------------------------------------------------------
  const pose = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };
  let revealStart = null;
  let revealDone = false;
  let frameId = 0;
  let last = performance.now();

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
    if (reduceMotion.matches) finishReveal();
    aim(0, 0);
  });

  function finishReveal() {
    if (revealDone) return;
    revealDone = true;
    screenOn();
    try {
      sessionStorage.setItem(REVEAL_PLAYED, '1');
    } catch {
      // Storage can be blocked; the reveal then plays again next time, which is harmless.
    }
    kick();
  }

  /** Lays out the reveal at time t (seconds); t at or past the end is the resting pose. */
  function poseReveal(t) {
    const light = smooth(span(t, REVEAL.light));
    const turn = easeInOutCubic(span(t, REVEAL.turn));
    const travel = easeInOutCubic(span(t, REVEAL.travel));
    const rise = easeOutCubic(span(t, REVEAL.travel));
    const [rimIn, rimPeak, rimOut] = REVEAL.rim;
    const rimLevel =
      t < rimPeak ? smooth(span(t, [rimIn, rimPeak])) : 1 - smooth(span(t, [rimPeak, rimOut]));
    const sweepT = span(t, REVEAL.sweep);

    scene.environmentIntensity = 0.04 + 0.96 * light;
    key.intensity = 1.4 * smooth(span(t, [0.3, 1.3]));
    rim.intensity = 2.4 * rimLevel;
    sweep.intensity = 3.2 * Math.sin(Math.PI * sweepT);
    sweep.position.set(-4 + 8 * sweepT, 1.2, 2.5);
    // Reflections slide across the metal as the phone turns.
    scene.environmentRotation.y = 0.9 * (1 - turn);

    return {
      yaw: REVEAL.startYaw * (1 - turn),
      pitch: REVEAL.startPitch * (1 - travel),
      y: -REVEAL.startDrop * (1 - rise),
      z: -REVEAL.startDistance * (1 - travel),
      shadow: light,
      opacity: smooth(span(t, REVEAL.fade)),
    };
  }

  function step(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    // Before the reveal starts, hold its first frame: the dark phone, back to the visitor.
    let t = REVEAL.duration;
    if (!revealDone) t = revealStart === null ? 0 : (now - revealStart) / 1000;
    const reveal = poseReveal(t);
    // Hidden while it waits at t = 0; then the silhouette fades up out of the page.
    renderer.domElement.style.opacity = String(reveal.opacity);
    if (revealStart !== null && !revealDone) {
      if (t >= REVEAL.screenOn) screenOn();
      if (t >= REVEAL.duration) finishReveal();
    }

    // The pointer takes over only once the phone is facing the visitor.
    if (revealDone) {
      const follow = 1 - Math.exp(-FOLLOW_RATE * dt);
      pose.yaw += (pose.targetYaw - pose.yaw) * follow;
      pose.pitch += (pose.targetPitch - pose.pitch) * follow;
    }
    const yaw = reveal.yaw + pose.yaw;
    phone.rotation.set(reveal.pitch + pose.pitch, yaw, 0);
    phone.position.set(0, reveal.y, reveal.z);
    phone.updateMatrixWorld();

    // Show the body that faces the camera.
    facing.set(0, 0, 1).applyQuaternion(phone.quaternion);
    toCamera.copy(camera.position).sub(phone.position);
    const frontFacing = facing.dot(toCamera) > 0;
    for (const part of frontParts) part.visible = frontFacing;
    back.visible = !frontFacing;

    // The soft shadow behind follows the phone and narrows when it is edge-on.
    shadow.position.set(0.04, reveal.y - 0.05, reveal.z - 0.12);
    shadow.scale.set(0.3 + 0.7 * Math.abs(Math.cos(yaw)), 1, 1);
    shadow.material.opacity = reveal.shadow;

    screenEl.style.setProperty('--glare', `${(50 - yaw * 90).toFixed(1)}%`);

    renderer.render(scene, camera);
    css.render(scene, camera);

    const settled =
      revealDone &&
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

  let played = false;
  try {
    played = sessionStorage.getItem(REVEAL_PLAYED) === '1';
  } catch {
    // No storage: play it.
  }
  if (played || reduceMotion.matches) {
    finishReveal();
    step(performance.now());
    stage.classList.add('ready');
    return;
  }

  // Wait for the app to boot behind the dark glass, so the screen can wake straight into it, and
  // for the tab to be visible, so the reveal isn't spent in the background.
  await whenAppReady(APP_READY_TIMEOUT);
  if (document.visibilityState !== 'visible') {
    await new Promise((resolve) =>
      document.addEventListener('visibilitychange', resolve, { once: true }),
    );
  }
  revealStart = performance.now();
  step(revealStart);
  stage.classList.add('ready');
  kick();
}

main().catch((error) => {
  console.error('Showcase failed to start', error);
  // Still let people use the app.
  showFlat(Math.round(SCREEN_WIDTH_PX / 0.4664));
});
