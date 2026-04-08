import { Select, ListBox } from '@heroui/react';
import { useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

import type { PortfolioSnapshot } from '@/api';
import { formatCurrency } from '@/utils/formatters';

interface PortfolioChartProps {
  data: PortfolioSnapshot[];
}

type ChartType = 'assets' | 'profit' | 'rate';

export function PortfolioChart({ data }: PortfolioChartProps) {
  const [chartType, setChartType] = useState<ChartType>('assets');

  const chartData = useMemo(
    () =>
      [...data].reverse().map((item) => ({
        date: item.date.slice(5),
        total_assets: item.total_assets,
        total_profit_loss: item.total_profit_loss,
        total_profit_rate: item.total_profit_rate,
      })),
    [data]
  );

  const chartConfig: Record<
    ChartType,
    {
      dataKey: string;
      name: string;
      color: string;
      formatter: (value: number) => string;
    }
  > = {
    assets: {
      dataKey: 'total_assets',
      name: '资产总值',
      color: '#3b82f6',
      formatter: (value) => formatCurrency(value, 0),
    },
    profit: {
      dataKey: 'total_profit_loss',
      name: '累计收益',
      color: '#10b981',
      formatter: (value) => formatCurrency(value, 0),
    },
    rate: {
      dataKey: 'total_profit_rate',
      name: '收益率(%)',
      color: '#8b5cf6',
      formatter: (value: number) => `${value.toFixed(2)}%`,
    },
  };

  const config = chartConfig[chartType];

  return (
    <div className="rounded-lg border border-default bg-content1 p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-lg font-semibold">收益走势</h3>
        <Select
          placeholder="选择图表类型"
          selectedKey={chartType}
          onSelectionChange={(key) => setChartType(key ? (String(key) as ChartType) : 'assets')}
          className="w-full sm:w-32"
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              <ListBox.Item id="assets">资产总值</ListBox.Item>
              <ListBox.Item id="profit">累计收益</ListBox.Item>
              <ListBox.Item id="rate">收益率</ListBox.Item>
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      <div className="h-48 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
            <XAxis dataKey="date" stroke="#9ca3af" fontSize={12} />
            <YAxis
              stroke="#9ca3af"
              fontSize={12}
              tickFormatter={(value: number) => config.formatter(value)}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#1f2937',
                border: '1px solid #374151',
                borderRadius: '8px',
              }}
              labelStyle={{ color: '#9ca3af' }}
              formatter={(value) => [config.formatter(Number(value)), config.name]}
            />
            <Legend />
            <Area
              type="monotone"
              dataKey={config.dataKey}
              name={config.name}
              stroke={config.color}
              fill={config.color}
              fillOpacity={0.2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
