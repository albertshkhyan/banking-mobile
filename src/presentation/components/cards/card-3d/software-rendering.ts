import { WebGLRenderer } from 'three';

import type { GLProps } from './r3f';

/**
 * GL drawn on the CPU rather than a GPU: the iOS Simulator's OpenGL ES ("Apple Software Renderer"),
 * SwiftShader or llvmpipe. The card adapts so it still animates smoothly there:
 * - no MSAA (createCardRenderer): with it, a frame takes ~70 ms; without, ~15 ms;
 * - unlit materials (CardModel): the lit ones cost ~0.9 s per frame;
 * - one frame in flight at a time (CardScene), so frames can't queue up.
 */
const SOFTWARE_RENDERER = /software|swiftshader|llvmpipe/i;

export function isSoftwareRendered(context: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  return SOFTWARE_RENDERER.test(String(context.getParameter(context.RENDERER)));
}

/** What R3F passes a renderer factory: its default renderer options, canvas included. */
type RendererDefaults = Parameters<Extract<GLProps, (defaults: never) => unknown>>[0];

/**
 * Renderer factory for the card's Canvas on iOS (the `gl` prop): R3F's defaults, without MSAA on a
 * CPU renderer. R3F passes the setting on to expo-gl's GLView, which applies it the next time the
 * view changes size (see the card's canvas style).
 */
export function createCardRenderer(defaults: RendererDefaults): WebGLRenderer {
  // R3F's native canvas stand-in returns expo-gl's context; it requires the options argument.
  const context = (defaults.canvas as HTMLCanvasElement).getContext('webgl2', {});
  const softwareRendered = context !== null && isSoftwareRendered(context);
  return new WebGLRenderer({ ...defaults, antialias: !softwareRendered });
}
