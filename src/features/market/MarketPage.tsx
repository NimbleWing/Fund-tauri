import { Button, Table, Label, Select, ListBox, Spinner, TextField, Input } from '@heroui/react';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { useFundRank } from '@/hooks/queries';
import { formatPercent, getProfitColor } from '@/utils/formatters';

export function MarketPage() {
  const navigate = useNavigate();
  const [fundType, setFundType] = useState('all');
  const [sortColumn, setSortColumn] = useState('day');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [activeTab, setActiveTab] = useState<'rank' | 'search' | 'news'>('rank');

  const {
    data: rankData = [],
    isLoading: isRankLoading,
    error,
  } = useFundRank(fundType, sortColumn, 'desc', 1, 50);

  const rankMap = useMemo(() => {
    const map = new Map<string, number>();
    rankData.forEach((item, index) => {
      map.set(item.code, index + 1);
    });
    return map;
  }, [rankData]);

  const fundTypes = [
    { value: 'all', label: '全部' },
    { value: 'gp', label: '股票型' },
    { value: 'hh', label: '混合型' },
    { value: 'zq', label: '债券型' },
    { value: 'zs', label: '指数型' },
    { value: 'qdii', label: 'QDII' },
  ];

  const sortOptions = [
    { value: 'day', label: '日涨幅' },
    { value: 'week', label: '近1周' },
    { value: 'month', label: '近1月' },
    { value: 'year', label: '近1年' },
  ];

  const handleFundClick = (code: string) => {
    navigate(`/funds/${code}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">市场行情</h1>
        <div className="flex gap-2">
          <Button
            variant={activeTab === 'rank' ? 'primary' : 'ghost'}
            size="sm"
            onPress={() => setActiveTab('rank')}
          >
            基金排行
          </Button>
          <Button
            variant={activeTab === 'search' ? 'primary' : 'ghost'}
            size="sm"
            onPress={() => setActiveTab('search')}
          >
            基金搜索
          </Button>
          <Button
            variant={activeTab === 'news' ? 'primary' : 'ghost'}
            size="sm"
            onPress={() => setActiveTab('news')}
          >
            市场资讯
          </Button>
        </div>
      </div>

      {activeTab === 'rank' && (
        <>
          <div className="flex flex-wrap gap-4">
            <Select
              placeholder="选择基金类型"
              selectedKey={fundType}
              onSelectionChange={(key) => setFundType(key ? String(key) : 'all')}
              className="w-full sm:w-48"
            >
              <Label>基金类型</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {fundTypes.map((t) => (
                    <ListBox.Item key={t.value} id={t.value}>
                      {t.label}
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
            <Select
              placeholder="排序方式"
              selectedKey={sortColumn}
              onSelectionChange={(key) => setSortColumn(key ? String(key) : 'day')}
              className="w-full sm:w-48"
            >
              <Label>排序方式</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {sortOptions.map((s) => (
                    <ListBox.Item key={s.value} id={s.value}>
                      {s.label}
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <Table aria-label="基金排行榜">
            <Table.ScrollContainer>
              <Table.Content aria-label="排行榜数据">
                <Table.Header>
                  <Table.Column isRowHeader>排名</Table.Column>
                  <Table.Column>基金代码</Table.Column>
                  <Table.Column>基金名称</Table.Column>
                  <Table.Column>最新净值</Table.Column>
                  <Table.Column>日涨跌</Table.Column>
                  <Table.Column className="hidden md:table-cell">近1周</Table.Column>
                  <Table.Column className="hidden lg:table-cell">近1月</Table.Column>
                  <Table.Column className="hidden lg:table-cell">近1年</Table.Column>
                </Table.Header>
                <Table.Body
                  items={rankData}
                  renderEmptyState={() => (
                    <div className="flex h-32 items-center justify-center text-default-500">
                      {isRankLoading ? (
                        <Spinner size="lg" />
                      ) : error ? (
                        <div className="text-danger">
                          <p>加载失败</p>
                          <p className="text-sm">{String(error)}</p>
                        </div>
                      ) : (
                        '暂无数据'
                      )}
                    </div>
                  )}
                >
                  {(item) => (
                    <Table.Row id={item.code}>
                      <Table.Cell>{rankMap.get(item.code) || '-'}</Table.Cell>
                      <Table.Cell>{item.code}</Table.Cell>
                      <Table.Cell>
                        <button
                          onClick={() => handleFundClick(item.code)}
                          className="text-primary hover:underline"
                        >
                          {item.name}
                        </button>
                      </Table.Cell>
                      <Table.Cell>{item.nav?.toFixed(4) || '--'}</Table.Cell>
                      <Table.Cell>
                        <span className={getProfitColor(item.day_growth)}>
                          {formatPercent(item.day_growth)}
                        </span>
                      </Table.Cell>
                      <Table.Cell className="hidden md:table-cell">
                        <span className={getProfitColor(item.week_growth)}>
                          {formatPercent(item.week_growth)}
                        </span>
                      </Table.Cell>
                      <Table.Cell className="hidden lg:table-cell">
                        <span className={getProfitColor(item.month_growth)}>
                          {formatPercent(item.month_growth)}
                        </span>
                      </Table.Cell>
                      <Table.Cell className="hidden lg:table-cell">
                        <span className={getProfitColor(item.year_growth)}>
                          {formatPercent(item.year_growth)}
                        </span>
                      </Table.Cell>
                    </Table.Row>
                  )}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </>
      )}

      {activeTab === 'search' && (
        <div className="space-y-4">
          <TextField>
            <Label>搜索基金</Label>
            <Input
              placeholder="输入基金代码或名称"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
            />
          </TextField>
          <div className="text-default-500">输入关键词后，搜索功能将在基金详情页面中使用</div>
        </div>
      )}

      {activeTab === 'news' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-default bg-content1 p-6">
            <h3 className="mb-4 text-lg font-semibold">基金市场资讯</h3>
            <div className="space-y-4">
              <div className="rounded-lg border border-default p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-medium">基金市场动态</h4>
                    <p className="mt-1 text-sm text-default-500">关注市场最新动态，把握投资机会</p>
                  </div>
                  <span className="text-xs text-default-400">2026-03-24</span>
                </div>
              </div>
              <div className="rounded-lg border border-default p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-medium">政策解读</h4>
                    <p className="mt-1 text-sm text-default-500">最新基金相关政策解读与分析</p>
                  </div>
                  <span className="text-xs text-default-400">2026-03-23</span>
                </div>
              </div>
              <div className="rounded-lg border border-default p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-medium">投资策略</h4>
                    <p className="mt-1 text-sm text-default-500">基金投资策略分享与建议</p>
                  </div>
                  <span className="text-xs text-default-400">2026-03-22</span>
                </div>
              </div>
            </div>
            <div className="mt-4 text-center text-sm text-default-400">
              资讯数据来源：东方财富网
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
