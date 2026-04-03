import { Button, Table } from '@heroui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { fundApi, positionApi } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ProfitCalendar } from '@/components/ProfitCalendar';
import { ProfitDetail } from '@/components/ProfitDetail';
import { StatCard } from '@/components/StatCard';
import { StatCardGrid } from '@/components/StatCardGrid';
import { usePortfolioHistory, usePositions } from '@/hooks/queries';
import { usePortfolioCalculation } from '@/hooks/usePortfolioCalculation';
import { useRealtimeData } from '@/hooks/useRealtimeData';
import {
  formatCurrency,
  getProfitColor,
  parseEstimateChange,
  parseEstimateNav,
} from '@/utils/formatters';
import { showError, showSuccess } from '@/utils/toast';

const PieChartIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
  >
    <path d="M15.5 2A1.5 1.5 0 0014 3.5v13a1.5 1.5 0 001.5 1.5h1a1.5 1.5 0 001.5-1.5v-13A1.5 1.5 0 0016.5 2h-1zM9.5 6A1.5 1.5 0 008 7.5v9A1.5 1.5 0 009.5 18h1a1.5 1.5 0 001.5-1.5v-9A1.5 1.5 0 0010.5 6h-1zM3.5 10A1.5 1.5 0 002 11.5v5A1.5 1.5 0 003.5 18h1A1.5 1.5 0 006 16.5v-5A1.5 1.5 0 004.5 10h-1z" />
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

