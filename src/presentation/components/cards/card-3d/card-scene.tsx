import { Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { type Group, MathUtils, PerspectiveCamera } from 'three';

import { CardEnvironment, ENVIRONMENT_DIFFUSE } from './card-environment';
import { CARD_WIDTH } from './card-layout';
import { CardModel, type CardModelProps } from './card-model';
import type { CardMotion } from './card-motion';
import { useFrame, useThree } from './r3f';
import { isAtRest, stepSpring, type SpringConfig, type SpringValue } from './spring';

/** Narrow field of view: enough perspective to read as 3D without distorting the card. */
export const CAMERA_FOV = 22;

/**
 * Flips, releases and the entrance. Slightly underdamped: the card speeds up, carries the momentum
 * of a fling and lands with a barely visible overshoot (~1.5%) instead of crawling to a stop.
 */
const TURN_SPRING: SpringConfig = { response: 0.6, dampingRatio: 0.8 };
/** Exponential smoothing rate (1/s) while the card follows the finger. */
const DRAG_RATE = 24;
/** Pose the card eases in from when it first appears. */
const ENTRANCE_ANGLE = -0.55;
const ENTRANCE_TILT = 0.22;
/** While edge-on mid-flip the card tips slightly and moves back, keeping its near edge in frame. */
const FLIP_TILT = 0.12;
const FLIP_PUSH_BACK = 0.5;
/** Radians: below a tenth of a point at the card's edge. */
const REST_EPSILON = 5e-4;
/** Step for the first frame after a pause, whose delta would otherwise span the whole pause. */
const RESUME_FRAME_TIME = 1 / 60;
/** Longest step per frame: below 10 fps the animation slows down rather than jumping. */
const MAX_FRAME_TIME = 0.1;

/**
 * Light levels, in physical units. Without the studio environment, ambient + key ≈ π shows the
 * texture at its designed colours (a face turned to the viewer gets ≈ 1.04 × its base colour). The
 * environment adds about ENVIRONMENT_DIFFUSE × base colour of its own, so the ambient light gives
 * that much back: (0.525 − 0.26) × π ≈ 0.83.
 */
const AMBIENT = 1.65;
const AMBIENT_WITH_ENVIRONMENT = AMBIENT - ENVIRONMENT_DIFFUSE * Math.PI;

/** Places the camera so the card, at rest, spans `cardWidthPx` of the canvas width. */
function CameraRig({ cardWidthPx }: { cardWidthPx: number }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || size.width <= 0 || cardWidthPx <= 0) return;
    const halfWidth = (CARD_WIDTH / 2) * (size.width / cardWidthPx);
    const halfHeight = halfWidth * (size.height / size.width);
    camera.fov = CAMERA_FOV;
    // The camera sits ~3.8 units back and the card never comes within ~3.3, so a near plane of 1
    // costs nothing and keeps enough depth precision to separate the printed text from the face.
    // At 0.1 the CVV flickered while the card settled on the iOS Simulator's software renderer.
    camera.near = 1;
    camera.far = 20;
    camera.position.set(0, 0, halfHeight / Math.tan(MathUtils.degToRad(CAMERA_FOV / 2)));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, cardWidthPx, invalidate]);

  return null;
}

function settle(spring: SpringValue, target: number) {
  spring.value = target;
  spring.velocity = 0;
}

/** Moves the card towards the motion target; renders only while something is moving. */
function MotionRig({
  motion,
  reduceMotion,
  children,
}: {
  motion: CardMotion;
  reduceMotion: boolean;
  children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const pose = useRef({
    angle: { value: reduceMotion ? 0 : ENTRANCE_ANGLE, velocity: 0 },
    tilt: { value: reduceMotion ? 0 : ENTRANCE_TILT, velocity: 0 },
  });
  const resting = useRef(true);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => motion.attachRenderer(() => invalidate()), [motion, invalidate]);

  useFrame((_, delta) => {
    const node = group.current;
    if (!node) return;
    const { angle, tilt } = pose.current;
    const target = motion.targetAngle;
    // Follow real time, so slow renderers (e.g. the iOS Simulator) keep the same pace, except on the
    // first frame after a pause: its delta spans the whole pause.
    const dt = resting.current ? RESUME_FRAME_TIME : Math.min(delta, MAX_FRAME_TIME);

    if (motion.dragging) {
      // Track the finger, and its speed, so letting go carries on from the same motion.
      const previous = angle.value;
      angle.value = MathUtils.damp(angle.value, target, DRAG_RATE, dt);
      angle.velocity = dt > 0 ? (angle.value - previous) / dt : 0;
    } else if (reduceMotion) {
      settle(angle, target);
    } else {
      stepSpring(angle, target, TURN_SPRING, dt);
    }
    if (reduceMotion) settle(tilt, 0);
    else stepSpring(tilt, 0, TURN_SPRING, dt);

    const settled = isAtRest(angle, target, REST_EPSILON) && isAtRest(tilt, 0, REST_EPSILON);
    if (settled) {
      settle(angle, target);
      settle(tilt, 0);
    }

    const edgeOn = Math.abs(Math.sin(angle.value));
    // The phone's own movement (DeviceTilt) adds a few degrees on top, already smoothed.
    node.rotation.set(
      tilt.value + edgeOn * FLIP_TILT + motion.deviceTiltX,
      angle.value + motion.deviceTiltY,
      0
    );
    node.position.z = -edgeOn * FLIP_PUSH_BACK;

    resting.current = settled && !motion.dragging;
    motion.reportMoving(!resting.current);
    if (!settled) invalidate();
  });

  return <group ref={group}>{children}</group>;
}

/**
 * Waits for the GL thread to finish the previous frame before drawing the next. expo-gl otherwise
 * queues frames without limit: on a renderer slower than the display (the iOS Simulator draws on
 * the CPU) the queue grows and the card falls seconds, then minutes, behind. Waiting before drawing
 * rather than after leaves the JS thread free while the GL thread works.
 */
function RenderOneFrameAtATime() {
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
function PresentLastFrame() {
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

export interface CardSceneProps extends CardModelProps {
  motion: CardMotion;
  /** Studio reflections (see card-environment.tsx); off on GPUs that can't prefilter them. */
  environment: boolean;
  reduceMotion: boolean;
  /** Card width at rest, in canvas pixels. */
  cardWidthPx: number;
  background: string;
}

export function CardScene({
  motion,
  reduceMotion,
  cardWidthPx,
  background,
  environment,
  ...model
}: CardSceneProps) {
  const lit = environment && !model.softwareRendered;
  return (
    <>
      {model.softwareRendered && <RenderOneFrameAtATime />}
      {Platform.OS === 'ios' && <PresentLastFrame />}
      <color attach="background" args={[background]} />
      <CameraRig cardWidthPx={cardWidthPx} />
      <ambientLight intensity={lit ? AMBIENT_WITH_ENVIRONMENT : AMBIENT} />
      <directionalLight position={[-2, 3, 5]} intensity={1.75} />
      <directionalLight position={[3, -1, 2]} intensity={0.35} />
      {/* The studio map loads in the model's boundary: the card first shows (and reports ready)
          with its reflections in place, never with the lowered ambient light and nothing to mirror. */}
      <Suspense fallback={null}>
        {lit && <CardEnvironment />}
        <MotionRig motion={motion} reduceMotion={reduceMotion}>
          <CardModel {...model} environment={lit} />
        </MotionRig>
      </Suspense>
    </>
  );
}
