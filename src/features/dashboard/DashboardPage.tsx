import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { positionApi } from '@/api';
import { PortfolioChart } from '@/components';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { StatCard } from '@/components/StatCard';
import { StatCardGrid } from '@/components/StatCardGrid';
import { usePortfolioSummary, usePortfolioHistory } from '@/hooks/queries';
import { formatCurrency, formatPercent, getProfitColor } from '@/utils/formatters';

const WalletIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className="h-5 w-5"
  >
    <path d="M2.273 5.625A4.002 4.002 0 016.75 2h10.5a4.002 4.002 0 014.477 3.625C21.158 6.696 21.75 8.135 21.75 9.75v6a2.25 2.25 0 01-2.25 2.25H4.5A2.25 2.25 0 012.25 15.75v-6c0-1.615.592-3.054 2.023-4.125zM6.75 4.5a1.5 1.5 0 00-1.5 1.5v6c0 .828.672 1.5 1.5 1.5h10.5a1.5 1.5 0 001.5-1.5v-6a1.5 1.5 0 00-1.5-1.5H6.75z" />
    <path d="M3 18.75v-1.5a.75.75 0 01.75-.75h16.5a.75.75 0 01.75.75v1.5a.75.75 0 01-.75.75H3.75a.75.75 0 01-.75-.75z" />
  </svg>
);

const TrendUpIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className="h-5 w-5"
  >
    <path
      fillRule="evenodd"
      d="M15.22 6.268a.75.75 0 01.968-.431l5.942 2.28a.75.75 0 01.431.97l-2.28 5.941a.75.75 0 11-1.4-.537l1.63-4.251-1.086.483a11.2 11.2 0 00-5.45 5.174.75.75 0 01-1.199.19L9 12.31l-6.22 6.22a.75.75 0 11-1.06-1.06l6.75-6.75a.75.75 0 011.06 0l3.606 3.605a12.694 12.694 0 015.68-4.973l1.086-.484-4.251-1.631a.75.75 0 01-.432-.97z"
      clipRule="evenodd"
    />
  </svg>
);

const CoinIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className="h-5 w-5"
  >
    <path
      fillRule="evenodd"
      d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zM9 7.5A.75.75 0 009 9h1.5c.98 0 1.813.626 2.122 1.5H9A.75.75 0 009 12h3.622a2.251 2.251 0 01-2.122 1.5H9a.75.75 0 00-.53 1.28l3 3a.75.75 0 101.06-1.06L10.8 14.75A3.751 3.751 0 0014.175 12H15a.75.75 0 000-1.5h-.825A3.734 3.734 0 0013.5 9H15a.75.75 0 000-1.5H9z"
      clipRule="evenodd"
    />
  </svg>
);

const ChartIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className="h-5 w-5"
  >
    <path
      fillRule="evenodd"
      d="M2.25 2.25a.75.75 0 000 1.5H3v10.5a3 3 0 003 3h1.21l-1.172 3.513a.75.75 0 001.424.474l.329-.987h8.418l.33.987a.75.75 0 001.422-.474l-1.17-3.513H18a3 3 0 003-3V3.75h.75a.75.75 0 000-1.5H2.25zm6.54 15h6.42l.5 1.5H8.29l.5-1.5zm8.085-8.995a.75.75 0 10-.75-1.299 12.81 12.81 0 00-3.558 3.05L11.03 8.47a.75.75 0 00-1.06 0l-3 3a.75.75 0 101.06 1.06l2.47-2.47 1.617 1.618a.75.75 0 001.146-.102 11.312 11.312 0 013.612-3.321z"
      clipRule="evenodd"
    />
  </svg>
);

export function DashboardPage() {
  const { data: summary, isLoading } = usePortfolioSummary();
  const { data: history = [] } = usePortfolioHistory(30);

  const saveSnapshotMutation = useMutation({
    mutationFn: () => positionApi.savePortfolioSnapshot(),
  });

  const hasSavedSnapshot = useRef(false);

  useEffect(() => {
    if (!hasSavedSnapshot.current) {
      hasSavedSnapshot.current = true;
      saveSnapshotMutation.mutate();
    }
  }, [saveSnapshotMutation]);

  if (isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">总览</h1>
        <p className="mt-1 text-sm text-default-500">投资组合概览</p>
      </div>

      <StatCardGrid columns={4}>
        <StatCard
          label="总资产"
          value={formatCurrency(summary?.total_assets || 0)}
          icon={<WalletIcon />}
          variant="primary"
        />
        <StatCard
          label="总收益"
          value={formatCurrency(summary?.total_profit_loss || 0)}
          valueColor={getProfitColor(summary?.total_profit_loss || 0)}
          icon={<TrendUpIcon />}
          variant={
            summary?.total_profit_loss != null && summary.total_profit_loss >= 0
              ? 'danger'
              : 'success'
          }
        />
        <StatCard label="持有基金" value={`${summary?.fund_count || 0} 只`} icon={<CoinIcon />} />
        <StatCard
          label="收益率"
          value={formatPercent(summary?.total_profit_rate || 0)}
          valueColor={getProfitColor(summary?.total_profit_rate || 0)}
          icon={<ChartIcon />}
          variant={
            summary?.total_profit_rate != null && summary.total_profit_rate >= 0
              ? 'danger'
              : 'success'
          }
        />
      </StatCardGrid>

      {history.length > 0 && <PortfolioChart data={history} />}
    </div>
  );
}
