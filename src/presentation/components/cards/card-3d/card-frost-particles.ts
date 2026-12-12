import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Texture,
  Vector2,
} from 'three';

import type { FrostBurst } from './card-frost';
import { CRACK_ORIGINS, FROST_PARTICLES } from './card-frost-motion';
import { CARD_HEIGHT, CARD_WIDTH } from './card-layout';

/**
 * The freeze's particles, in world space around the resting card (which faces the camera, so
 * quads in the XY plane face it too). One draw call: every live particle is a quad written into a
 * shared buffer each frame. Sprites come from assets/models/card/card-frost-particles.png:
 * R mist puff, G four-point glint, B six-armed crystal.
 *
 * Each particle blends between normal (mist, droplets) and additive (glints) light through its
 * `additive` share, using premultiplied output.
 */

const MAX_PARTICLES = 96;
const HALF_W = CARD_WIDTH / 2;
const HALF_H = CARD_HEIGHT / 2;
/** In front of either face: the card's faces sit at ±0.0085, its frost shell a little further. */
const Z_FRONT = 0.03;

const enum Sprite {
  Mist = 0,
  Glint = 1,
  Crystal = 2,
}

interface Particle {
  sprite: Sprite;
  born: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  /** Acceleration (units/s²), e.g. gravity on droplets, sinking cold air. */
  ax: number;
  ay: number;
  /** Damping of velocity per second (0 = none). */
  drag: number;
  size0: number;
  size1: number;
  rotation: number;
  spin: number;
  peak: number;
  additive: number;
  /** Stretch along the velocity, for falling drops. */
  stretch: number;
  tint: 0 | 1;
}

const VERTEX = /* glsl */ `
attribute vec4 aData; // alpha, sprite, additive, tint
varying vec2 vUv;
varying vec4 vData;
void main() {
  vUv = uv;
  vData = aData;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSprites;
uniform vec2 uViewport;
uniform float uEdgeFade;
uniform vec3 uMistColor;
uniform vec3 uWaterColor;
varying vec2 vUv;
varying vec4 vData;
void main() {
  vec3 s = texture2D(uSprites, vUv).rgb;
  float mask = vData.y < 0.5 ? s.r : (vData.y < 1.5 ? s.g : s.b);
  // Fade out before the canvas edge, so nothing is cut off against the screen behind it.
  vec2 e = min(gl_FragCoord.xy, uViewport - gl_FragCoord.xy);
  float a = mask * vData.x * smoothstep(0.0, uEdgeFade, min(e.x, e.y));
  vec3 color = vData.w > 0.5 ? uWaterColor : (vData.y < 0.5 ? uMistColor : vec3(0.94, 0.98, 1.0));
  gl_FragColor = vec4(color * a, a * (1.0 - vData.z));
}
`;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const between = (range: readonly [number, number]) => rand(range[0], range[1]);

/** A point on the card's outline, and the outward direction there. */
function pointOnOutline(): { x: number; y: number; nx: number; ny: number } {
  const perimeter = 2 * (CARD_WIDTH + CARD_HEIGHT);
  const p = Math.random() * perimeter;
  if (p < CARD_WIDTH) return { x: p - HALF_W, y: HALF_H, nx: 0, ny: 1 };
  if (p < CARD_WIDTH + CARD_HEIGHT) return { x: HALF_W, y: HALF_H - (p - CARD_WIDTH), nx: 1, ny: 0 };
  if (p < 2 * CARD_WIDTH + CARD_HEIGHT) return { x: HALF_W - (p - CARD_WIDTH - CARD_HEIGHT), y: -HALF_H, nx: 0, ny: -1 };
  return { x: -HALF_W, y: -HALF_H + (p - 2 * CARD_WIDTH - CARD_HEIGHT), nx: -1, ny: 0 };
}

/** Face fraction (x right, y down) → world point on the card. */
function facePoint(fx: number, fy: number): { x: number; y: number } {
  return { x: (fx - 0.5) * CARD_WIDTH, y: (0.5 - fy) * CARD_HEIGHT };
}

export class FrostParticleSystem {
  readonly geometry = new BufferGeometry();
  readonly material: ShaderMaterial;
  private particles: Particle[] = [];
  private positions = new Float32Array(MAX_PARTICLES * 4 * 3);
  private uvs = new Float32Array(MAX_PARTICLES * 4 * 2);
  private data = new Float32Array(MAX_PARTICLES * 4 * 4);

