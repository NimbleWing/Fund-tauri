import { invoke } from '@tauri-apps/api/core';

import type { Fund } from '@/types/fund';

export interface WatchlistItem {
  fund: Fund;
  day_growth: number | null;
  added_at: string;
}

export const watchlistApi = {
  getWatchlist: (): Promise<WatchlistItem[]> => invoke('get_watchlist'),

  addToWatchlist: (fundId: number): Promise<boolean> => invoke('add_to_watchlist', { fundId }),

  removeFromWatchlist: (fundId: number): Promise<boolean> =>
    invoke('remove_from_watchlist', { fundId }),

  isInWatchlist: (fundId: number): Promise<boolean> => invoke('is_in_watchlist', { fundId }),
};