export function PositionPage() {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { realtimeData, fetchRealtimeData } = useRealtimeData();

  const { data: positions = [], isLoading: loading } = usePositions();
  const { data: snapshots = [] } = usePortfolioHistory(365);

  const refreshAllMutation = useMutation({
    mutationFn: async () => {
      const codes = [...new Set(positions.map((p) => p.fund.code))];
      await Promise.all(codes.map((code) => fundApi.updateFundNav(code)));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['positions'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio'] });
      showSuccess('所有基金净值已刷新');
    },
    onError: () => {
      showError('刷新失败，请稍后重试');
    },
  });

  const refreshOneMutation = useMutation({
    mutationFn: (code: string) => fundApi.updateFundNav(code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['positions'] });
      showSuccess('净值已刷新');
    },
    onError: () => {
      showError('刷新失败，请稍后重试');
    },
  });

  const recalculateMutation = useMutation({
    mutationFn: () => positionApi.recalculateTodayProfit(),
    onSuccess: (updatedCount) => {
      queryClient.invalidateQueries({ queryKey: ['positions'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio'] });

      if (updatedCount === 0) {
        showSuccess('无需更新，数据已是最新');
      } else {
        showSuccess(`已重新计算 ${updatedCount} 天的收益数据`);
      }
    },
    onError: () => {
      showError('计算失败，请稍后重试');
    },
  });

  const positionCodes = useMemo(() => [...new Set(positions.map((p) => p.fund.code))], [positions]);

  useEffect(() => {
    if (positionCodes.length > 0) {
      fetchRealtimeData(positionCodes);
    }
  }, [positionCodes, fetchRealtimeData]);

  useEffect(() => {
    if (snapshots.length > 0) {
      const latestNavDate = snapshots[0]?.date || null;
      if (latestNavDate) {
        setSelectedDate(latestNavDate);
      }
    }
  }, [snapshots]);

  const handleRefreshNav = (code: string) => {
    refreshOneMutation.mutate(code);
  };

  const handleRefreshAll = () => {
    refreshAllMutation.mutate();
  };

  const { totalAssets, totalCost, totalProfit, totalRate, estimateAssets, todayEstimateProfit } =
    usePortfolioCalculation(positions, realtimeData);

  if (loading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">持仓管理</h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onPress={() => recalculateMutation.mutate()}
            isDisabled={recalculateMutation.isPending}
          >
            {recalculateMutation.isPending ? '计算中...' : '重新计算收益'}
          </Button>
          <Button
            variant="primary"
            onPress={handleRefreshAll}
            isDisabled={refreshAllMutation.isPending}
          >
            {refreshAllMutation.isPending ? '刷新中...' : '刷新估值'}
          </Button>
        </div>
      </div>

      <StatCardGrid columns={6}>
        <StatCard
          label="持仓市值"
          value={formatCurrency(totalAssets)}
          icon={<PieChartIcon />}
          variant="primary"
        />
        <StatCard label="持仓成本" value={formatCurrency(totalCost)} icon={<CalculatorIcon />} />
        <StatCard
          label="持仓盈亏"
          value={formatCurrency(totalProfit)}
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
        <StatCard label="估算市值" value={formatCurrency(estimateAssets)} icon={<PieChartIcon />} />
        <StatCard
          label="估算今日盈亏"
          value={formatCurrency(todayEstimateProfit)}
          valueColor={getProfitColor(todayEstimateProfit)}
          icon={<FireIcon />}
          variant={todayEstimateProfit >= 0 ? 'danger' : 'success'}
        />
      </StatCardGrid>

      <Table aria-label="持仓列表">
        <Table.ScrollContainer>
          <Table.Content aria-label="持仓数据">
            <Table.Header>
              <Table.Column isRowHeader>基金名称</Table.Column>
              <Table.Column className="hidden sm:table-cell">基金代码</Table.Column>
              <Table.Column>持有份额</Table.Column>
              <Table.Column className="hidden md:table-cell">成本价</Table.Column>
              <Table.Column>持仓成本</Table.Column>
              <Table.Column>当前市值</Table.Column>
              <Table.Column>盈亏</Table.Column>
              <Table.Column>收益率</Table.Column>
              <Table.Column className="hidden lg:table-cell">最新净值</Table.Column>
              <Table.Column className="hidden lg:table-cell">估算净值</Table.Column>
              <Table.Column className="hidden xl:table-cell">估算涨跌幅</Table.Column>
              <Table.Column className="hidden xl:table-cell">估算盈亏</Table.Column>
              <Table.Column>操作</Table.Column>
            </Table.Header>
            <Table.Body
              items={positions}
              renderEmptyState={() => <EmptyState message="暂无持仓数据" />}
            >
              {(item) => {
                const currentValue = item.position.current_value || 0;
                const profit = item.position.profit_loss || 0;
                const rate = item.position.profit_rate || 0;
                const costPrice =
                  item.position.total_shares > 0
                    ? item.position.cost_amount / item.position.total_shares
                    : 0;

                const estimateNav = parseEstimateNav(realtimeData[item.fund.code]?.gsz);
                const estimateChange = parseEstimateChange(realtimeData[item.fund.code]?.gszzl);

                // 获取今天的日期，判断确认净值是否已经是今天的
                const today = new Date().toISOString().split('T')[0];
                const isNavToday = item.fund.nav_date === today;

                // 计算今日估算盈亏
                // 如果确认净值已经是今天的，则不计算预估盈亏
                const todayProfitLoss =
                  !isNavToday && estimateNav !== null && item.fund.nav !== null
                    ? (estimateNav - item.fund.nav) * item.position.total_shares
                    : null;

                return (
                  <Table.Row id={item.position.id}>
                    <Table.Cell>
                      <Link
                        to={`/funds/${item.fund.code}`}
                        className="text-primary hover:underline"
                      >
                        {item.fund.name}
                      </Link>
                    </Table.Cell>
                    <Table.Cell className="hidden sm:table-cell">{item.fund.code}</Table.Cell>
                    <Table.Cell>{item.position.total_shares.toFixed(2)}</Table.Cell>
                    <Table.Cell className="hidden md:table-cell">{costPrice.toFixed(4)}</Table.Cell>
                    <Table.Cell>{formatCurrency(item.position.cost_amount)}</Table.Cell>
                    <Table.Cell>{formatCurrency(currentValue)}</Table.Cell>
                    <Table.Cell>
                      <span className={getProfitColor(profit)}>{formatCurrency(profit)}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className={getProfitColor(rate)}>
                        {rate >= 0 ? '+' : ''}
                        {rate.toFixed(2)}%
                      </span>
                    </Table.Cell>
                    <Table.Cell className="hidden lg:table-cell">
                      {item.fund.nav?.toFixed(4) || '-'}
                    </Table.Cell>
                    <Table.Cell className="hidden lg:table-cell">
                      {estimateNav?.toFixed(4) || '-'}
                    </Table.Cell>
                    <Table.Cell className="hidden xl:table-cell">
                      {estimateChange !== null ? (
                        <span className={getProfitColor(estimateChange)}>
                          {estimateChange >= 0 ? '+' : ''}
                          {estimateChange.toFixed(2)}%
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell className="hidden xl:table-cell">
                      {todayProfitLoss !== null ? (
                        <span className={getProfitColor(todayProfitLoss)}>
                          {formatCurrency(todayProfitLoss)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => handleRefreshNav(item.fund.code)}
                      >
                        刷新
                      </Button>
                    </Table.Cell>
                  </Table.Row>
                );
              }}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      {/* 收益日历 */}
      <ProfitCalendar
        snapshots={snapshots}
        selectedDate={selectedDate}
        onDateSelect={(date) => setSelectedDate(date === selectedDate ? null : date)}
      />

      {/* 选中日期的收益明细 */}
      {selectedDate && (
        <ProfitDetail
          date={selectedDate}
          snapshot={snapshots.find((s) => s.date === selectedDate)}
        />
      )}
    </div>
  );
}
