import { useEffect, useMemo, useRef } from 'react';
import { type BufferGeometry, Color, type Mesh, TextureLoader, Vector2 } from 'three';

import type { CardFrost, FrostUniforms } from './card-frost';
import { createIceMaterial } from './card-frost-material';
import { FrostParticleSystem } from './card-frost-particles';
import { toLoaderUrl, useFrame, useLoader, useThree } from './r3f';
import { MAX_FRAME_TIME } from './scene-support';

/** Channel-packed frost atlas and particle sprites, from motion/scripts/frost-textures.py. */
const FROST_ATLAS = require('../../../../../assets/models/card/card-frost.png');
const FROST_SPRITES = require('../../../../../assets/models/card/card-frost-particles.png');
export const FROST_TEXTURES = [FROST_ATLAS, FROST_SPRITES].map(toLoaderUrl);

/**
 * The ice shell sits over the card: the card's own mesh, a hair wider and tall enough in depth to
 * clear the embossed number (whose top is ~0.0115 from the centre; the face is at 0.00845).
 */
const SHELL_SCALE: [number, number, number] = [1.004, 1.006, 1.5];
/** Drawn after the card, its overlays (1, 2) and the printed text. */
const SHELL_RENDER_ORDER = 5;
/** Fade particles out over this many points before the canvas edge. */
const EDGE_FADE_PT = 18;

function useFrostTextures() {
  const [atlas, sprites] = useLoader(TextureLoader, FROST_TEXTURES);
  useMemo(() => {
    atlas.flipY = false; // the shader reads it with y down, like the card's glTF textures
    atlas.needsUpdate = true;
  }, [atlas]);
  return { atlas, sprites };
}

export interface FrostShellProps {
  geometry: BufferGeometry;
  uniforms: FrostUniforms;
  softwareRendered: boolean;
}

/** The ice over the card, in the card's own frame (it turns with the card). Hidden while clear. */
export function FrostShell({ geometry, uniforms, softwareRendered }: FrostShellProps) {
  const { atlas } = useFrostTextures();
  const mesh = useRef<Mesh>(null);
  const material = useMemo(
    () => createIceMaterial(atlas, uniforms, softwareRendered),
    [atlas, uniforms, softwareRendered]
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    if (mesh.current) mesh.current.visible = uniforms.uFrost.value > 5e-4 || uniforms.uCrack.value > 5e-4;
  });

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      scale={SHELL_SCALE}
      renderOrder={SHELL_RENDER_ORDER}
      visible={uniforms.uFrost.value > 5e-4}
    />
  );
}

export interface FrostRigProps {
  frost: CardFrost;
  /** The screen colour behind the canvas: mist is tinted to show on light screens. */
  background: string;
}

/**
 * Steps the card's ice and its particles every frame while either moves, and asks for frames
 * only while they do (the canvas renders on demand).
 */
export function FrostRig({ frost, background }: FrostRigProps) {
  const { sprites } = useFrostTextures();
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);
  const particles = useMemo(() => new FrostParticleSystem(sprites), [sprites]);
  useEffect(() => () => particles.dispose(), [particles]);

  useEffect(() => frost.attachRenderer(() => invalidate()), [frost, invalidate]);

  useEffect(() => {
    const buffer = gl.getDrawingBufferSize(new Vector2());
    const light = new Color(background).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    particles.configure({ width: buffer.x, height: buffer.y }, EDGE_FADE_PT * dpr, light);
  }, [gl, size.width, size.height, dpr, background, particles]);

  const lastTime = useRef(0);
  useFrame(() => {
    const time = performance.now() / 1000;
    const dt = lastTime.current ? Math.min(time - lastTime.current, MAX_FRAME_TIME) : 0;
    lastTime.current = time;
    const moving = frost.step(time);
    for (const kind of frost.takeBursts()) particles.emit(kind, time);
    const flying = particles.update(time, dt);
    if (moving || flying) invalidate();
    else lastTime.current = 0;
  });

  return <mesh geometry={particles.geometry} material={particles.material} renderOrder={10} frustumCulled={false} />;
}
