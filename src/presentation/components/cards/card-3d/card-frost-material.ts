import {
  CustomBlending,
  type Material,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Texture,
  Vector2,
} from 'three';

import { CRACK_ORIGINS } from './card-frost-motion';
import type { FrostUniforms } from './card-frost';
import { CARD_HEIGHT, CARD_WIDTH } from './card-layout';

/**
 * The ice over the card: a shell of the card's own mesh, slightly larger and thicker so it sits
 * over the embossed number, drawn with this shader. It reads the frost atlas
 * (assets/models/card/card-frost.png, see motion/scripts/frost-textures.py):
 *   R crystals, G when the frost arrives (0 at the edges), B crack lines.
 *
 * - uFrost grows the ice along G: the crystals land first along the ferns, then fill in, with a
 *   bright crystallising rim at the moving front. The edges carry thicker frost; the middle, where
 *   the number is, a thin film, so the card stays readable.
 * - uCrack reveals B outward from CRACK_ORIGINS: bright fracture lines with a dark edge.
 * - uMelt clears the ice thinnest-first (the middle, then the edges), blurring the crystals by
 *   sampling coarser mip levels, with a wet sheen at the retreating edge.
 * - Lit by the scene's key light direction: crystals catch a specular, a sparse set of facets
 *   glints as the card turns, and grazing angles brighten (Fresnel).
 *
 * Output is premultiplied (One, OneMinusSrcAlpha) so highlights add light rather than only cover.
 * Colours are written as display (sRGB) values, like the 2D UI around the card.
 */

const VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying float vSide;

