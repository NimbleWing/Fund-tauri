import { useQuery } from '@tanstack/react-query';

import { marketApi } from '@/api';
import type { MarketIndex } from '@/types/market';

export const MARKET_INDICES_QUERY_KEY = ['market-indices'];

export function useMarketIndices() {
  return useQuery<MarketIndex[]>({
    queryKey: MARKET_INDICES_QUERY_KEY,
    queryFn: () => marketApi.getMarketIndices(),
    staleTime: 30 * 1000, // 30秒内数据视为新鲜
    refetchInterval: 60 * 1000, // 每分钟自动刷新
  });
}
