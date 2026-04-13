import { useQuery } from '@tanstack/react-query';

import { positionApi, type PositionWithFund } from '@/api';

export const POSITIONS_QUERY_KEY = ['positions'];

export function usePositions() {
  return useQuery<PositionWithFund[]>({
    queryKey: POSITIONS_QUERY_KEY,
    queryFn: () => positionApi.getPositions(),
    staleTime: 0, // 数据立即视为过期
    refetchInterval: 30 * 1000, // 每30秒自动刷新
  });
}
