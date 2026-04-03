import { useQuery } from '@tanstack/react-query';

import { positionApi, type PortfolioSnapshot, type PortfolioSummary } from '@/api';

export const PORTFOLIO_HISTORY_QUERY_KEY = ['portfolio', 'history'];
export const PORTFOLIO_SUMMARY_QUERY_KEY = ['portfolio', 'summary'];

export function usePortfolioHistory(days?: number) {
  return useQuery<PortfolioSnapshot[]>({
    queryKey: [...PORTFOLIO_HISTORY_QUERY_KEY, days],
    queryFn: () => positionApi.getPortfolioHistory(days),
  });
}

export function usePortfolioSummary() {
  return useQuery<PortfolioSummary>({
    queryKey: PORTFOLIO_SUMMARY_QUERY_KEY,
    queryFn: () => positionApi.getPortfolioSummary(),
  });
}
