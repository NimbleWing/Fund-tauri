import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { showSuccess, showError } from '@/utils/toast';

interface UseMutationWithToastOptions<TData, TVariables> {
  mutationFn: (variables: TVariables) => Promise<TData>;
  queryKey?: QueryKey;
  successMessage?: string;
  errorMessage?: string;
  onSuccess?: (data: TData) => void;
  onError?: (error: Error) => void;
}

/**
 * 带 Toast 提示的 Mutation Hook
 */
export function useMutationWithToast<TData = unknown, TVariables = unknown>({
  mutationFn,
  queryKey,
  successMessage = '操作成功',
  errorMessage = '操作失败',
  onSuccess,
  onError,
}: UseMutationWithToastOptions<TData, TVariables>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      if (queryKey) {
        queryClient.invalidateQueries({ queryKey });
      }
      showSuccess(successMessage);
      onSuccess?.(data);
    },
    onError: (error: Error) => {
      showError(errorMessage);
      console.error('Mutation error:', error);
      onError?.(error);
    },
  });
}
