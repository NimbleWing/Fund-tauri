import { Spinner } from '@heroui/react';

interface LoadingSpinnerProps {
  height?: string;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * 统一的加载状态组件
 */
export function LoadingSpinner({ height = 'h-64', size = 'lg' }: LoadingSpinnerProps) {
  return (
    <div className={`flex ${height} items-center justify-center`}>
      <Spinner size={size} />
    </div>
  );
}
