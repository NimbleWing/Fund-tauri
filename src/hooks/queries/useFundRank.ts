import { useQuery } from '@tanstack/react-query';

import { fundApi } from '@/api';

export const FUND_RANK_QUERY_KEY = ['fundRank'];

export function useFundRank(
  fundType: string = 'all',
  sortColumn: string = 'day',
  sortOrder: string = 'desc',
  page: number = 1,
  pageSize: number = 50
) {
  return useQuery({
    queryKey: [...FUND_RANK_QUERY_KEY, fundType, sortColumn, sortOrder, page, pageSize],
    queryFn: () => fundApi.getFundRank(fundType, sortColumn, sortOrder, page, pageSize),
  });
}