  constructor(sprites: Texture) {
    const index = new Uint16Array(MAX_PARTICLES * 6);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new BufferAttribute(this.uvs, 2));
    this.geometry.setAttribute('aData', new BufferAttribute(this.data, 4));
    this.geometry.setDrawRange(0, 0);
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uSprites: { value: sprites },
        uViewport: { value: new Vector2(1, 1) },
        uEdgeFade: { value: 24 },
        uMistColor: { value: new Color('#EAF4FF') },
        uWaterColor: { value: new Color('#B9D8F2') },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
  }

  /** Drawing buffer size (px) for the edge fade, and whether the screen behind is light. */
  configure(viewportPx: { width: number; height: number }, edgeFadePx: number, lightBackground: boolean): void {
    const u = this.material.uniforms;
    (u.uViewport.value as Vector2).set(viewportPx.width, viewportPx.height);
    u.uEdgeFade.value = edgeFadePx;
    // On a light screen white mist vanishes off the card: give it a cool grey-blue body instead.
    (u.uMistColor.value as Color).set(lightBackground ? '#A9BED6' : '#EAF4FF');
    (u.uWaterColor.value as Color).set(lightBackground ? '#7FA9CF' : '#B9D8F2');
  }

  get alive(): boolean {
    return this.particles.length > 0;
  }

  emit(kind: FrostBurst, time: number): void {
    switch (kind) {
      case 'mist': {
        const { count, lifeS, peakAlpha } = FROST_PARTICLES.mist;
        for (let i = 0; i < count; i++) {
          const o = pointOnOutline();
          this.add({
            sprite: Sprite.Mist,
            born: time + rand(0, 0.5),
            life: between(lifeS),
            x: o.x - o.nx * 0.05,
            y: o.y - o.ny * 0.05,
            z: Z_FRONT + 0.02,
            vx: o.nx * rand(0.05, 0.12),
            vy: o.ny * rand(0.05, 0.12),
            ax: 0,
            ay: -0.05, // cold air sinks
            drag: 0.5,
            size0: rand(0.3, 0.42),
            size1: rand(0.6, 0.85),
            rotation: rand(0, Math.PI * 2),
            spin: rand(-0.4, 0.4),
            peak: peakAlpha * rand(0.6, 1),
            additive: 0,
            stretch: 0,
            tint: 0,
          });
        }
        break;
      }
      case 'motes': {
        const { count, lifeS } = FROST_PARTICLES.motes;
        for (let i = 0; i < count; i++) {
          const o = pointOnOutline();
          const life = between(lifeS);
          const startX = o.x + o.nx * rand(0.18, 0.4) + rand(-0.1, 0.1);
          const startY = o.y + o.ny * rand(0.18, 0.4) + rand(-0.1, 0.1);
          // Drift in to land just inside the edge as the particle fades.
          const endX = o.x - o.nx * rand(0.02, 0.1);
          const endY = o.y - o.ny * rand(0.02, 0.1);
          this.add({
            sprite: Sprite.Crystal,
            born: time + rand(0, 0.7),
            life,
            x: startX,
            y: startY,
            z: Z_FRONT,
            vx: (endX - startX) / life * 1.6,
            vy: (endY - startY) / life * 1.6,
            ax: 0,
            ay: 0,
            drag: 1.6,
            size0: rand(0.035, 0.06),
            size1: rand(0.02, 0.035),
            rotation: rand(0, Math.PI),
            spin: rand(-2, 2),
            peak: rand(0.55, 0.9),
            additive: 0.6,
            stretch: 0,
            tint: 0,
          });
        }
        break;
      }
      case 'glints': {
        const { count, lifeS, staggerS } = FROST_PARTICLES.glints;
        for (let i = 0; i < count; i++) {
          // Mostly on the frosted edges, where the crystals are.
          const edge = Math.random() < 0.7;
          const fx = edge ? (Math.random() < 0.5 ? rand(0.04, 0.2) : rand(0.8, 0.96)) : rand(0.2, 0.8);
          const fy = edge ? rand(0.08, 0.92) : Math.random() < 0.5 ? rand(0.06, 0.18) : rand(0.82, 0.94);
          const p = facePoint(fx, fy);
          this.add({
            sprite: Sprite.Glint,
            born: time + (i / count) * staggerS + rand(0, 0.05),
            life: between(lifeS),
            x: p.x,
            y: p.y,
            z: Z_FRONT,
            vx: 0,
            vy: 0,
            ax: 0,
            ay: 0,
            drag: 0,
            size0: 0.02,
            size1: rand(0.16, 0.24),
            rotation: rand(-0.3, 0.3),
            spin: rand(-0.8, 0.8),
            peak: 1,
            additive: 1,
            stretch: 0,
            tint: 0,
          });
        }
        break;
      }
      case 'shards': {
        const { count, lifeS } = FROST_PARTICLES.shards;
        for (let i = 0; i < count; i++) {
          const [fx, fy] = CRACK_ORIGINS[i % 3 === 2 ? 1 : 0];
          const p = facePoint(fx, fy);
          const a = rand(0, Math.PI * 2);
          const speed = rand(0.35, 0.8);
          this.add({
            sprite: i % 4 === 0 ? Sprite.Glint : Sprite.Crystal,
            born: time + rand(0, 0.08),
            life: between(lifeS),
            x: p.x,
            y: p.y,
            z: Z_FRONT + 0.03,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed + 0.2,
            ax: 0,
            ay: -1.6,
            drag: 0.8,
            size0: rand(0.04, 0.07),
            size1: rand(0.02, 0.04),
            rotation: rand(0, Math.PI),
            spin: rand(-6, 6),
            peak: rand(0.7, 1),
            additive: 0.7,
            stretch: 0,
            tint: 0,
          });
        }
        break;
      }
      case 'droplets': {
        const { count, lifeS } = FROST_PARTICLES.droplets;
        for (let i = 0; i < count; i++) {
          this.add({
            sprite: Sprite.Mist,
            born: time + rand(0.15, 1.3),
            life: between(lifeS),
            x: rand(-HALF_W * 0.92, HALF_W * 0.92),
            y: -HALF_H + 0.01,
            z: Z_FRONT,
            vx: 0,
            vy: rand(-0.05, 0),
            ax: 0,
            ay: -1.4,
            drag: 0,
            size0: rand(0.035, 0.05),
            size1: rand(0.03, 0.045),
            rotation: 0,
            spin: 0,
            peak: rand(0.6, 0.85),
            additive: 0.15,
            stretch: 0.12,
            tint: 1,
          });
        }
        break;
      }
      case 'steam': {
        const { count, lifeS, peakAlpha } = FROST_PARTICLES.steam;
        for (let i = 0; i < count; i++) {
          const p = facePoint(rand(0.15, 0.85), rand(0.25, 0.75));
          this.add({
            sprite: Sprite.Mist,
            born: time + rand(0, 0.9),
            life: between(lifeS),
            x: p.x,
            y: p.y,
            z: Z_FRONT + 0.03,
            vx: rand(-0.04, 0.04),
            vy: rand(0.1, 0.18), // warm vapour rises
            ax: 0,
            ay: 0.02,
            drag: 0.3,
            size0: rand(0.25, 0.35),
            size1: rand(0.55, 0.75),
            rotation: rand(0, Math.PI * 2),
            spin: rand(-0.3, 0.3),
            peak: peakAlpha * rand(0.6, 1),
            additive: 0,
            stretch: 0,
            tint: 0,
          });
        }
        break;
      }
    }
  }

  clear(): void {
    this.particles = [];
    this.geometry.setDrawRange(0, 0);
  }

  /** Moves every particle to `time` and rewrites the buffers. Returns whether any is left. */
  update(time: number, dt: number): boolean {
    this.particles = this.particles.filter((p) => time < p.born + p.life);
    let n = 0;
    for (const p of this.particles) {
      if (time < p.born || n >= MAX_PARTICLES) continue;
      const age = (time - p.born) / p.life;
      const damping = Math.exp(-p.drag * dt);
      p.vx = (p.vx + p.ax * dt) * damping;
      p.vy = (p.vy + p.ay * dt) * damping;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;

      // Rise quickly, linger, fade: glints pop in and out symmetrically.
      const alpha =
        p.sprite === Sprite.Glint
          ? Math.sin(Math.PI * age) ** 2 * p.peak
          : Math.min(1, age / 0.2) * (1 - age) ** 1.3 * p.peak;
      const size = p.size0 + (p.size1 - p.size0) * (p.sprite === Sprite.Glint ? Math.sin(Math.PI * age) : 1 - (1 - age) ** 2);
      this.writeQuad(n, p, size, alpha);
      n++;
    }
    this.geometry.setDrawRange(0, n * 6);
    if (n > 0) {
      for (const name of ['position', 'uv', 'aData'] as const) {
        (this.geometry.getAttribute(name) as BufferAttribute).needsUpdate = true;
      }
    }
    return this.particles.length > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private add(p: Particle): void {
    if (this.particles.length < MAX_PARTICLES) this.particles.push(p);
  }

  private writeQuad(i: number, p: Particle, size: number, alpha: number): void {
    const half = size / 2;
    // Falling drops stretch along their speed.
    const sy = half * (1 + p.stretch * Math.min(8, Math.abs(p.vy) * 4));
    const c = Math.cos(p.rotation);
    const s = Math.sin(p.rotation);
    const corners = [
      [-half, -sy],
      [half, -sy],
      [half, sy],
      [-half, sy],
    ];
    const uv = [0, 1, 1, 1, 1, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const [cx, cy] = corners[k];
      const o = (i * 4 + k) * 3;
      this.positions[o] = p.x + cx * c - cy * s;
      this.positions[o + 1] = p.y + cx * s + cy * c;
      this.positions[o + 2] = p.z;
      this.uvs[(i * 4 + k) * 2] = uv[k * 2];
      this.uvs[(i * 4 + k) * 2 + 1] = uv[k * 2 + 1];
      const d = (i * 4 + k) * 4;
      this.data[d] = alpha;
      this.data[d + 1] = p.sprite;
      this.data[d + 2] = p.additive;
      this.data[d + 3] = p.tint;
    }
  }
}
