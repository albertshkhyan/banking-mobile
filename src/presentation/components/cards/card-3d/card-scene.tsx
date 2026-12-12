import { Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { type Group, MathUtils, PerspectiveCamera } from 'three';

import { CardEnvironment } from './card-environment';
import type { CardFrost } from './card-frost';
import { FrostRig } from './card-frost-effects';
import { CAMERA_FOV, CARD_WIDTH } from './card-layout';
import { CardModel, type CardModelProps } from './card-model';
import type { CardMotion } from './card-motion';
import { useFrame, useThree } from './r3f';
import {
  CardLights,
  MAX_FRAME_TIME,
  PresentLastFrame,
  RenderOneFrameAtATime,
  RESUME_FRAME_TIME,
} from './scene-support';
import { DRAG_RATE, isAtRest, stepSpring, TURN_SPRING, type SpringValue } from './spring';

/** Pose the card eases in from when it first appears. */
const ENTRANCE_ANGLE = -0.55;
const ENTRANCE_TILT = 0.22;
/** While edge-on mid-flip the card tips slightly and moves back, keeping its near edge in frame. */
const FLIP_TILT = 0.12;
const FLIP_PUSH_BACK = 0.5;
/** Radians: below a tenth of a point at the card's edge. */
const REST_EPSILON = 5e-4;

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

export interface CardSceneProps extends Omit<CardModelProps, 'frost'> {
  motion: CardMotion;
  /** The card's ice, following its frozen status (see card-frost.ts). */
  ice: CardFrost;
  /** Studio reflections (see card-environment.tsx); off on GPUs that can't prefilter them. */
  environment: boolean;
  reduceMotion: boolean;
  /** Card width at rest, in canvas pixels. */
  cardWidthPx: number;
  background: string;
}

export function CardScene({
  motion,
  ice,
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
      <CardLights lit={lit} />
      {/* The studio map loads in the model's boundary: the card first shows (and reports ready)
          with its reflections in place, never with the lowered ambient light and nothing to mirror. */}
      <Suspense fallback={null}>
        {lit && <CardEnvironment />}
        <MotionRig motion={motion} reduceMotion={reduceMotion}>
          <CardModel {...model} environment={lit} frost={ice.uniforms} />
        </MotionRig>
        {/* Mist and ice particles live in the world around the card, not on it. */}
        <FrostRig frost={ice} background={background} />
      </Suspense>
    </>
  );
}
