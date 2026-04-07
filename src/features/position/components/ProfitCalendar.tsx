import { Button } from '@heroui/react';
import { useState, useMemo, useEffect } from 'react';

import { settingsApi, type PortfolioSnapshot, type NonTradingDay } from '@/api';
import { formatCurrency, getProfitColor } from '@/utils/formatters';

interface ProfitCalendarProps {
  snapshots: PortfolioSnapshot[];
  onDateSelect?: (date: string) => void;
  selectedDate?: string | null;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// 判断是否为非交易日（周末）
const isWeekend = (dateStr: string): boolean => {
  const date = new Date(dateStr);
  const day = date.getDay();
  return day === 0 || day === 6;
};

export function ProfitCalendar({ snapshots, onDateSelect, selectedDate }: ProfitCalendarProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [nonTradingDays, setNonTradingDays] = useState<NonTradingDay[]>([]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // 获取非周末休市日期
  useEffect(() => {
    const fetchNonTradingDays = async () => {
      try {
        const days = await settingsApi.getNonTradingDays(year);
        setNonTradingDays(days);
      } catch (error) {
        console.error('Failed to fetch non-trading days:', error);
      }
    };
    fetchNonTradingDays();
  }, [year]);

  // 判断是否为非交易日（周末或手动设置的休市日）
  const isNonTradingDay = (dateStr: string): boolean => {
    if (isWeekend(dateStr)) return true;
    return nonTradingDays.some((d) => d.date === dateStr);
  };

  // 获取休市日说明
  const getNonTradingDayDescription = (dateStr: string): string | undefined => {
    const day = nonTradingDays.find((d) => d.date === dateStr);
    return day?.description || undefined;
  };

  // 构建日期到收益的映射
  const profitMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const snapshot of snapshots) {
      map.set(snapshot.date, snapshot.today_profit);
    }
    return map;
  }, [snapshots]);

  // 生成日历日期网格
  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const days: { date: number; isCurrentMonth: boolean; dateStr: string | null }[] = [];

    // 上月填充日期
    for (let i = firstDay - 1; i >= 0; i--) {
      const prevMonth = month === 0 ? 11 : month - 1;
      const prevYear = month === 0 ? year - 1 : year;
      const day = daysInPrevMonth - i;
      days.push({
        date: day,
        isCurrentMonth: false,
        dateStr: `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      });
    }

    // 当月日期
    for (let day = 1; day <= daysInMonth; day++) {
      days.push({
        date: day,
        isCurrentMonth: true,
        dateStr: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      });
    }

    // 下月填充日期（补齐6行）
    const remaining = 42 - days.length;
    for (let day = 1; day <= remaining; day++) {
      const nextMonth = month === 11 ? 0 : month + 1;
      const nextYear = month === 11 ? year + 1 : year;
      days.push({
        date: day,
        isCurrentMonth: false,
        dateStr: `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      });
    }

    return days;
  }, [year, month]);

  // 计算月度汇总
  const monthSummary = useMemo(() => {
    let totalProfit = 0;
    let profitDays = 0;
    let lossDays = 0;

    for (const snapshot of snapshots) {
      const snapshotDate = new Date(snapshot.date);
      if (snapshotDate.getFullYear() === year && snapshotDate.getMonth() === month) {
        totalProfit += snapshot.today_profit;
        if (snapshot.today_profit > 0) profitDays++;
        if (snapshot.today_profit < 0) lossDays++;
      }
    }

    return { totalProfit, profitDays, lossDays };
  }, [snapshots, year, month]);

  const goToPrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const getCalendarProfitColor = (
    profit: number | null | undefined,
    isCurrentMonth: boolean,
    isNonTradingDay: boolean
  ) => {
    // 非交易日（周末）- 用斜线图案区分
    if (isNonTradingDay) return 'text-default-400 bg-default-800';
    if (!isCurrentMonth) return 'text-default-600 bg-transparent';
    if (profit === null || profit === undefined) return 'text-default-400 bg-default-700';
    if (profit > 0) return 'text-danger bg-danger/20';
    if (profit < 0) return 'text-success bg-success/20';
    return 'text-default-400 bg-default-700';
  };

  return (
    <div className="rounded-lg border border-default bg-content1">
      <div className="flex items-center justify-between border-b border-default px-6 py-4">
        <div className="flex items-center gap-4">
          <h3 className="text-lg font-semibold">收益日历</h3>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onPress={goToPrevMonth}>
              ◀
            </Button>
            <span className="min-w-[100px] text-center font-medium">
              {year}年{month + 1}月
            </span>
            <Button size="sm" variant="ghost" onPress={goToNextMonth}>
              ▶
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-default-500">
            盈利 <span className="text-danger font-medium">{monthSummary.profitDays}</span> 天
          </span>
          <span className="text-default-500">
            亏损 <span className="text-success font-medium">{monthSummary.lossDays}</span> 天
          </span>
          <span className="text-default-500">
            月收益{' '}
            <span className={`font-medium ${getProfitColor(monthSummary.totalProfit)}`}>
              {formatCurrency(monthSummary.totalProfit, 0)}
            </span>
          </span>
        </div>
      </div>

      <div className="p-4">
        {/* 星期标题 */}
        <div className="mb-2 grid grid-cols-7 gap-1">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2 text-center text-sm font-medium text-default-500">
              {day}
            </div>
          ))}
        </div>

        {/* 日期网格 */}
        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((day, index) => {
            const profit = day.dateStr ? profitMap.get(day.dateStr) : undefined;
            const isSelected = day.dateStr && day.dateStr === selectedDate;
            const hasData = profit !== undefined;
            const isNonTrading = day.dateStr ? isNonTradingDay(day.dateStr) : false;
            const holidayDesc = day.dateStr ? getNonTradingDayDescription(day.dateStr) : undefined;

            return (
              <button
                key={index}
                onClick={() => day.dateStr && isFinite(day.date) && onDateSelect?.(day.dateStr)}
                disabled={!day.isCurrentMonth || !hasData || isNonTrading}
                className={`
                  relative flex h-16 flex-col items-center justify-center rounded-md text-sm
                  transition-all
                  ${getCalendarProfitColor(profit, day.isCurrentMonth, isNonTrading)}
                  ${isSelected ? 'ring-2 ring-primary ring-offset-1' : ''}
                  ${hasData && day.isCurrentMonth ? 'cursor-pointer hover:ring-2 hover:ring-default/50' : ''}
                  ${!day.isCurrentMonth || isNonTrading ? 'cursor-default' : ''}
                  ${!day.isCurrentMonth ? 'opacity-40' : ''}
                `}
              >
                <span className={`${day.isCurrentMonth ? 'font-medium' : ''}`}>{day.date}</span>
                {isNonTrading && day.isCurrentMonth ? (
                  <span
                    className="mt-0.5 text-xs text-warning truncate max-w-[40px]"
                    title={holidayDesc}
                  >
                    {holidayDesc || '休'}
                  </span>
                ) : (
                  profit !== undefined &&
                  profit !== null && (
                    <span className="mt-0.5 text-xs">
                      {profit >= 0 ? '+' : ''}
                      {Math.abs(profit) >= 1000
                        ? `${(profit / 1000).toFixed(1)}k`
                        : profit.toFixed(0)}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