void main() {
  vLocal = position;
  vSide = 1.0 - abs(normal.z);
  vNormalView = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uFrost;
uniform float uCrack;
uniform float uMelt;
uniform vec2 uCard;
uniform vec2 uCrackOrigin0;
uniform vec2 uCrackOrigin1;

varying vec3 vLocal;
varying vec3 vNormalView;
varying vec3 vViewPosition;
varying float vSide;

const vec3 ICE_BODY = vec3(0.80, 0.90, 1.00);
const vec3 ICE_CRYSTAL = vec3(0.95, 0.98, 1.00);
const vec3 KEY_LIGHT = vec3(-0.38, 0.55, 0.74);

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  // Card face coordinates (0..1, y down), mirrored on the back so the pattern reads the same way
  // when the card is turned over.
  vec2 uv = vec2(vLocal.x / uCard.x + 0.5, 0.5 - vLocal.y / uCard.y);
  if (vLocal.z < 0.0) uv.x = 1.0 - uv.x;
  uv = clamp(uv, 0.001, 0.999);

  // Melting softens the crystals before they go: read coarser mip levels.
  vec3 tex = texture2D(uAtlas, uv, uMelt * 3.0).rgb;
  float crystal = tex.r;
  float arrival = tex.g;
  float crackLine = texture2D(uAtlas, uv).b;

  vec2 toEdge = min(uv, 1.0 - uv) * uCard;
  float rim = max(exp(-min(toEdge.x, toEdge.y) / 0.16), vSide);

  // Growth: covered where the frost has arrived; the card's thin side freezes first.
  float f = uFrost * 1.08;
  float cover = 1.0 - smoothstep(f - 0.07, f, arrival);
  cover = mix(cover, smoothstep(0.0, 0.12, uFrost), vSide);
  float front = cover * (1.0 - cover) * 4.0 * step(uFrost, 0.999);
  float grown = cover;

  // Melt: thinnest first (late-arriving, sparse crystals), the frosted edges last.
  // (Nothing melts, and nothing is wet, until uMelt starts: meltAt can be near 0 in the middle.)
  float melting = step(0.0005, uMelt);
  float meltAt = max((1.0 - arrival) * 0.72 + crystal * 0.22 + rim * 0.12 - 0.04, 0.03);
  float m = uMelt * 1.12;
  float melted = smoothstep(meltAt - 0.07, meltAt, m) * melting;
  float wetEdge = smoothstep(meltAt - 0.22, meltAt - 0.05, m) * (1.0 - melted) * melting * grown;
  cover *= 1.0 - melted;

  if (cover < 0.002 && crackLine < 0.01) discard;

  float density = clamp(0.55 * rim + 0.45 * crystal, 0.0, 1.0);
  float film = cover * (0.15 + 0.22 * rim) * (1.0 - 0.45 * uMelt);
  float crystals = cover * crystal * (0.30 + 0.50 * rim) * (1.0 - 0.6 * uMelt);
  float growthRim = front * (0.35 + 0.65 * crystal) * 0.75;

  vec3 color = mix(ICE_BODY, ICE_CRYSTAL, clamp(crystals / max(film + crystals, 1e-3), 0.0, 1.0));
  float alpha = film + crystals + growthRim;

  // Cracks spread from where the ice breaks, as bright fractures with a dark lip.
  vec2 p = uv * uCard;
  float reachDist = min(distance(p, uCrackOrigin0 * uCard), distance(p, uCrackOrigin1 * uCard) * 1.25);
  float reach = uCrack * 1.55;
  float crackShown = smoothstep(reach, reach - 0.12, reachDist) * step(0.001, uCrack);
  // Cracks only where ice has formed; while it melts they outlast the thinning ice a little.
  float crack = crackLine * crackShown * max(cover, grown * 0.6 * (1.0 - uMelt));
  float lip = texture2D(uAtlas, uv + vec2(0.0016, -0.0024)).b * crackShown * cover;
  color *= 1.0 - 0.35 * clamp(lip - crackLine, 0.0, 1.0);
  color = mix(color, vec3(1.0), crack * 0.8);
  alpha += crack * 0.55;

#ifndef LITE
  // Light: crystals tilt the surface; facets glint; grazing angles brighten.
  vec2 slope = vec2(dFdx(crystal), dFdy(crystal));
  vec3 n = normalize(vNormalView + vec3(-slope * 2.5, 0.0));
  vec3 v = normalize(-vViewPosition);
  vec3 h = normalize(KEY_LIGHT + v);
  float spec = pow(max(dot(n, h), 0.0), 40.0) * (0.25 + crystal) * density * cover;
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.45 * cover;

  vec2 cell = floor(uv * vec2(260.0, 168.0));
  float facet = step(0.975, hash(cell)) * step(0.35, crystal);
  vec3 facetNormal = normalize(vNormalView + vec3(hash(cell + 3.1) - 0.5, hash(cell + 7.7) - 0.5, 0.0) * 0.7);
  float glint = facet * pow(max(dot(reflect(-v, facetNormal), KEY_LIGHT), 0.0), 60.0) * cover * 1.6;

  float sheen = wetEdge * pow(max(dot(vNormalView, h), 0.0), 24.0) * 0.9 + wetEdge * 0.12;

  vec3 light = vec3(0.92, 0.97, 1.0) * (spec * 0.9 + glint) + vec3(0.85, 0.93, 1.0) * sheen;
  alpha += fresnel;
  color = mix(color, vec3(1.0), clamp(fresnel, 0.0, 1.0));
#else
  vec3 light = vec3(0.0);
#endif

  alpha = clamp(alpha, 0.0, 0.9);
  gl_FragColor = vec4(color * alpha + light, alpha);
}
`;

/** The ice shell's material. `lite` drops the lighting, for CPU renderers (software-rendering.ts). */
export function createIceMaterial(atlas: Texture, uniforms: FrostUniforms, lite: boolean): ShaderMaterial {
  const [o0, o1] = CRACK_ORIGINS;
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: lite ? { LITE: '' } : {},
    uniforms: {
      ...uniforms,
      uAtlas: { value: atlas },
      uCard: { value: new Vector2(CARD_WIDTH, CARD_HEIGHT) },
      uCrackOrigin0: { value: new Vector2(o0[0], o0[1]) },
      uCrackOrigin1: { value: new Vector2(o1[0], o1[1]) },
    },
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
}

/**
 * Makes a card material follow `uChill`: its colour loses saturation and shifts to icy blue (a
 * frozen surface scatters light), applied to the base colour before lighting, so the card keeps
 * its shading and the printed details keep their contrast.
 */
export function applyChill<M extends Material>(material: M, uniforms: FrostUniforms): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uChill = uniforms.uChill;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uChill;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        {
          float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 icy = vec3(luma) * vec3(0.74, 0.88, 1.12) + vec3(0.02, 0.05, 0.11);
          diffuseColor.rgb = mix(diffuseColor.rgb, icy, uChill * 0.72);
        }`
      );
  };
  material.customProgramCacheKey = () => 'card-chill';
  material.needsUpdate = true;
  return material;
}
