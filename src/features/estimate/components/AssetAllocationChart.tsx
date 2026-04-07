import { Select, ListBox } from '@heroui/react';
import { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

import type { PositionWithFund } from '@/api';
import type { PieLabelProps, Formatter, ValueType } from '@/types/recharts';
import { formatCurrency } from '@/utils/formatters';

interface AssetAllocationChartProps {
  positions: PositionWithFund[];
}

type GroupBy = 'type' | 'company' | 'fund';

const COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
  '#f97316',
  '#6366f1',
];

export function AssetAllocationChart({ positions }: AssetAllocationChartProps) {
  const [groupBy, setGroupBy] = useState<GroupBy>('type');

  const getGroupKey = (item: PositionWithFund): string => {
    switch (groupBy) {
      case 'type':
        return item.fund.type || '未分类';
      case 'company':
        return item.fund.company || '未知公司';
      case 'fund':
        return item.fund.name;
      default:
        return '未分类';
    }
  };

  const chartData = positions
    .filter((p) => p.position.total_shares > 0)
    .reduce(
      (acc, item) => {
        const key = getGroupKey(item);
        const value = (item.fund.nav || 0) * item.position.total_shares;
        const existing = acc.find((d) => d.name === key);
        if (existing) {
          existing.value += value;
        } else {
          acc.push({ name: key, value });
        }
        return acc;
      },
      [] as { name: string; value: number }[]
    )
    .sort((a, b) => b.value - a.value);

  const totalValue = chartData.reduce((sum, d) => sum + d.value, 0);

  const renderCustomizedLabel = (props: PieLabelProps): React.ReactNode => {
    const { cx, cy, midAngle, innerRadius, outerRadius, percent } = props;
    if (!midAngle || !percent || percent < 0.05 || !cx || !cy || !innerRadius || !outerRadius)
      return null;

    const RADIAN = Math.PI / 180;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);

    return (
      <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={12}>
        {`${(percent * 100).toFixed(1)}%`}
      </text>
    );
  };

  const tooltipFormatter: Formatter<ValueType> = (value) => {
    const numValue = typeof value === 'number' ? value : 0;
    return [
      formatCurrency(numValue, 0),
      totalValue > 0 ? `${((numValue / totalValue) * 100).toFixed(1)}%` : '0%',
    ];
  };

  return (
    <div className="rounded-lg border border-default bg-content1 p-6">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-semibold">资产配置</h3>
        <Select
          placeholder="选择分组方式"
          selectedKey={groupBy}
          onSelectionChange={(key) => setGroupBy(key ? (String(key) as GroupBy) : 'type')}
          className="w-full sm:w-32"
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              <ListBox.Item id="type">按类型</ListBox.Item>
              <ListBox.Item id="company">按公司</ListBox.Item>
              <ListBox.Item id="fund">按基金</ListBox.Item>
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      <div className="h-48 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              labelLine={false}
              label={renderCustomizedLabel}
              outerRadius={80}
              fill="#8884d8"
              dataKey="value"
            >
              {chartData.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: '#1f2937',
                border: '1px solid #374151',
                borderRadius: '8px',
              }}
              formatter={tooltipFormatter}
            />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
