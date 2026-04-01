import { Button, Table } from '@heroui/react';
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

import { fundApi, watchlistApi, type Fund, type FundRealtime, type NavRecord } from '@/api';
import { ChangeTag } from '@/components/ChangeTag';
import { EmptyState } from '@/components/EmptyState';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { showError } from '@/utils/toast';

export function FundDetailPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const [fund, setFund] = useState<Fund | null>(null);
  const [realtime, setRealtime] = useState<FundRealtime | null>(null);
  const [navHistory, setNavHistory] = useState<NavRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isWatched, setIsWatched] = useState(false);

  useEffect(() => {
    if (!code) {
      navigate('/funds');
      return;
    }

    const fetchData = async () => {
      try {
        const [fundData, realtimeData, historyData] = await Promise.all([
          fundApi.getFundByCode(code),
          fundApi.getFundRealtime(code).catch(() => null),
          fundApi.getNavHistory(code, 1, 10).catch(() => []),
        ]);
        setFund(fundData);
        setRealtime(realtimeData);
        setNavHistory(historyData);

        if (fundData?.id) {
          const watched = await watchlistApi.isInWatchlist(fundData.id);
          setIsWatched(watched);
        }
      } catch (error) {
        console.error('Failed to fetch fund detail:', error);
        showError('加载基金详情失败');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [code, navigate]);

  const handleAddFund = async () => {
    if (!fund) return;
    try {
      if (!fund.id) {
        await fundApi.addFund({
          code: fund.code,
          name: fund.name,
          type: fund.type || undefined,
        });
      }
      navigate('/transactions');
    } catch (error) {
      console.error('Add fund failed:', error);
      showError('添加基金失败');
    }
  };

  const handleToggleWatchlist = async () => {
    if (!fund?.id) return;
    try {
      if (isWatched) {
        await watchlistApi.removeFromWatchlist(fund.id);
        setIsWatched(false);
      } else {
        await watchlistApi.addToWatchlist(fund.id);
        setIsWatched(true);
      }
    } catch (error) {
      console.error('Toggle watchlist failed:', error);
      showError('操作失败，请稍后重试');
    }
  };

  if (loading) {
    return <LoadingSpinner />;
  }

  if (!fund && !realtime) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">基金详情</h1>
        </div>
        <div className="rounded-lg border border-default bg-content1 p-6">
          <p className="text-default-500">基金不存在或无法获取数据</p>
          <Button variant="ghost" className="mt-4" onPress={() => navigate('/funds')}>
            返回基金列表
          </Button>
        </div>
      </div>
    );
  }

  const fundName = fund?.name || realtime?.name || code;
  const currentNav = realtime?.gsz || fund?.nav?.toString() || '--';
  const changePercent = realtime?.gszzl || '--';

  return (
    <div className="space-y-6">
      {/* 头部区域 */}
      <div className="rounded-lg border border-default bg-gradient-to-r from-content1 to-content2 p-6">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold">{fundName}</h1>
              {fund?.type && (
                <span className="rounded-full bg-primary/20 px-3 py-1 text-sm text-primary">
                  {fund.type}
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-default-500">
              <span className="font-mono">{code}</span>
              {fund?.company && (
                <>
                  <span className="text-default-300">|</span>
                  <span>{fund.company}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onPress={() => navigate(-1)}>
              返回
            </Button>
            {fund?.id && (
              <Button variant={isWatched ? 'danger' : 'outline'} onPress={handleToggleWatchlist}>
                {isWatched ? '取消关注' : '加入关注'}
              </Button>
            )}
            <Button variant="primary" onPress={handleAddFund}>
              添加交易
            </Button>
          </div>
        </div>
      </div>

      {/* 净值数据卡片 */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {/* 估算净值卡片 */}
        <div className="rounded-lg border border-default bg-content1 p-5 transition-all hover:border-primary/50 hover:shadow-lg">
          <p className="text-sm text-default-500">估算净值</p>
          <p className="mt-2 text-3xl font-bold tracking-tight">{currentNav}</p>
          {realtime && (
            <div className="mt-2 flex items-center gap-2">
              <ChangeTag value={parseFloat(changePercent as string)} isPercent showArrow />
            </div>
          )}
        </div>

        {/* 昨日净值卡片 */}
        <div className="rounded-lg border border-default bg-content1 p-5 transition-all hover:border-primary/50 hover:shadow-lg">
          <p className="text-sm text-default-500">昨日净值</p>
          <p className="mt-2 text-3xl font-bold tracking-tight">
            {realtime?.dwjz || fund?.nav?.toFixed(4) || '--'}
          </p>
          <p className="mt-2 text-sm text-default-400">确认净值</p>
        </div>

        {/* 累计净值卡片 */}
        <div className="rounded-lg border border-default bg-content1 p-5 transition-all hover:border-primary/50 hover:shadow-lg">
          <p className="text-sm text-default-500">累计净值</p>
          <p className="mt-2 text-3xl font-bold tracking-tight">
            {fund?.acc_nav?.toFixed(4) || '--'}
          </p>
          <p className="mt-2 text-sm text-default-400">含分红再投资</p>
        </div>

        {/* 更新时间卡片 */}
        <div className="rounded-lg border border-default bg-content1 p-5 transition-all hover:border-primary/50 hover:shadow-lg">
          <p className="text-sm text-default-500">更新时间</p>
          <p className="mt-2 text-lg font-semibold">
            {realtime?.gztime?.split(' ')[0] || fund?.nav_date || '--'}
          </p>
          <p className="mt-2 text-sm text-default-400">{realtime?.gztime?.split(' ')[1] || ''}</p>
        </div>
      </div>

      {/* 基金信息区域 */}
      {fund && (
        <div className="rounded-lg border border-default bg-content1">
          <div className="border-b border-default px-6 py-4">
            <h2 className="text-lg font-semibold">基金信息</h2>
          </div>
          <div className="grid grid-cols-2 gap-0 divide-x divide-default md:grid-cols-4">
            <div className="p-5">
              <p className="text-sm text-default-500">基金类型</p>
              <p className="mt-1 text-lg font-medium">{fund.type || '--'}</p>
            </div>
            <div className="p-5">
              <p className="text-sm text-default-500">基金公司</p>
              <p className="mt-1 text-lg font-medium">{fund.company || '--'}</p>
            </div>
            <div className="p-5">
              <p className="text-sm text-default-500">基金经理</p>
              <p className="mt-1 text-lg font-medium">{fund.manager || '--'}</p>
            </div>
            <div className="p-5">
              <p className="text-sm text-default-500">净值日期</p>
              <p className="mt-1 text-lg font-medium">{fund.nav_date || '--'}</p>
            </div>
          </div>
        </div>
      )}

      {/* 历史净值区域 */}
      <div className="rounded-lg border border-default bg-content1">
        <div className="flex items-center justify-between border-b border-default px-6 py-4">
          <h2 className="text-lg font-semibold">历史净值</h2>
          <span className="text-sm text-default-500">最近 {navHistory.length} 条记录</span>
        </div>
        <Table aria-label="历史净值">
          <Table.ScrollContainer>
            <Table.Content aria-label="净值历史数据">
              <Table.Header>
                <Table.Column isRowHeader>日期</Table.Column>
                <Table.Column>单位净值</Table.Column>
                <Table.Column>累计净值</Table.Column>
                <Table.Column>日涨跌</Table.Column>
                <Table.Column>估算净值</Table.Column>
                <Table.Column>估算涨跌幅</Table.Column>
              </Table.Header>
              <Table.Body
                items={navHistory}
                renderEmptyState={() => <EmptyState message="暂无历史数据" />}
              >
                {(record) => (
                  <Table.Row id={record.date}>
                    <Table.Cell>
                      <span className="font-mono">{record.date}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="font-medium">
                        {record.nav != null ? record.nav.toFixed(4) : '--'}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="font-medium">
                        {record.acc_nav != null ? record.acc_nav.toFixed(4) : '--'}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      {record.growth_rate != null ? (
                        <ChangeTag value={record.growth_rate} isPercent showArrow />
                      ) : (
                        <span className="text-default-400">-</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      {record.estimate_nav !== null ? (
                        <span className="font-medium">{record.estimate_nav.toFixed(4)}</span>
                      ) : (
                        <span className="text-default-400">-</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      {record.estimate_growth_rate !== null ? (
                        <ChangeTag value={record.estimate_growth_rate} isPercent showArrow />
                      ) : (
                        <span className="text-default-400">-</span>
                      )}
                    </Table.Cell>
                  </Table.Row>
                )}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      </div>
    </div>
  );
}
