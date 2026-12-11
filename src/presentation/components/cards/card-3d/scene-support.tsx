import { useEffect, useRef } from 'react';

import { ENVIRONMENT_DIFFUSE } from './card-environment';
import { useFrame, useThree } from './r3f';

/**
 * Pieces shared by every card scene (the single card in card-scene.tsx and the wheel in
 * ../card-carousel-3d): lights, and the frame pacing the renderers need.
 */

/** Step for the first frame after a pause, whose delta would otherwise span the whole pause. */
export const RESUME_FRAME_TIME = 1 / 60;
/** Longest step per frame: below 10 fps the animation slows down rather than jumping. */
export const MAX_FRAME_TIME = 0.1;

/**
 * Light levels, in physical units. Without the studio environment, ambient + key ≈ π shows the
 * texture at its designed colours (a face turned to the viewer gets ≈ 1.04 × its base colour). The
 * environment adds about ENVIRONMENT_DIFFUSE × base colour of its own, so the ambient light gives
 * that much back: (0.525 − 0.26) × π ≈ 0.83.
 */
export const AMBIENT = 1.65;
export const AMBIENT_WITH_ENVIRONMENT = AMBIENT - ENVIRONMENT_DIFFUSE * Math.PI;

/** The card's lights: an ambient fill, a key from the upper left and a low kicker from the right. */
export function CardLights({ lit }: { lit: boolean }) {
  return (
    <>
      <ambientLight intensity={lit ? AMBIENT_WITH_ENVIRONMENT : AMBIENT} />
      <directionalLight position={[-2, 3, 5]} intensity={1.75} />
      <directionalLight position={[3, -1, 2]} intensity={0.35} />
    </>
  );
}

/**
 * Waits for the GL thread to finish the previous frame before drawing the next. expo-gl otherwise
 * queues frames without limit: on a renderer slower than the display (the iOS Simulator draws on
 * the CPU) the queue grows and the card falls seconds, then minutes, behind. Waiting before drawing
 * rather than after leaves the JS thread free while the GL thread works.
 */
export function RenderOneFrameAtATime() {
  useFrame(({ gl, scene, camera }) => {
    (gl.getContext() as WebGL2RenderingContext & { flushEXP?: () => void }).flushEXP?.();
    gl.render(scene, camera);
  }, 1); // A positive priority replaces R3F's own render call.
  return null;
}

/** Identical frames rendered after the last one, each this long after the previous frame. */
const TRAILING_FRAMES = 2;
/** Longer than any gap between animation frames, so trailing frames only follow the last one. */
const TRAILING_FRAME_DELAY_MS = 60;

/**
 * iOS: expo-gl presents frames from its GL thread, and a presented frame only reaches the screen
 * once something presents or commits after it. While the card moves, the next frame does that. A
 * lone frame, such as the number being revealed, would stay invisible until the card next moved,
 * so after each burst of frames this renders a couple more, identical ones. One is not always
 * enough: on a slow renderer it can be presented together with the frame it should reveal.
 */
export function PresentLastFrame() {
  const invalidate = useThree((state) => state.invalidate);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const trailingLeft = useRef(0);
  const trailingFrame = useRef(false);

  useFrame(() => {
    clearTimeout(timer.current);
    // Any frame not requested here starts a new burst.
    if (trailingFrame.current) trailingFrame.current = false;
    else trailingLeft.current = TRAILING_FRAMES;
    if (trailingLeft.current === 0) return;
    timer.current = setTimeout(() => {
      trailingLeft.current -= 1;
      trailingFrame.current = true;
      invalidate();
    }, TRAILING_FRAME_DELAY_MS);
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  return null;
}
