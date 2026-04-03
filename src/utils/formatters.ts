/**
 * 格式化金额为人民币格式
 * @param value 金额数值
 * @param decimals 小数位数，默认2位
 * @returns 格式化后的字符串，如 "¥1,234.56"
 */
export const formatCurrency = (value: number, decimals: number = 2): string => {
  return value.toLocaleString('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: decimals,
  });
};

/**
 * 格式化百分比
 * @param value 百分比数值
 * @param showSign 是否显示正负号，默认true
 * @returns 格式化后的字符串，如 "+12.34%" 或 "-5.67%"
 */
export const formatPercent = (value: number | null, showSign: boolean = true): string => {
  if (value === null) return '-';
  return `${showSign && value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
};

/**
 * 根据数值获取颜色类名
 * @param value 数值
 * @returns Tailwind CSS 类名，正数为红色(danger)，负数为绿色(success)
 */
export const getProfitColor = (value: number | null): string => {
  if (value === null) return 'text-default-500';
  return value >= 0 ? 'text-danger' : 'text-success';
};

/**
 * 解析实时估值数据
 * @param gszzl 估算涨跌幅字符串
 * @returns 解析后的数字或null
 */
export const parseEstimateChange = (gszzl: string | undefined): number | null => {
  if (!gszzl) return null;
  const parsed = parseFloat(gszzl);
  return isNaN(parsed) ? null : parsed;
};

/**
 * 解析实时净值
 * @param gsz 估算净值字符串
 * @returns 解析后的数字或null
 */
export const parseEstimateNav = (gsz: string | undefined): number | null => {
  if (!gsz) return null;
  const parsed = parseFloat(gsz);
  return isNaN(parsed) ? null : parsed;
};
