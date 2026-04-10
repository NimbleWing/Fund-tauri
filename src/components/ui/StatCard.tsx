import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  valueColor?: string;
  icon?: ReactNode;
  trend?: {
    value: number;
    isPercent?: boolean;
  };
  className?: string;
  variant?: 'default' | 'primary' | 'success' | 'danger';
}

/**
 * 统计卡片组件 - HeroUI 风格
 */
export function StatCard({
  label,
  value,
  valueColor,
  icon,
  trend,
  className = '',
  variant = 'default',
}: StatCardProps) {
  const getVariantStyles = () => {
    switch (variant) {
      case 'primary':
        return {
          wrapper: 'border-primary/30 bg-primary/5',
          iconBg: 'bg-primary/20 text-primary',
        };
      case 'success':
        return {
          wrapper: 'border-success/30 bg-success/5',
          iconBg: 'bg-success/20 text-success',
        };
      case 'danger':
        return {
          wrapper: 'border-danger/30 bg-danger/5',
          iconBg: 'bg-danger/20 text-danger',
        };
      default:
        return {
          wrapper: 'border-default bg-content1',
          iconBg: 'bg-default-100 text-default-500',
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <div
      className={`rounded-xl border p-4 transition-shadow hover:shadow-md ${styles.wrapper} ${className}`}
    >
      {/* 头部：图标和标签 */}
      <div className="flex items-center gap-2">
        {icon && (
          <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${styles.iconBg}`}>
            {icon}
          </div>
        )}
        <p className="text-sm text-default-500">{label}</p>
      </div>

      {/* 数值 */}
      <p className={`mt-3 text-2xl font-semibold ${valueColor || 'text-foreground'}`}>{value}</p>

      {/* 趋势指示器 */}
      {trend && (
        <div className="mt-2 flex items-center gap-1">
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium ${
              trend.value >= 0 ? 'bg-danger/20 text-danger' : 'bg-success/20 text-success'
            }`}
          >
            {trend.value >= 0 ? '↑' : '↓'}
            {trend.value >= 0 ? '+' : ''}
            {trend.isPercent ? `${trend.value.toFixed(2)}%` : trend.value.toFixed(2)}
          </span>
        </div>
      )}
    </div>
  );
}
