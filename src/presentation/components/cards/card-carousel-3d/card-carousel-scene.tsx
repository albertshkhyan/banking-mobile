import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { type Group, PerspectiveCamera } from 'three';

import type { Card } from '../../../../domain/entities/card';
import { CardEnvironment } from '../card-3d/card-environment';
import { CAMERA_FOV } from '../card-3d/card-layout';
import { CardModel } from '../card-3d/card-model';
import { useFrame, useThree } from '../card-3d/r3f';
import {
  CardLights,
  MAX_FRAME_TIME,
  PresentLastFrame,
  RenderOneFrameAtATime,
  RESUME_FRAME_TIME,
} from '../card-3d/scene-support';
import { angleOf, type CarouselMetrics, isVisible, poseAt } from './card-carousel-layout';
import type { CarouselMotion } from './card-carousel-motion';

export interface CardCarouselSceneProps {
  cards: Card[];
  /** Indices of the cards mounted so far (the front card first, the rest a frame apart). */
  mounted: number[];
  motion: CarouselMotion;
  metrics: CarouselMetrics;
  softwareRendered: boolean;
  /** Studio reflections (see card-environment.tsx); off on GPUs that can't prefilter them. */
  environment: boolean;
  background: string;
  /** The front card's model is ready: the wheel can show. */
  onReady: () => void;
}

/** Places the camera so one scene unit is one dp at the front card, with planes hugging the drum. */
function CarouselCameraRig({ metrics }: { metrics: CarouselMetrics }) {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = CAMERA_FOV;
    camera.near = metrics.near;
    camera.far = metrics.far;
    camera.position.set(0, 0, metrics.cameraZ);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, metrics, invalidate]);

  return null;
}

/** Steps the drum each frame and poses the card groups; renders only while it moves. */
function CarouselRig({
  motion,
  groups,
}: {
  motion: CarouselMotion;
  groups: React.RefObject<Map<number, Group>>;
}) {
  const resting = useRef(true);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => motion.attachRenderer(() => invalidate()), [motion, invalidate]);

  useFrame((_, delta) => {
    // Follow real time, so slow renderers keep the same pace, except on the first frame after a
    // pause: its delta spans the whole pause.
    const dt = resting.current ? RESUME_FRAME_TIME : Math.min(delta, MAX_FRAME_TIME);
    const moving = motion.advance(dt);
    const m = motion.metrics;
    if (m) {
      groups.current.forEach((group, index) => {
        const theta = angleOf(index, motion.rotation.value, m.step);
        const pose = poseAt(theta, m.radius);
        group.position.set(0, pose.y, pose.z);
        group.rotation.x = pose.rotationX;
        group.visible = isVisible(theta);
        group.scale.setScalar(m.unitsPerModel);
      });
    }
    resting.current = !moving;
    motion.reportMoving(moving);
    if (moving) invalidate();
  });

  return null;
}

export function CardCarouselScene({
  cards,
  mounted,
  motion,
  metrics,
  softwareRendered,
  environment,
  background,
  onReady,
}: CardCarouselSceneProps) {
  const lit = environment && !softwareRendered;
  const groups = useRef(new Map<number, Group>());
  const register = useCallback((index: number) => (node: Group | null) => {
    if (node) groups.current.set(index, node);
    else groups.current.delete(index);
  }, []);
  const invalidate = useThree((state) => state.invalidate);
  // A card's model is in the scene: draw it (nothing may be moving), and the front one makes
  // the wheel ready.
  const modelReady = useMemo(
    () =>
      cards.map((_, index) => () => {
        invalidate();
        if (index === motion.front) onReady();
      }),
    [cards, invalidate, motion, onReady]
  );

  return (
    <>
      {softwareRendered && <RenderOneFrameAtATime />}
      {Platform.OS === 'ios' && <PresentLastFrame />}
      <color attach="background" args={[background]} />
      <CarouselCameraRig metrics={metrics} />
      <CardLights lit={lit} />
      <Suspense fallback={null}>{lit && <CardEnvironment />}</Suspense>
      <CarouselRig motion={motion} groups={groups} />
      {mounted.map((index) => {
        const card = cards[index];
        const theta = angleOf(index, motion.rotation.value, metrics.step);
        const pose = poseAt(theta, metrics.radius);
        return (
          // Each card in its own boundary, so one still loading never hides the others.
          <Suspense key={card.id} fallback={null}>
            <group
              ref={register(index)}
              position={[0, pose.y, pose.z]}
              rotation={[pose.rotationX, 0, 0]}
              visible={isVisible(theta)}
              scale={metrics.unitsPerModel}
            >
              <CardModel
                data={card}
                finish={card.finish}
                faces="front"
                detailsVisible={false}
                softwareRendered={softwareRendered}
                environment={lit}
                onReady={modelReady[index]}
              />
            </group>
          </Suspense>
        );
      })}
    </>
  );
}
