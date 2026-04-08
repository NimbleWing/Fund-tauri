import { Spinner } from '@heroui/react';
import { useQueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useMemo, useState, useRef } from 'react';

import { type BackgroundStyle, settingsApi } from '@/api';
import { EmptyState } from '@/components/ui/EmptyState';
import { usePositions, useSettings, useMarketIndices } from '@/hooks/queries';
import { usePortfolioCalculation } from '@/hooks/usePortfolioCalculation';
import { useRealtimeData } from '@/hooks/useRealtimeData';
import {
  formatCurrency,
  getProfitColor,
  parseEstimateNav,
  parseEstimateChange,
} from '@/utils/formatters';

const backgroundClasses: Record<BackgroundStyle, string> = {
  transparent: '',
  glass: 'bg-background/60 backdrop-blur-lg',
  solid: 'bg-background',
};

export function PositionFloatPage() {
  const queryClient = useQueryClient();
  const [opacity, setOpacity] = useState(1.0);
  const [backgroundStyle, setBackgroundStyle] = useState<BackgroundStyle>('glass');
  const [showTotalAssets, setShowTotalAssets] = useState(true);
  const [showTotalProfit, setShowTotalProfit] = useState(true);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [lastUpdateTime, setLastUpdateTime] = useState<Date | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const { realtimeData, fetchRealtimeData } = useRealtimeData();

  const { data: positions = [], isLoading: loading } = usePositions();
  const { data: settings } = useSettings();
  const { data: marketIndices = [] } = useMarketIndices();

  const positionCodes = useMemo(() => [...new Set(positions.map((p) => p.fund.code))], [positions]);

  useEffect(() => {
    if (settings) {
      setOpacity(settings.float_opacity);
      setBackgroundStyle(settings.float_background_style);
      setShowTotalAssets(settings.float_show_total_assets);
      setShowTotalProfit(settings.float_show_total_profit);
    }
  }, [settings]);

  useEffect(() => {
    if (positionCodes.length > 0) {
      fetchRealtimeData(positionCodes);
      setLastUpdateTime(new Date());
    }
  }, [positionCodes, fetchRealtimeData]);

  useEffect(() => {
    const refetchData = () => {
      queryClient.invalidateQueries({ queryKey: ['positions'] });
      setLastUpdateTime(new Date());
    };

    refetchData();

    const interval = setInterval(refetchData, 30000);
    return () => clearInterval(interval);
  }, [queryClient]);

  // 监听设置变化事件
  useEffect(() => {
    const unlisten = listen<{
      opacity?: number;
      backgroundStyle?: BackgroundStyle;
    }>('settings-changed', (event) => {
      if (event.payload.opacity !== undefined) {
        setOpacity(event.payload.opacity);
      }
      if (event.payload.backgroundStyle !== undefined) {
        setBackgroundStyle(event.payload.backgroundStyle);
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // 管理 html 元素的 transparent-window 类
  useEffect(() => {
    const html = document.documentElement;
    if (backgroundStyle === 'transparent') {
      html.classList.add('transparent-window');
    } else {
      html.classList.remove('transparent-window');
    }
    return () => {
      html.classList.remove('transparent-window');
    };
  }, [backgroundStyle]);

  // 点击其他地方关闭右键菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(event.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, []);

  // 右键菜单处理
  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleToggleTotalAssets = async () => {
    const newValue = !showTotalAssets;
    setShowTotalAssets(newValue);
    await settingsApi.setSetting('float_show_total_assets', String(newValue));
    setContextMenu(null);
  };

  const handleToggleTotalProfit = async () => {
    const newValue = !showTotalProfit;
    setShowTotalProfit(newValue);
    await settingsApi.setSetting('float_show_total_profit', String(newValue));
    setContextMenu(null);
  };

  const handleClose = () => {
    getCurrentWindow().hide();
  };

  const { totalAssets, totalProfit, todayEstimateProfit } = usePortfolioCalculation(
    positions,
    realtimeData
  );

  const bgClass = backgroundClasses[backgroundStyle];
  const transparentStyle =
    backgroundStyle === 'transparent'
      ? { background: 'transparent', backgroundColor: 'transparent' }
      : {};

  if (loading) {
    return (
      <div
        className={`flex h-screen items-center justify-center select-none ${bgClass}`}
        style={{ ...transparentStyle, opacity, margin: 0, padding: 0 }}
      >
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div
      className={`flex h-screen flex-col select-none ${bgClass}`}
      style={{ ...transparentStyle, opacity, margin: 0, padding: 0 }}
      onContextMenu={handleContextMenu}
    >
      {/* 右键菜单 */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 min-w-32 rounded-lg border border-default bg-content1 p-1 shadow-lg"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            onClick={handleToggleTotalAssets}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-default-100"
          >
            <span className={`w-4 ${showTotalAssets ? 'text-primary' : 'text-transparent'}`}>
              ✓
            </span>
            显示总资产
          </button>
          <button
            onClick={handleToggleTotalProfit}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-default-100"
          >
            <span className={`w-4 ${showTotalProfit ? 'text-primary' : 'text-transparent'}`}>
              ✓
            </span>
            显示总收益
          </button>
        </div>
      )}

      {/* 自定义标题栏 */}
      <div
        data-tauri-drag-region
        className="flex h-10 items-center justify-between border-b border-default/30 px-3"
      >
        <div className="flex items-center gap-2" data-tauri-drag-region>
          <span className="text-sm font-medium">持仓</span>
          {lastUpdateTime && (
            <span className="text-xs text-default-400">
              {lastUpdateTime.toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          )}
        </div>
        <button
          onClick={handleClose}
          className="flex h-6 w-6 items-center justify-center rounded-md text-default-500 hover:bg-default-100 hover:text-default-900"
        >
          ✕
        </button>
      </div>

      {/* 内容区域 */}
      <div className="flex-1 overflow-auto p-3">
        {/* 概览卡片 */}
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-content1 p-2">
            <p className="text-xs text-default-500">总资产</p>
            <p className="mt-0.5 text-sm font-bold">
              {showTotalAssets ? formatCurrency(totalAssets) : '****'}
            </p>
          </div>
          <div className="rounded-lg bg-content1 p-2">
            <p className="text-xs text-default-500">总收益</p>
            <p className={`mt-0.5 text-sm font-bold ${getProfitColor(totalProfit)}`}>
              {showTotalProfit ? formatCurrency(totalProfit) : '****'}
            </p>
          </div>
        </div>

        {/* 预估当日盈亏 */}
        <div className="mb-3 rounded-lg bg-content1 p-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-default-500">预估今日盈亏</span>
            <span className={`text-sm font-bold ${getProfitColor(todayEstimateProfit)}`}>
              {todayEstimateProfit >= 0 ? '+' : ''}
              {formatCurrency(todayEstimateProfit)}
            </span>
          </div>
        </div>

        {/* 大盘指数 */}
        {marketIndices.length > 0 && (
          <div className="mb-3 rounded-lg bg-content1 p-2">
            <div className="flex items-center justify-between">
              {marketIndices.map((index) => (
                <div key={index.code} className="flex flex-col items-center">
                  <span className="text-[10px] text-default-500">{index.name}</span>
                  <span className="text-xs font-medium">
                    {index.current != null ? index.current.toFixed(2) : '-'}
                  </span>
                  <span className={`text-[10px] ${getProfitColor(index.changePercent ?? 0)}`}>
                    {(index.changePercent ?? 0) >= 0 ? '+' : ''}
                    {index.changePercent != null ? index.changePercent.toFixed(2) : '-'}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 持仓列表 */}
        <div className="space-y-2">
          {positions.length === 0 ? (
            <EmptyState message="暂无持仓数据" />
          ) : (
            positions.map((item) => {
              const profit = item.position.profit_loss || 0;
              const rate = item.position.profit_rate || 0;
              const estimateNav = parseEstimateNav(realtimeData[item.fund.code]?.gsz);
              const estimateChange = parseEstimateChange(realtimeData[item.fund.code]?.gszzl);

              // 获取今天的日期
              const today = new Date().toISOString().split('T')[0];
              const isNavToday = item.fund.nav_date === today;

              // 计算该基金的预估当日盈亏
              // 如果确认净值已经是今天的，则不计算预估盈亏
              const fundTodayProfit =
                !isNavToday && estimateNav !== null && item.fund.nav !== null
                  ? (estimateNav - item.fund.nav) * item.position.total_shares
                  : null;

              return (
                <div key={item.position.id} className="rounded-lg bg-content1 p-2">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{item.fund.name}</p>
                      <p className="text-xs text-default-500">{item.fund.code}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-bold ${getProfitColor(profit)}`}>
                        {formatCurrency(profit)}
                      </p>
                      <p className={`text-xs ${getProfitColor(rate)}`}>
                        {rate >= 0 ? '+' : ''}
                        {rate.toFixed(2)}%
                      </p>
                    </div>
                  </div>

                  {/* 净值信息 */}
                  <div className="mt-1 grid grid-cols-3 gap-1 border-t border-default/20 pt-1 text-xs">
                    <div>
                      <span className="text-default-500">确认净值</span>
                      <p className="font-medium">
                        {item.fund.nav?.toFixed(4) || '-'}
                        {item.fund.nav_date && (
                          <span className="ml-1 text-default-400">
                            ({item.fund.nav_date.slice(5)})
                          </span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-default-500">估算净值</span>
                      <div className="flex items-center gap-1">
                        <p className={`font-medium ${getProfitColor(estimateChange)}`}>
                          {estimateNav?.toFixed(4) || '-'}
                        </p>
                        {estimateChange !== null && (
                          <span className={`text-xs ${getProfitColor(estimateChange)}`}>
                            ({estimateChange >= 0 ? '+' : ''}
                            {estimateChange.toFixed(2)}%)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-default-500">今日预估</span>
                      <p className={`font-medium ${getProfitColor(fundTodayProfit)}`}>
                        {fundTodayProfit !== null
                          ? `${fundTodayProfit >= 0 ? '+' : ''}${formatCurrency(fundTodayProfit)}`
                          : '-'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
