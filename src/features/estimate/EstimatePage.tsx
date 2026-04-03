import { AssetAllocationChart } from '@/components/analysis/AssetAllocationChart';
import { FundCompareChart } from '@/components/analysis/FundCompareChart';
import { RiskMetrics } from '@/components/analysis/RiskMetrics';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { PortfolioChart } from '@/components/PortfolioChart';
import { StatCard } from '@/components/StatCard';
import { StatCardGrid } from '@/components/StatCardGrid';
import { usePortfolioHistory, usePositions } from '@/hooks/queries';
import { usePortfolioCalculation } from '@/hooks/usePortfolioCalculation';
import { formatCurrency, getProfitColor } from '@/utils/formatters';

const WalletIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
  >
    <path d="M1 4.25a3.733 3.733 0 012.25-.75h13.5c.844 0 1.623.279 2.25.75A2.25 2.25 0 0016.75 2H3.25A2.25 2.25 0 001 4.25zM1 7.25a3.733 3.733 0 012.25-.75h13.5c.844 0 1.623.279 2.25.75A2.25 2.25 0 0016.75 5H3.25A2.25 2.25 0 001 7.25zM7 8a1 1 0 011 1 2 2 0 104 0 1 1 0 012 0 4 4 0 01-4 4 1 1 0 01-2 0 2 2 0 10-4 0 1 1 0 01-2 0 4 4 0 014-4 1 1 0 011-1z" />
  </svg>
);

const CalculatorIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
  >
    <path
      fillRule="evenodd"
      d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V4a2 2 0 00-2-2H6zm1 2a1 1 0 000 2h6a1 1 0 100-2H7zm6 7a1 1 0 011 1v.01a1 1 0 11-2 0V12a1 1 0 011-1zm-3 0a1 1 0 011 1v.01a1 1 0 11-2 0V12a1 1 0 011-1zm-2 1a1 1 0 10-2 0v.01a1 1 0 102 0V12zm8 3a1 1 0 10-2 0v.01a1 1 0 102 0V15zm-3 0a1 1 0 10-2 0v.01a1 1 0 102 0V15zm-2 1a1 1 0 10-2 0v.01a1 1 0 102 0V15z"
      clipRule="evenodd"
    />
  </svg>
);

const FireIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
  >
    <path
      fillRule="evenodd"
      d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z"
      clipRule="evenodd"
    />
  </svg>
);

const TargetIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
  >
    <path
      fillRule="evenodd"
      d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"
      clipRule="evenodd"
    />
  </svg>
);

export function EstimatePage() {
  const { data: snapshots = [], isLoading: snapshotsLoading } = usePortfolioHistory(90);
  const { data: positions = [], isLoading: positionsLoading } = usePositions();

  const { totalAssets, totalCost, totalProfit, totalRate } = usePortfolioCalculation(positions);

  if (snapshotsLoading || positionsLoading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">收益分析</h1>
          <p className="mt-1 text-sm text-default-500">最近90天数据</p>
        </div>
      </div>

      <StatCardGrid columns={4}>
        <StatCard
          label="持仓市值"
          value={formatCurrency(totalAssets, 0)}
          icon={<WalletIcon />}
          variant="primary"
        />
        <StatCard label="持仓成本" value={formatCurrency(totalCost, 0)} icon={<CalculatorIcon />} />
        <StatCard
          label="累计收益"
          value={formatCurrency(totalProfit, 0)}
          valueColor={getProfitColor(totalProfit)}
          icon={<FireIcon />}
          variant={totalProfit >= 0 ? 'danger' : 'success'}
        />
        <StatCard
          label="收益率"
          value={`${totalRate >= 0 ? '+' : ''}${totalRate.toFixed(2)}%`}
          valueColor={getProfitColor(totalRate)}
          icon={<TargetIcon />}
          variant={totalRate >= 0 ? 'danger' : 'success'}
        />
      </StatCardGrid>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PortfolioChart data={snapshots} />
        <AssetAllocationChart positions={positions} />
      </div>

      <FundCompareChart positions={positions} />

      <RiskMetrics snapshots={snapshots} positions={positions} />
    </div>
  );
}
