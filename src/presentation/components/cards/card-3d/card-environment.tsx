import { useLayoutEffect } from 'react';
import {
  EquirectangularReflectionMapping,
  SRGBColorSpace,
  TextureLoader,
  type WebGLRenderer,
} from 'three';

import { toLoaderUrl, useLoader, useThree } from './r3f';

const ENV_MAP = require('../../../../../assets/models/card/card-env.jpg');
/** For preloading alongside the card's own textures (card-model.tsx). */
export const ENV_MAP_URL = toLoaderUrl(ENV_MAP);

/**
 * Studio reflections for the card: a 1024 × 512 equirectangular map baked in Blender by
 * motion/blender/card_studio.py (a broad softbox just above the viewer, a cool strip to the right,
 * a warm kicker to the left, a dim top fill over a grey gradient). It lights the card as well as
 * reflecting in it, so CardScene lowers its ambient light while it is on.
 *
 * Diffuse light it adds to a face turned to the viewer, as a share of the base colour (computed
 * from the image): about 0.26. That is what CardScene's light levels are balanced against.
 */
export const ENVIRONMENT_DIFFUSE = 0.26;

/**
 * three.js prefilters an environment into a PMREM by rendering to half-float targets. WebGL2 needs
 * a colour-buffer-float extension for that; without it the reflections come out black, so the card
 * keeps its plain lighting instead.
 */
export function supportsEnvironment(gl: WebGLRenderer): boolean {
  return (
    gl.capabilities.isWebGL2 &&
    (gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float'))
  );
}

/** Sets the studio map as the scene's environment. Suspends while the image loads. */
export function CardEnvironment() {
  const texture = useLoader(TextureLoader, ENV_MAP_URL);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    texture.mapping = EquirectangularReflectionMapping;
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    scene.environment = texture;
    invalidate();
    return () => {
      scene.environment = null;
    };
  }, [texture, scene, invalidate]);

  return null;
}
