import { TextField, Label, Input } from '@heroui/react';

interface SearchInputProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * 搜索输入框组件
 * 支持回车搜索
 */
export function SearchInput({
  label = '搜索',
  placeholder = '请输入搜索关键词',
  value,
  onChange,
  onSearch,
  loading = false,
  disabled = false,
  className = '',
}: SearchInputProps) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !loading && !disabled) {
      onSearch();
    }
  };

  return (
    <TextField className={className}>
      <Label>{label}</Label>
      <Input
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || loading}
      />
    </TextField>
  );
}
