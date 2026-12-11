import { useEffect } from 'react';
import { InteractionManager } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { cardTextSpecs, preloadCardAssets } from '../components/cards/card-3d/card-model';
import { warmFont, warmTextGeometry } from '../components/cards/card-3d/text-geometry';
import { logger } from '../../shared/lib/logger';
import { cardsQueryOptions } from './use-cards-query';

/**
 * Gets the cards ready before the Cards tab or All cards open: the 3D model, textures and
 * studio map start loading at once, the cards query runs (after any persisted copy has been
 * restored: an observer waits for that, a prefetch would race it), and once the cards are known
 * their text geometry is built one text at a time, between interactions, into the shared cache.
 */
export function useWarmCards(): void {
  useEffect(preloadCardAssets, []);
  const { data: cards } = useQuery(cardsQueryOptions());

  useEffect(() => {
    if (!cards?.length) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handle = InteractionManager.runAfterInteractions(() => {
      warmFont();
      // One text per tick: a card's four texts take about a second of JS time on an emulator
      // in development, and a tick each keeps the thread free for whatever the user does.
      const jobs = cards.flatMap((card) =>
        cardTextSpecs(card, false, 'both').map((spec, index, specs) => ({
          spec,
          card,
          last: index === specs.length - 1,
        })),
      );
      let index = 0;
      let cardMs = 0;
      const next = () => {
        if (cancelled || index >= jobs.length) return;
        const { spec, card, last } = jobs[index];
        const started = performance.now();
        warmTextGeometry(spec.text, spec.options);
        cardMs += performance.now() - started;
        if (last) {
          logger.debug(`card text warmed in ${Math.round(cardMs)} ms`, { id: card.id });
          cardMs = 0;
        }
        index += 1;
        timer = setTimeout(next, 0);
      };
      next();
    });
    return () => {
      cancelled = true;
      handle.cancel();
      clearTimeout(timer);
    };
  }, [cards]);
}
