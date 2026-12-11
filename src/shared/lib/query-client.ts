/**
 * TanStack Query client. Used by app layer to provide QueryClientProvider.
 * Kept in shared so presentation only imports from app for the provider. Queries persisted
 * between launches (core/providers/query-persistence.ts) set their own gcTime of at least the
 * cache's max age; the default here is for everything else.
 */
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 60 * 1000,
    },
  },
});
