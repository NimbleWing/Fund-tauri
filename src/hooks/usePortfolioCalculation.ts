import { useMemo } from 'react';

import type { PositionWithFund, FundRealtime } from '@/api';
import { parseEstimateNav } from '@/utils/formatters';

interface PortfolioCalculation {
  totalAssets: number;
  totalCost: number;
  totalProfit: number;
  totalRate: number;
  estimateAssets: number;
  todayEstimateProfit: number;
  hasValidData: boolean;
}

function getTodayDate(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * 投资组合计算 Hook
 * 统一计算持仓市值、成本、盈亏等指标
 */
export function usePortfolioCalculation(
  positions: PositionWithFund[],
  realtimeData: Record<string, FundRealtime> = {}
): PortfolioCalculation {
  return useMemo(() => {
    if (positions.length === 0) {
      return {
        totalAssets: 0,
        totalCost: 0,
        totalProfit: 0,
        totalRate: 0,
        estimateAssets: 0,
        todayEstimateProfit: 0,
        hasValidData: false,
      };
    }

    const today = getTodayDate();
    let totalCost = 0;
    let totalAssets = 0;
    let estimateAssets = 0;
    let todayEstimateProfit = 0;
    let hasValidEstimate = false;

    for (const p of positions) {
      const shares = Math.max(0, p.position.total_shares);
      const costAmount = Math.max(0, p.position.cost_amount);
      const confirmNav = p.fund.nav ?? 0;
      const estimateNav = parseEstimateNav(realtimeData[p.fund.code]?.gsz);
      const nav = estimateNav ?? confirmNav ?? 0;
      const isNavToday = p.fund.nav_date === today;

      totalCost += costAmount;
      totalAssets += confirmNav * shares;

      if (estimateNav !== null || confirmNav !== null) {
        hasValidEstimate = true;
      }
      estimateAssets += nav * shares;

      if (!isNavToday && estimateNav !== null && confirmNav !== null) {
        todayEstimateProfit += (estimateNav - confirmNav) * shares;
      }
    }

    totalCost = Math.max(0, totalCost);
    const totalProfit = totalAssets - totalCost;
    const totalRate = totalCost > 0.01 ? Math.round((totalProfit / totalCost) * 10000) / 100 : 0;
    const round = (value: number) => Math.round(value * 100) / 100;

    return {
      totalAssets: round(totalAssets),
      totalCost: round(totalCost),
      totalProfit: round(totalProfit),
      totalRate,
      estimateAssets: round(estimateAssets),
      todayEstimateProfit: round(todayEstimateProfit),
      hasValidData: hasValidEstimate || totalAssets > 0,
    };
  }, [positions, realtimeData]);
}
