import { Select, ListBox, Spinner } from '@heroui/react';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

import { fundApi, type PositionWithFund, type NavRecord } from '@/api';
import type { Formatter, ValueType, NameType } from '@/types/recharts';

interface FundCompareChartProps {
  positions: PositionWithFund[];
}

type CompareMetric = 'return' | 'nav';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export function FundCompareChart({ positions }: FundCompareChartProps) {
  const [selectedFunds, setSelectedFunds] = useState<string[]>([]);
  const [compareMetric, setCompareMetric] = useState<CompareMetric>('return');
  const [navHistory, setNavHistory] = useState<Record<string, NavRecord[]>>({});
  const [loading, setLoading] = useState(false);

  const fundList = useMemo(
    () =>
      positions
        .filter((p) => p.position.total_shares > 0)
        .map((p) => ({
          code: p.fund.code,
          name: p.fund.name,
        })),
    [positions]
  );

  // 默认选择前3只基金
  useEffect(() => {
    if (fundList.length > 0 && selectedFunds.length === 0) {
      setSelectedFunds(fundList.slice(0, Math.min(3, fundList.length)).map((f) => f.code));
    }
  }, [fundList, selectedFunds.length]);

  const fetchNavHistory = useCallback(async () => {
    if (selectedFunds.length === 0) return;

    setLoading(true);
    try {
      const historyPromises = selectedFunds.map(async (code) => {
        const records = await fundApi.getNavHistory(code, 1, 30);
        return { code, records };
      });

      const results = await Promise.all(historyPromises);
      const historyMap: Record<string, NavRecord[]> = {};
      results.forEach(({ code, records }) => {
        historyMap[code] = records;
      });
      setNavHistory(historyMap);
    } catch (error) {
      console.error('Failed to fetch nav history:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedFunds]);

  useEffect(() => {
    fetchNavHistory();
  }, [fetchNavHistory]);

  // 合并所有基金的净值数据
  const mergedData = (() => {
    const dateSet = new Set<string>();
    selectedFunds.forEach((code) => {
      navHistory[code]?.forEach((record) => {
        dateSet.add(record.date);
      });
    });

    const dates = Array.from(dateSet).sort();

    return dates.map((date) => {
      const point: Record<string, string | number> = { date: date.slice(5) };

      selectedFunds.forEach((code) => {
        const record = navHistory[code]?.find((r) => r.date === date);
        if (record) {
          if (compareMetric === 'return') {
            point[code] = record.growth_rate ?? 0;
          } else {
            point[code] = record.nav ?? 0;
          }
        }
      });

      return point;
    });
  })();

  const getFundName = (code: string) => {
    return fundList.find((f) => f.code === code)?.name || code;
  };

  const tooltipFormatter: Formatter<ValueType, NameType> = (value, name) => {
    const numValue = typeof value === 'number' ? value : 0;
    const fundName = typeof name === 'string' ? getFundName(name) : String(name ?? '');
    return [compareMetric === 'return' ? `${numValue.toFixed(2)}%` : numValue.toFixed(4), fundName];
  };

  return (
    <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-lg font-semibold">基金对比</h3>
        <div className="flex flex-wrap gap-2">
          <Select
            placeholder="选择指标"
            selectedKey={compareMetric}
            onSelectionChange={(key) =>
              setCompareMetric(key ? (String(key) as CompareMetric) : 'return')
            }
            className="w-full sm:w-24"
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="return">收益率</ListBox.Item>
                <ListBox.Item id="nav">净值</ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
          <Select
            placeholder="选择基金"
            selectedKey={selectedFunds[0] || ''}
            onSelectionChange={(key) => {
              if (key) {
                const code = String(key);
                setSelectedFunds((prev) =>
                  prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
                );
              }
            }}
            className="w-full sm:w-48"
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {fundList.map((fund) => (
                  <ListBox.Item key={fund.code} id={fund.code}>
                    {fund.name}
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap gap-2">
        {selectedFunds.map((code) => (
          <span
            key={code}
            className="inline-flex items-center gap-1 rounded-full bg-primary/20 px-2 py-1 text-xs text-primary"
          >
            {getFundName(code)}
            <button
              type="button"
              onClick={() => setSelectedFunds((prev) => prev.filter((c) => c !== code))}
              className="ml-1 hover:text-danger"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="h-48 sm:h-64">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Spinner size="lg" />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={mergedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
              <XAxis dataKey="date" stroke="#9ca3af" fontSize={12} />
              <YAxis
                stroke="#9ca3af"
                fontSize={12}
                tickFormatter={(value: number) =>
                  compareMetric === 'return' ? `${value.toFixed(2)}%` : value.toFixed(4)
                }
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1f2937',
                  border: '1px solid #374151',
                  borderRadius: '8px',
                }}
                labelStyle={{ color: '#9ca3af' }}
                formatter={tooltipFormatter}
              />
              <Legend formatter={(value: string) => getFundName(value)} />
              {selectedFunds.map((code, index) => (
                <Line
                  key={code}
                  type="monotone"
                  dataKey={code}
                  name={code}
                  stroke={COLORS[index % COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
