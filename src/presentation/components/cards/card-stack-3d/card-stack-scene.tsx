import { Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import type { Group } from 'three';

import type { Card } from '../../../../domain/entities/card';
import { CardEnvironment } from '../card-3d/card-environment';
import { CardModel } from '../card-3d/card-model';
import { useFrame, useThree } from '../card-3d/r3f';
import {
  CardLights,
  MAX_FRAME_TIME,
  PresentLastFrame,
  RenderOneFrameAtATime,
  RESUME_FRAME_TIME,
} from '../card-3d/scene-support';
import type { CardStackMotion } from './card-stack-motion';

export interface CardStackSceneProps {
  cards: Card[];
  /** Indices of the cards mounted so far (the entrance deals them in one by one). */
  mounted: number[];
  motion: CardStackMotion;
  softwareRendered: boolean;
  /** Studio reflections (see card-environment.tsx); off on GPUs that can't prefilter them. */
  environment: boolean;
  background: string;
  /** The featured card's model is ready: the stack can show. */
  onReady: () => void;
}

/** Steps the stack's springs each frame and poses the card groups; renders only while moving. */
function StackRig({
  motion,
  groups,
}: {
  motion: CardStackMotion;
  groups: React.RefObject<Map<number, Group>>;
}) {
  const resting = useRef(true);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => motion.attachRenderer(() => invalidate()), [motion, invalidate]);

  useFrame((_, delta) => {
    // Follow real time, so slow renderers keep the same pace, except on the first frame after a
    // pause: its delta spans the whole pause.
    const dt = resting.current ? RESUME_FRAME_TIME : Math.min(delta, MAX_FRAME_TIME);
    const moving = motion.step(dt, performance.now());
    const units = motion.metrics?.unitsPerModel ?? 0;
    groups.current.forEach((group, index) => {
      const pose = motion.poses[index];
      group.position.set(0, pose.y.value, pose.z.value);
      group.scale.setScalar(units * pose.scale.value);
    });
    resting.current = !moving;
    motion.reportMoving(moving);
    if (moving) invalidate();
  });

  return null;
}

export function CardStackScene({
  cards,
  mounted,
  motion,
  softwareRendered,
  environment,
  background,
  onReady,
}: CardStackSceneProps) {
  const lit = environment && !softwareRendered;
  const groups = useRef(new Map<number, Group>());
  const register = useCallback((index: number) => (node: Group | null) => {
    if (node) groups.current.set(index, node);
    else groups.current.delete(index);
  }, []);
  const units = motion.metrics?.unitsPerModel ?? 0;
  const invalidate = useThree((state) => state.invalidate);
  // A card's model is in the scene: draw it. With Reduce Motion the cards mount at rest, so the
  // springs never ask for a frame; without it, the frame is one the entrance would draw anyway.
  const modelReady = useMemo(
    () =>
      cards.map((_, index) => () => {
        invalidate();
        if (index === motion.featured) onReady();
      }),
    [cards, invalidate, motion, onReady]
  );

  return (
    <>
      {softwareRendered && <RenderOneFrameAtATime />}
      {Platform.OS === 'ios' && <PresentLastFrame />}
      <color attach="background" args={[background]} />
      <CardLights lit={lit} />
      <Suspense fallback={null}>{lit && <CardEnvironment />}</Suspense>
      <StackRig motion={motion} groups={groups} />
      {mounted.map((index) => {
        const card = cards[index];
        const pose = motion.poses[index];
        return (
          // Each card in its own boundary, so one still loading never hides the others.
          <Suspense key={card.id} fallback={null}>
            <group
              ref={register(index)}
              position={[0, pose.y.value, pose.z.value]}
              scale={units * pose.scale.value}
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
