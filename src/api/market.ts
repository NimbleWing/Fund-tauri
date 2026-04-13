import { invoke } from '@tauri-apps/api/core';

export interface MarketIndex {
  code: string;
  name: string;
  current: number;
  change: number;
  changePercent: number;
}

export const marketApi = {
  getMarketIndices: (): Promise<MarketIndex[]> => invoke('get_market_indices'),
};
