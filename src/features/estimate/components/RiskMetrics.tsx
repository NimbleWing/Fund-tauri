import { useMemo } from 'react';

import type { PortfolioSnapshot, PositionWithFund } from '@/api';

interface RiskMetricsProps {
  snapshots: PortfolioSnapshot[];
  positions: PositionWithFund[];
  riskFreeRate?: number; // 年化无风险利率 %，默认 2%
}

interface MetricCard {
  label: string;
  value: string;
  description: string;
  trend?: 'profit' | 'loss' | 'good' | 'bad' | 'high-risk' | 'low-risk' | 'neutral';
}

export function RiskMetrics({ snapshots, positions, riskFreeRate = 2 }: RiskMetricsProps) {
  const metrics = useMemo(() => {
    if (snapshots.length === 0) {
      return {
        totalReturn: null,
        annualizedReturn: null,
        maxDrawdown: null,
        sharpeRatio: null,
        volatility: null,
        winRate: null,
      };
    }

    // 按日期排序（从旧到新）
    const sortedSnapshots = [...snapshots].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    // 计算累计收益率（使用首尾总资产计算，更准确）
    const firstAssets = sortedSnapshots[0].total_assets;
    const lastAssets = sortedSnapshots[sortedSnapshots.length - 1].total_assets;
    const totalReturn = firstAssets > 0 ? ((lastAssets - firstAssets) / firstAssets) * 100 : 0;

    // 计算年化收益率
    const firstDate = new Date(sortedSnapshots[0].date);
    const lastDate = new Date(sortedSnapshots[sortedSnapshots.length - 1].date);
    const daysDiff = Math.max(
      1,
      (lastDate.getTime() - firstDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const years = daysDiff / 365;
    // 年化收益率 = (1 + 累计收益率)^(1/年数) - 1
    const totalReturnDecimal = totalReturn / 100;
    const annualizedReturn =
      years > 0 && totalReturnDecimal > -1
        ? (Math.pow(1 + totalReturnDecimal, 1 / years) - 1) * 100
        : totalReturn;

    // 计算日收益率序列（对数收益率更稳定）
    const dailyReturns: number[] = [];
    for (let i = 1; i < sortedSnapshots.length; i++) {
      const prevAssets = sortedSnapshots[i - 1].total_assets;
      const currAssets = sortedSnapshots[i].total_assets;
      if (prevAssets > 0 && currAssets > 0) {
        // 使用简单收益率
        dailyReturns.push(((currAssets - prevAssets) / prevAssets) * 100);
      }
    }

    // 计算波动率（年化）
    let annualizedVolatility = 0;
    if (dailyReturns.length >= 2) {
      const avgReturn = dailyReturns.reduce((sum, r) => sum + r, 0) / dailyReturns.length;
      // 使用样本方差（n-1），更准确
      const variance =
        dailyReturns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) /
        (dailyReturns.length - 1);
      const dailyVolatility = Math.sqrt(variance);
      annualizedVolatility = dailyVolatility * Math.sqrt(252); // 假设252个交易日
    }

    // 计算最大回撤
    let maxDrawdown = 0;
    let peak = sortedSnapshots[0].total_assets;
    for (const snapshot of sortedSnapshots) {
      if (snapshot.total_assets > peak) {
        peak = snapshot.total_assets;
      }
      if (peak > 0) {
        const drawdown = ((peak - snapshot.total_assets) / peak) * 100;
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown;
        }
      }
    }

    // 计算夏普比率
    const sharpeRatio =
      annualizedVolatility > 0 ? (annualizedReturn - riskFreeRate) / annualizedVolatility : 0;

    // 计算胜率（盈利天数占比）
    const winningDays = dailyReturns.filter((r) => r > 0).length;
    const winRate = dailyReturns.length > 0 ? (winningDays / dailyReturns.length) * 100 : 0;

    return {
      totalReturn,
      annualizedReturn,
      maxDrawdown,
      sharpeRatio,
      volatility: annualizedVolatility,
      winRate,
    };
  }, [snapshots, riskFreeRate]);

  const formatPercent = (value: number) => {
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  };

  const getColorClass = (value: number, isRisk: boolean = false) => {
    if (isRisk) {
      return value > 20 ? 'text-danger' : value > 10 ? 'text-warning' : 'text-success';
    }
    return value >= 0 ? 'text-danger' : 'text-success';
  };

  const formatValue = (value: number | null, suffix: string = '%'): string => {
    if (value === null) return '--';
    return `${value.toFixed(2)}${suffix}`;
  };

  const cards: MetricCard[] = [
    {
      label: '累计收益',
      value: metrics.totalReturn !== null ? formatPercent(metrics.totalReturn) : '--',
      description: '总收益率',
      trend:
        metrics.totalReturn !== null ? (metrics.totalReturn >= 0 ? 'profit' : 'loss') : 'neutral',
    },
    {
      label: '年化收益',
      value: metrics.annualizedReturn !== null ? formatPercent(metrics.annualizedReturn) : '--',
      description: '年化复合收益率',
      trend:
        metrics.annualizedReturn !== null
          ? metrics.annualizedReturn >= 0
            ? 'profit'
            : 'loss'
          : 'neutral',
    },
    {
      label: '最大回撤',
      value: formatValue(metrics.maxDrawdown),
      description: '历史最大亏损幅度',
      trend:
        metrics.maxDrawdown !== null
          ? metrics.maxDrawdown > 15
            ? 'high-risk'
            : 'low-risk'
          : 'neutral',
    },
    {
      label: '夏普比率',
      value: metrics.sharpeRatio !== null ? metrics.sharpeRatio.toFixed(2) : '--',
      description: '风险调整后收益',
      trend:
        metrics.sharpeRatio !== null
          ? metrics.sharpeRatio > 1
            ? 'good'
            : metrics.sharpeRatio < 0
              ? 'bad'
              : 'neutral'
          : 'neutral',
    },
    {
      label: '波动率',
      value: formatValue(metrics.volatility),
      description: '年化波动率',
      trend:
        metrics.volatility !== null
          ? metrics.volatility > 20
            ? 'high-risk'
            : 'low-risk'
          : 'neutral',
    },
    {
      label: '胜率',
      value: metrics.winRate !== null ? `${metrics.winRate.toFixed(1)}%` : '--',
      description: '盈利天数占比',
      trend: metrics.winRate !== null ? (metrics.winRate > 50 ? 'good' : 'bad') : 'neutral',
    },
  ];

  // 计算各基金的盈亏贡献
  const fundContributions = positions
    .filter((p) => p.position.total_shares > 0)
    .map((p) => ({
      name: p.fund.name,
      code: p.fund.code,
      profitLoss: p.position.profit_loss || 0,
      profitRate: p.position.profit_rate || 0,
    }))
    .sort((a, b) => b.profitLoss - a.profitLoss);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-default bg-content1 p-6">
        <h3 className="mb-4 text-lg font-semibold">风险指标</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {cards.map((card) => (
            <div key={card.label} className="rounded-lg bg-content2 p-4">
              <p className="text-sm text-default-500">{card.label}</p>
              <p
                className={`mt-1 text-xl font-bold ${
                  card.trend === 'profit' || card.trend === 'high-risk'
                    ? 'text-danger'
                    : card.trend === 'loss' || card.trend === 'low-risk' || card.trend === 'bad'
                      ? 'text-success'
                      : card.trend === 'good'
                        ? 'text-primary'
                        : 'text-default'
                }`}
              >
                {card.value}
              </p>
              <p className="mt-1 text-xs text-default-400">{card.description}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-default bg-content1 p-6">
        <h3 className="mb-4 text-lg font-semibold">基金盈亏贡献</h3>
        <div className="space-y-3">
          {fundContributions.length === 0 ? (
            <p className="text-default-500">暂无持仓数据</p>
          ) : (
            fundContributions.map((fund) => (
              <div key={fund.code} className="flex items-center justify-between">
                <div>
                  <p className="font-medium">{fund.name}</p>
                  <p className="text-sm text-default-500">{fund.code}</p>
                </div>
                <div className="text-right">
                  <p className={getColorClass(fund.profitLoss)}>
                    {fund.profitLoss.toLocaleString('zh-CN', {
                      style: 'currency',
                      currency: 'CNY',
                    })}
                  </p>
                  <p className={`text-sm ${getColorClass(fund.profitRate)}`}>
                    {formatPercent(fund.profitRate)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
