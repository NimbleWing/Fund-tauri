import { Button, Table, Spinner } from '@heroui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { fundApi, type FundListItem } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { SearchInput } from '@/components/SearchInput';
import {
  useWatchlist,
  useAddToWatchlist,
  useRemoveFromWatchlist,
  WATCHLIST_QUERY_KEY,
} from '@/hooks/queries';
import { useFundSearch } from '@/hooks/useFundSearch';
import { useRealtimeData } from '@/hooks/useRealtimeData';
import { getProfitColor, parseEstimateNav, parseEstimateChange } from '@/utils/formatters';
import { showSuccess, showError } from '@/utils/toast';

export function WatchlistPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showSearch, setShowSearch] = useState(false);
  const { realtimeData, fetchRealtimeData } = useRealtimeData();
  const { keyword, setKeyword, searchResults, searching, handleSearch, clearSearch } =
    useFundSearch();

  const { data: watchlist = [], isLoading } = useWatchlist();
  const removeFromWatchlistMutation = useRemoveFromWatchlist();
  const addToWatchlistMutation = useAddToWatchlist();

  const refreshNavMutation = useMutation({
    mutationFn: (code: string) => fundApi.updateFundNav(code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WATCHLIST_QUERY_KEY });
    },
  });

  const addFundMutation = useMutation({
    mutationFn: (item: FundListItem) =>
      fundApi.addFund({
        code: item.code,
        name: item.name,
        type: item.type,
      }),
  });

  useEffect(() => {
    if (watchlist.length > 0) {
      const codes = watchlist.map((item) => item.fund.code);
      fetchRealtimeData(codes);
    }
  }, [watchlist, fetchRealtimeData]);

  const handleRefreshNav = (code: string) => {
    refreshNavMutation.mutate(code, {
      onSuccess: () => showSuccess('刷新成功'),
      onError: () => showError('刷新失败'),
    });
  };

  const handleRemoveFromWatchlist = (fundId: number) => {
    removeFromWatchlistMutation.mutate(fundId, {
      onSuccess: () => showSuccess('已从关注列表移除'),
      onError: () => showError('移除失败'),
    });
  };

  const handleSearchClick = async () => {
    await handleSearch();
    setShowSearch(true);
  };

  const handleAddAndWatch = async (item: FundListItem) => {
    try {
      const fund = await addFundMutation.mutateAsync(item);
      await addToWatchlistMutation.mutateAsync(fund.id);
      setShowSearch(false);
      clearSearch();
      showSuccess(`已关注 ${fund.name}`);
    } catch (error) {
      console.error('Add and watch failed:', error);
      showError('添加关注失败，请稍后重试');
    }
  };

  if (isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">关注列表</h1>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <SearchInput
          label="搜索添加关注"
          placeholder="输入基金代码或名称搜索"
          value={keyword}
          onChange={setKeyword}
          onSearch={handleSearchClick}
          loading={searching}
          className="w-full max-w-md"
        />
        <Button variant="primary" onPress={handleSearchClick} isDisabled={searching}>
          {searching ? <Spinner size="sm" /> : '搜索'}
        </Button>
      </div>

      {showSearch && searchResults.length > 0 && (
        <div className="rounded-lg border border-default bg-content1">
          <div className="flex items-center justify-between border-b border-default px-6 py-4">
            <h2 className="text-lg font-semibold">搜索结果</h2>
            <Button size="sm" variant="ghost" onPress={() => setShowSearch(false)}>
              收起
            </Button>
          </div>
          <Table aria-label="搜索结果">
            <Table.ScrollContainer>
              <Table.Content aria-label="搜索结果数据">
                <Table.Header>
                  <Table.Column isRowHeader>基金代码</Table.Column>
                  <Table.Column>基金名称</Table.Column>
                  <Table.Column>类型</Table.Column>
                  <Table.Column>操作</Table.Column>
                </Table.Header>
                <Table.Body
                  items={searchResults}
                  renderEmptyState={() => <EmptyState message="未找到相关基金" />}
                >
                  {(item) => (
                    <Table.Row id={item.code}>
                      <Table.Cell>{item.code}</Table.Cell>
                      <Table.Cell>{item.name}</Table.Cell>
                      <Table.Cell>{item.type}</Table.Cell>
                      <Table.Cell>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onPress={() => navigate(`/funds/${item.code}`)}
                          >
                            查看
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onPress={() => handleAddAndWatch(item)}
                          >
                            关注
                          </Button>
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  )}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </div>
      )}

      <Table aria-label="关注列表">
        <Table.ScrollContainer>
          <Table.Content aria-label="关注列表数据">
            <Table.Header>
              <Table.Column isRowHeader>基金名称</Table.Column>
              <Table.Column className="hidden sm:table-cell">基金代码</Table.Column>
              <Table.Column className="hidden md:table-cell">基金类型</Table.Column>
              <Table.Column>最新净值</Table.Column>
              <Table.Column className="hidden lg:table-cell">估算净值</Table.Column>
              <Table.Column>估算涨跌幅</Table.Column>
              <Table.Column>操作</Table.Column>
            </Table.Header>
            <Table.Body
              items={watchlist}
              renderEmptyState={() => <EmptyState message="暂无关注基金" />}
            >
              {(item) => {
                const estimateNav = parseEstimateNav(realtimeData[item.fund.code]?.gsz);
                const estimateChange = parseEstimateChange(realtimeData[item.fund.code]?.gszzl);

                return (
                  <Table.Row id={item.fund.id}>
                    <Table.Cell>
                      <Link
                        to={`/funds/${item.fund.code}`}
                        className="text-primary hover:underline"
                      >
                        {item.fund.name}
                      </Link>
                    </Table.Cell>
                    <Table.Cell className="hidden sm:table-cell">{item.fund.code}</Table.Cell>
                    <Table.Cell className="hidden md:table-cell">
                      {item.fund.type || '-'}
                    </Table.Cell>
                    <Table.Cell>{item.fund.nav?.toFixed(4) || '-'}</Table.Cell>
                    <Table.Cell className="hidden lg:table-cell">
                      {estimateNav?.toFixed(4) || '-'}
                    </Table.Cell>
                    <Table.Cell>
                      {estimateChange !== null ? (
                        <span className={getProfitColor(estimateChange)}>
                          {estimateChange >= 0 ? '+' : ''}
                          {estimateChange.toFixed(2)}%
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onPress={() => handleRefreshNav(item.fund.code)}
                        >
                          刷新
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onPress={() => handleRemoveFromWatchlist(item.fund.id)}
                        >
                          移除
                        </Button>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                );
              }}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
    </div>
  );
}
