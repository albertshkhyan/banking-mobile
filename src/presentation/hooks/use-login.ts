import { useMutation } from '@tanstack/react-query';
import { getRepos } from '../../core/di/factory';
import { resetQueryCache } from '../../core/providers/query-persistence';

export function useLogin() {
  const { authRepo } = getRepos();

  return useMutation({
    mutationFn: async (params: { email: string; password: string }) => {
      const result = await authRepo.login(params);
      if (result.ok) return result.value;
      throw new Error(result.error.message);
    },
    // Another person may sign in on this device: nothing cached belongs to them.
    onSuccess: () => resetQueryCache(),
  });
}
