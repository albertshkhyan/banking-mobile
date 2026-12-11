import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import type { Query } from '@tanstack/react-query';

import { type Card, redactCardSecrets } from '../../domain/entities/card';
import { queryClient } from '../../shared/lib/query-client';
import { CARDS_QUERY_KEY } from '../../shared/lib/query-keys';

/**
 * Keeps the cards query on the device between launches, so the Cards tab and All cards show the
 * cards at once and refresh them in the background.
 *
 * What is written: card id, finish, last 4 digits, holder name and expiry. The full number and
 * security code are blanked before anything reaches storage (AsyncStorage is a plain file, see
 * token-storage.ts for the rule), and a restored copy is marked stale so the first screen that
 * uses it fetches the real cards once. The cache is dropped on every sign-in and sign-out.
 */
export const CACHE_KEY = 'banking-query-cache';
export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Bump when the shape of persisted data changes; older caches are discarded. */
export const CACHE_BUSTER = 'cards-v1';

function isCardsQuery(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === CARDS_QUERY_KEY[0];
}

/** Only the cards query is persisted, and only once it has data. */
function shouldDehydrateQuery(query: Query): boolean {
  return isCardsQuery(query.queryKey) && query.state.status === 'success';
}

function serialize(client: PersistedClient): string {
  const queries = client.clientState.queries.map((query) => {
    if (!isCardsQuery(query.queryKey) || !Array.isArray(query.state.data)) return query;
    const data = (query.state.data as Card[]).map(redactCardSecrets);
    return { ...query, state: { ...query.state, data } };
  });
  return JSON.stringify({ ...client, clientState: { ...client.clientState, queries } });
}

/** Restored data counts as stale, so it is shown at once and refetched once on first use. */
function deserialize(text: string): PersistedClient {
  const client = JSON.parse(text) as PersistedClient;
  for (const query of client.clientState.queries) query.state.dataUpdatedAt = 0;
  return client;
}

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: CACHE_KEY,
  serialize,
  deserialize,
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: CACHE_MAX_AGE_MS,
  buster: CACHE_BUSTER,
  dehydrateOptions: { shouldDehydrateQuery },
};

/** Forgets every query, in memory and on the device. Called on sign-in and sign-out. */
export async function resetQueryCache(): Promise<void> {
  queryClient.clear();
  await persister.removeClient();
}
