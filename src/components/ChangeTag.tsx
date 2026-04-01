interface ChangeTagProps {
  value: number | null;
  isPercent?: boolean;
  showSign?: boolean;
  showArrow?: boolean;
  decimals?: number;
}

/**
 * 涨跌标记组件
 */
export function ChangeTag({
  value,
  isPercent = false,
  showSign = true,
  showArrow = false,
  decimals = 2,
}: ChangeTagProps) {
  if (value === null) return <span>-</span>;

  const isPositive = value >= 0;
  const colorClass = isPositive ? 'text-danger' : 'text-success';
  const bgClass = isPositive ? 'bg-danger/10' : 'bg-success/10';
  const arrow = isPositive ? '↑' : '↓';
  const sign = isPositive ? '+' : '';

  const formattedValue = isPercent ? `${value.toFixed(decimals)}%` : value.toFixed(decimals);

  if (showArrow) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm ${bgClass} ${colorClass}`}
      >
        {arrow}
        {showSign ? sign : ''}
        {formattedValue}
      </span>
    );
  }

  return (
    <span className={colorClass}>
      {showSign ? sign : ''}
      {formattedValue}
    </span>
  );
}
