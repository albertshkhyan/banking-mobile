import { useCallback } from 'react';
import { getRepos } from '../../core/di/factory';
import { resetQueryCache } from '../../core/providers/query-persistence';

export function useLogout() {
  const { authRepo } = getRepos();
  return useCallback(async () => {
    await authRepo.logout();
    await resetQueryCache();
  }, [authRepo]);
}
