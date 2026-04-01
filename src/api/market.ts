import { invoke } from '@tauri-apps/api/core';

import type { MarketIndex } from '@/types/market';

export const marketApi = {
  getMarketIndices: (): Promise<MarketIndex[]> => invoke('get_market_indices'),
};
