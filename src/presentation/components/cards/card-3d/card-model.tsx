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

import type { DebitCreditCardData } from '../debit-credit-flip-card';
import { displayCardNumber, formatCardExpiry } from '../card-display-format';
import { CARD_FACE_Z, TEXT_SLOTS, type TextSlot } from './card-layout';
import { toLoaderUrl, useLoader, useThree } from './r3f';
import { createTextGeometry, type TextGeometryOptions } from './text-geometry';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset (see metro.config.js)
const MODEL = require('../../../../../assets/models/card/card.glb');
/** Base colour without the per-card values (number, name, expiry, CVV), which are drawn as text. */
const BASE_COLOR_MAP = require('../../../../../assets/models/card/card-base-color.jpg');
/** glTF packing: G = roughness, B = metalness. */
const METAL_ROUGHNESS_MAP = require('../../../../../assets/models/card/card-metal-roughness.png');

/**
 * The chip's metalness. With the studio environment it is fully metallic and mirrors the softboxes.
 * Without one a fully metallic surface has nothing to reflect and renders almost black, so it is
 * scaled down: at 0.4 the chip keeps its gold and still catches highlights.
 */
const METALNESS = 1;
const METALNESS_WITHOUT_ENVIRONMENT = 0.4;
const MAX_ANISOTROPY = 8;
/** Printed text floats this far above the face to avoid z-fighting. */
const PRINT_OFFSET = 0.0006;
/** Embossed digits, like a physical card. */
const EMBOSS_DEPTH = 0.004;
const TABULAR = '0123456789•';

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

interface CardTextProps {
  text: string;
  slot: TextSlot;
  options: Omit<TextGeometryOptions, 'capHeight' | 'maxWidth' | 'align'>;
  material: Material;
  z: number;
}

function CardText({ text, slot, options, material, z }: CardTextProps) {
  const geometry = useMemo<BufferGeometry>(
    () =>
      createTextGeometry(text, {
        ...options,
        capHeight: slot.capHeight,
        maxWidth: slot.maxWidth,
        align: slot.align,
      }),
    [text, slot, options]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material} position={[slot.x, slot.y, z]} />;
}

export interface CardModelProps {
  data: DebitCreditCardData;
  detailsVisible: boolean;
  /**
   * GL drawn on the CPU (see software-rendering.ts): skip lighting, showing the texture's own
   * colours, and anisotropic filtering. Lit, a frame there takes about a second.
   */
  softwareRendered?: boolean;
  /** The scene has studio reflections (see card-environment.tsx). */
  environment?: boolean;
  onReady?: () => void;
}

/** The Meshy card model with the card's own details printed on it. Suspends while assets load. */
export function CardModel({
  data,
  detailsVisible,
  softwareRendered = false,
  environment = false,
  onReady,
}: CardModelProps) {
  const gltf = useLoader(GLTFLoader, toLoaderUrl(MODEL));
  const [baseColor, metalRoughness] = useLoader(TextureLoader, [
    toLoaderUrl(BASE_COLOR_MAP),
    toLoaderUrl(METAL_ROUGHNESS_MAP),
  ]);
  const maxAnisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy());

  const geometry = useMemo(() => findMesh(gltf.scene).geometry, [gltf]);

  const cardMaterial = useMemo(() => {
    for (const texture of [baseColor, metalRoughness]) {
      texture.flipY = false; // glTF UVs have their origin at the top-left
      texture.anisotropy = softwareRendered ? 1 : Math.min(MAX_ANISOTROPY, maxAnisotropy);
      texture.needsUpdate = true;
    }
    baseColor.colorSpace = SRGBColorSpace;
    if (softwareRendered) return new MeshBasicMaterial({ map: baseColor });
    return new MeshStandardMaterial({
      map: baseColor,
      roughnessMap: metalRoughness,
      metalnessMap: metalRoughness,
      roughness: 1,
      metalness: environment ? METALNESS : METALNESS_WITHOUT_ENVIRONMENT,
    });
  }, [baseColor, metalRoughness, maxAnisotropy, softwareRendered, environment]);

  const textMaterials = useMemo(() => {
    const material = (color: string, roughness: number, metalness = 0) =>
      softwareRendered
        ? new MeshBasicMaterial({ color })
        : new MeshStandardMaterial({ color, roughness, metalness });
    return {
      embossed: material('#E8ECF4', 0.35, 0.25),
      printed: material('#FFFFFF', 0.6),
      cvv: material('#1A1A1A', 0.8),
    };
  }, [softwareRendered]);

  useEffect(() => () => cardMaterial.dispose(), [cardMaterial]);
  useEffect(
    () => () => Object.values(textMaterials).forEach((material) => material.dispose()),
    [textMaterials]
  );
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const number = displayCardNumber(data, detailsVisible);
  const cvv = detailsVisible ? data.cvv : '•'.repeat(data.cvv.length || 3);
  const printZ = CARD_FACE_Z + PRINT_OFFSET;

  return (
    <group>
      <mesh geometry={geometry} material={cardMaterial} />

      {/* Embossed digits start slightly inside the face so no gap shows at grazing angles. */}
      <CardText
        text={number}
        slot={TEXT_SLOTS.number}
        options={NUMBER_TEXT}
        material={textMaterials.embossed}
        z={CARD_FACE_Z - EMBOSS_DEPTH / 4}
      />
      <CardText
        text={data.holderName.toUpperCase()}
        slot={TEXT_SLOTS.holder}
        options={HOLDER_TEXT}
        material={textMaterials.printed}
        z={printZ}
      />
      <CardText
        text={formatCardExpiry(data.expiryMonth, data.expiryYear)}
        slot={TEXT_SLOTS.expiry}
        options={EXPIRY_TEXT}
        material={textMaterials.printed}
        z={printZ}
      />

      <group rotation={[0, Math.PI, 0]}>
        <CardText
          text={cvv}
          slot={TEXT_SLOTS.cvv}
          options={CVV_TEXT}
          material={textMaterials.cvv}
          z={printZ}
        />
      </group>
    </group>
  );
}
