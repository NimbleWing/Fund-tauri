import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { watchlistApi, type WatchlistItem } from '@/api';
import { showError, showSuccess } from '@/utils/toast';

export const WATCHLIST_QUERY_KEY = ['watchlist'];

export function useWatchlist() {
  return useQuery<WatchlistItem[]>({
    queryKey: WATCHLIST_QUERY_KEY,
    queryFn: () => watchlistApi.getWatchlist(),
  });
}

export function useAddToWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (fundId: number) => watchlistApi.addToWatchlist(fundId),
    onSuccess: () => {
      showSuccess('已添加到关注列表');
      queryClient.invalidateQueries({ queryKey: WATCHLIST_QUERY_KEY });
    },
    onError: () => {
      showError('添加关注失败');
    },
  });
}

export function useRemoveFromWatchlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (fundId: number) => watchlistApi.removeFromWatchlist(fundId),
    onSuccess: () => {
      showSuccess('已取消关注');
      queryClient.invalidateQueries({ queryKey: WATCHLIST_QUERY_KEY });
    },
    onError: () => {
      showError('取消关注失败');
    },
  });
}
