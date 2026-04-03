import { Button, Spinner, Table } from '@heroui/react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { fundApi, watchlistApi, type FundListItem } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { SearchInput } from '@/components/SearchInput';
import { useFundSearch } from '@/hooks/useFundSearch';
import { showError } from '@/utils/toast';

export function FundListPage() {
  const navigate = useNavigate();
  const [searched, setSearched] = useState(false);
  const { keyword, setKeyword, searchResults, searching, handleSearch } = useFundSearch();

  const handleSearchClick = useCallback(async () => {
    await handleSearch();
    setSearched(true);
  }, [handleSearch]);

  const handleAddFund = async (item: FundListItem) => {
    try {
      await fundApi.addFund({
        code: item.code,
        name: item.name,
        type: item.type,
      });
      navigate(`/funds/${item.code}`);
    } catch (error) {
      console.error('Add fund failed:', error);
      showError('添加基金失败');
    }
  };

  const handleAddAndWatch = async (item: FundListItem) => {
    try {
      const fund = await fundApi.addFund({
        code: item.code,
        name: item.name,
        type: item.type,
      });
      await watchlistApi.addToWatchlist(fund.id);
      navigate('/watchlist');
    } catch (error) {
      console.error('Add and watch failed:', error);
      showError('添加关注失败');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">基金搜索</h1>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <SearchInput
          label="搜索基金"
          placeholder="输入基金代码、名称或拼音搜索"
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

      {searched && (
        <Table aria-label="基金搜索结果">
          <Table.ScrollContainer>
            <Table.Content aria-label="基金数据">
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
                        <Button size="sm" variant="primary" onPress={() => handleAddFund(item)}>
                          添加
                        </Button>
                        <Button size="sm" variant="outline" onPress={() => handleAddAndWatch(item)}>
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
      )}
    </div>
  );
}

export function FundDetailPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">基金详情</h1>
      <div className="rounded-lg border border-default bg-content1 p-6">
        <p className="text-default-500">基金详情信息区域</p>
      </div>
    </div>
  );
}
