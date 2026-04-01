interface EmptyStateProps {
  message?: string;
  height?: string;
}

/**
 * 通用空状态组件
 * 用于表格和其他列表组件的空数据展示
 */
export function EmptyState({ message = '暂无数据', height = 'h-32' }: EmptyStateProps) {
  return (
    <div className={`flex ${height} items-center justify-center text-default-500`}>{message}</div>
  );
}
