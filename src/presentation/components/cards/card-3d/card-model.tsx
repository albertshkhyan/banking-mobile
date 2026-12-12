import { useEffect, useMemo } from 'react';
import {
  type BufferGeometry,
  type Material,
  type Object3D,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  TextureLoader,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import type { CardFinish } from '../../../../domain/entities/card';
import type { DebitCreditCardData } from '../debit-credit-flip-card';
import { CARD_FINISH_STYLES } from '../card-finishes';
import { displayCardNumber, formatCardExpiry } from '../card-display-format';
import { ENV_MAP_URL } from './card-environment';
import type { FrostUniforms } from './card-frost';
import { FROST_TEXTURES, FrostShell } from './card-frost-effects';
import { applyChill } from './card-frost-material';
import { CARD_FACE_Z, TEXT_SLOTS, type TextSlot } from './card-layout';
import { toLoaderUrl, useLoader, useThree } from './r3f';
import { acquireTextGeometry, releaseTextGeometry, type TextGeometryOptions } from './text-geometry';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset (see metro.config.js)
const MODEL = require('../../../../../assets/models/card/card.glb');
/** Base colour without the per-card values (number, name, expiry, CVV), which are drawn as text. */
const BASE_COLOR_MAP = require('../../../../../assets/models/card/card-base-color.jpg');
/** glTF packing: G = roughness, B = metalness. */
const METAL_ROUGHNESS_MAP = require('../../../../../assets/models/card/card-metal-roughness.png');
/** Chip, magnetic strip, signature panel and CVV box, keyed out of the base colour (see motion/scripts/card-overlay.py). */
const OVERLAY_MAP = require('../../../../../assets/models/card/card-overlay.png');
/** The small labels, white on transparent, tinted per finish. */
const LABELS_MAP = require('../../../../../assets/models/card/card-overlay-labels.png');

const MODEL_URL = toLoaderUrl(MODEL);
/** One list for loading and preloading: R3F caches by loader plus these inputs, in this order. */
const CARD_TEXTURES = [BASE_COLOR_MAP, METAL_ROUGHNESS_MAP, OVERLAY_MAP, LABELS_MAP].map(toLoaderUrl);

/**
 * Starts loading the model, its textures and the studio map, so a card mounting later finds
 * them in R3F's cache instead of suspending. Needs no GL context; safe to call more than once.
 */
export function preloadCardAssets(): void {
  useLoader.preload(GLTFLoader, MODEL_URL);
  useLoader.preload(TextureLoader, CARD_TEXTURES);
  useLoader.preload(TextureLoader, ENV_MAP_URL);
  useLoader.preload(TextureLoader, FROST_TEXTURES);
}

/**
 * The chip's metalness. With the studio environment it is fully metallic and mirrors the softboxes.
 * Without one a fully metallic surface has nothing to reflect and renders almost black, so it is
 * scaled down: at 0.4 the chip keeps its gold and still catches highlights.
 */
const METALNESS = 1;
const METALNESS_WITHOUT_ENVIRONMENT = 0.4;
/** Metallic finishes are scaled the same way without an environment. */
const FINISH_METALNESS_SCALE = METALNESS_WITHOUT_ENVIRONMENT / METALNESS;
const MAX_ANISOTROPY = 8;
/** Printed text floats this far above the face to avoid z-fighting. */
const PRINT_OFFSET = 0.0006;
/** Embossed digits, like a physical card. */
const EMBOSS_DEPTH = 0.004;
const TABULAR = '0123456789•';

/**
 * The overlays share the body's geometry and so its depth: they pass the depth test on equal
 * depth, and a negative polygon offset pulls them a hair closer for drivers that round differently.
 */
const OVERLAY_SETTINGS = {
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
} as const;

const NUMBER_TEXT: Omit<TextGeometryOptions, 'capHeight' | 'maxWidth' | 'align'> = {
  tabularChars: TABULAR,
  depth: EMBOSS_DEPTH,
};
const HOLDER_TEXT = { letterSpacing: 0.04 };
const EXPIRY_TEXT = { tabularChars: TABULAR, letterSpacing: 0.02 };
const CVV_TEXT = { tabularChars: TABULAR, letterSpacing: 0.18 };

function findMesh(root: Object3D): Mesh {
  let found: Mesh | null = null;
  root.traverse((object) => {
    if (!found && object instanceof Mesh) found = object;
  });
  if (!found) throw new Error('card.glb contains no mesh');
  return found;
}

export type CardTextKind = 'number' | 'holder' | 'expiry' | 'cvv';

export interface CardTextSpec {
  kind: CardTextKind;
  text: string;
  slot: TextSlot;
  options: TextGeometryOptions;
}

function textSpec(kind: CardTextKind, text: string, options: Partial<TextGeometryOptions>): CardTextSpec {
  const slot = TEXT_SLOTS[kind];
  return {
    kind,
    text,
    slot,
    options: { ...options, capHeight: slot.capHeight, maxWidth: slot.maxWidth, align: slot.align },
  };
}

/**
 * The lines of text a card prints, with the exact geometry options the model renders them with,
 * so they can be built ahead of time (see text-geometry.ts) under the same cache keys.
 */
export function cardTextSpecs(
  data: DebitCreditCardData,
  detailsVisible: boolean,
  faces: 'both' | 'front'
): CardTextSpec[] {
  // The code is empty while a cached card refreshes: keep the mask rather than print nothing.
  const cvv = detailsVisible && data.cvv ? data.cvv : '•'.repeat(data.cvv.length || 3);
  const specs = [
    textSpec('number', displayCardNumber(data, detailsVisible), NUMBER_TEXT),
    textSpec('holder', data.holderName.toUpperCase(), HOLDER_TEXT),
    textSpec('expiry', formatCardExpiry(data.expiryMonth, data.expiryYear), EXPIRY_TEXT),
  ];
  if (faces === 'both') specs.push(textSpec('cvv', cvv, CVV_TEXT));
  return specs;
}

interface CardTextProps {
  spec: CardTextSpec;
  material: Material;
  z: number;
}

function CardText({ spec, material, z }: CardTextProps) {
  const { text, slot, options } = spec;
  const geometry = useMemo<BufferGeometry>(() => acquireTextGeometry(text, options), [text, options]);
  useEffect(() => () => releaseTextGeometry(geometry), [geometry]);
  return <mesh geometry={geometry} material={material} position={[slot.x, slot.y, z]} />;
}

export interface CardModelProps {
  data: DebitCreditCardData;
  detailsVisible: boolean;
  /** The card's look (see ../card-finishes.ts). 'classic' is the textured blue card. */
  finish?: CardFinish;
  /** 'front' leaves out the back's security code, for cards that are never turned over. */
  faces?: 'both' | 'front';
  /**
   * GL drawn on the CPU (see software-rendering.ts): skip lighting, showing the texture's own
   * colours, and anisotropic filtering. Lit, a frame there takes about a second.
   */
  softwareRendered?: boolean;
  /** The scene has studio reflections (see card-environment.tsx). */
  environment?: boolean;
  /**
   * The card's ice (see card-frost.ts): when given, the card can freeze. Its body and overlays
   * shift to icy blue with `uChill`, and an ice shell covers it.
   */
  frost?: FrostUniforms;
  onReady?: () => void;
}

/** The Meshy card model with the card's own details printed on it. Suspends while assets load. */
export function CardModel({
  data,
  detailsVisible,
  finish = 'classic',
  faces = 'both',
  softwareRendered = false,
  environment = false,
  frost,
  onReady,
}: CardModelProps) {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  const [baseColor, metalRoughness, overlay, labels] = useLoader(TextureLoader, CARD_TEXTURES);
  const maxAnisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy());
  const style = CARD_FINISH_STYLES[finish];
  const classic = finish === 'classic';

  const geometry = useMemo(() => findMesh(gltf.scene).geometry, [gltf]);

  useMemo(() => {
    for (const texture of [baseColor, metalRoughness, overlay, labels]) {
      texture.flipY = false; // glTF UVs have their origin at the top-left
      texture.anisotropy = softwareRendered ? 1 : Math.min(MAX_ANISOTROPY, maxAnisotropy);
      texture.needsUpdate = true;
    }
    for (const texture of [baseColor, overlay, labels]) texture.colorSpace = SRGBColorSpace;
  }, [baseColor, metalRoughness, overlay, labels, maxAnisotropy, softwareRendered]);

  const cardMaterial = useMemo(() => {
    if (classic) {
      if (softwareRendered) return new MeshBasicMaterial({ map: baseColor });
      return new MeshStandardMaterial({
        map: baseColor,
        roughnessMap: metalRoughness,
        metalnessMap: metalRoughness,
        roughness: 1,
        metalness: environment ? METALNESS : METALNESS_WITHOUT_ENVIRONMENT,
      });
    }
    if (softwareRendered) return new MeshBasicMaterial({ color: style.color });
    return new MeshStandardMaterial({
      color: style.color,
      metalness: environment ? style.metalness : style.metalness * FINISH_METALNESS_SCALE,
      roughness: style.roughness,
    });
  }, [classic, style, baseColor, metalRoughness, softwareRendered, environment]);

  /** Chip and panels, then the labels, laid over a plain-coloured body. */
  const overlayMaterials = useMemo(() => {
    if (classic) return null;
    if (softwareRendered) {
      return {
        overlay: new MeshBasicMaterial({ map: overlay, ...OVERLAY_SETTINGS }),
        labels: new MeshBasicMaterial({ map: labels, color: style.labelColor, ...OVERLAY_SETTINGS }),
      };
    }
    return {
      overlay: new MeshStandardMaterial({
        map: overlay,
        roughnessMap: metalRoughness,
        metalnessMap: metalRoughness,
        roughness: 1,
        metalness: environment ? METALNESS : METALNESS_WITHOUT_ENVIRONMENT,
        ...OVERLAY_SETTINGS,
      }),
      labels: new MeshStandardMaterial({
        map: labels,
        color: style.labelColor,
        roughness: 0.6,
        ...OVERLAY_SETTINGS,
      }),
    };
  }, [classic, style, overlay, labels, metalRoughness, softwareRendered, environment]);

  // A card that can freeze: its body and overlays shift to icy blue with the ice (the printed
  // details keep their colour, so they stay readable under it).
  useMemo(() => {
    if (!frost) return;
    applyChill(cardMaterial, frost);
    if (overlayMaterials) Object.values(overlayMaterials).forEach((material) => applyChill(material, frost));
  }, [cardMaterial, overlayMaterials, frost]);

  const textMaterials = useMemo(() => {
    const material = (color: string, roughness: number, metalness = 0) =>
      softwareRendered
        ? new MeshBasicMaterial({ color })
        : new MeshStandardMaterial({ color, roughness, metalness });
    return {
      embossed: material(style.ink.embossed, 0.35, 0.25),
      printed: material(style.ink.printed, 0.6),
      cvv: material('#1A1A1A', 0.8),
    };
  }, [softwareRendered, style]);

  useEffect(() => () => cardMaterial.dispose(), [cardMaterial]);
  useEffect(
    () => () => {
      if (overlayMaterials) Object.values(overlayMaterials).forEach((material) => material.dispose());
    },
    [overlayMaterials]
  );
  useEffect(
    () => () => Object.values(textMaterials).forEach((material) => material.dispose()),
    [textMaterials]
  );
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const specs = useMemo(() => cardTextSpecs(data, detailsVisible, faces), [data, detailsVisible, faces]);
  const [number, holder, expiry, cvv] = specs;
  const printZ = CARD_FACE_Z + PRINT_OFFSET;

  return (
    <group>
      <mesh geometry={geometry} material={cardMaterial} />
      {overlayMaterials && (
        <>
          <mesh geometry={geometry} material={overlayMaterials.overlay} renderOrder={1} />
          <mesh geometry={geometry} material={overlayMaterials.labels} renderOrder={2} />
        </>
      )}

      {/* Embossed digits start slightly inside the face so no gap shows at grazing angles. */}
      <CardText spec={number} material={textMaterials.embossed} z={CARD_FACE_Z - EMBOSS_DEPTH / 4} />
      <CardText spec={holder} material={textMaterials.printed} z={printZ} />
      <CardText spec={expiry} material={textMaterials.printed} z={printZ} />

      {cvv && (
        <group rotation={[0, Math.PI, 0]}>
          <CardText spec={cvv} material={textMaterials.cvv} z={printZ} />
        </group>
      )}

      {frost && <FrostShell geometry={geometry} uniforms={frost} softwareRendered={softwareRendered} />}
    </group>
  );
}
