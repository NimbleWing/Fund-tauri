import { Spinner } from '@heroui/react';
import { useEffect, useState } from 'react';

import { positionApi, type DailyFundProfit, type PortfolioSnapshot } from '@/api';
import { formatCurrency, formatPercent, getProfitColor } from '@/utils/formatters';
import { showError } from '@/utils/toast';

interface ProfitDetailProps {
  date: string;
  snapshot?: PortfolioSnapshot;
}

export function ProfitDetail({ date, snapshot }: ProfitDetailProps) {
  const [details, setDetails] = useState<DailyFundProfit[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDetails = async () => {
      setLoading(true);
      try {
        const data = await positionApi.getDailyProfitDetail(date);
        setDetails(data);
      } catch (error) {
        console.error('Failed to fetch daily profit detail:', error);
        showError('加载收益明细失败');
      } finally {
        setLoading(false);
      }
    };
    fetchDetails();
  }, [date]);

  if (loading) {
    return (
      <div className="flex h-32 items-center justify-center">
        <Spinner size="md" />
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-default bg-content1">
      <div className="flex items-center justify-between border-b border-default px-6 py-4">
        <h3 className="text-lg font-semibold">{date} 收益明细</h3>
        {snapshot && (
          <span className={`text-xl font-bold ${getProfitColor(snapshot.today_profit)}`}>
            {snapshot.today_profit >= 0 ? '+' : ''}
            {formatCurrency(snapshot.today_profit)}
          </span>
        )}
      </div>

      {details.length === 0 ? (
        <div className="flex h-32 items-center justify-center text-default-500">暂无收益数据</div>
      ) : (
        <div className="divide-y divide-default">
          {details.map((item) => (
            <div key={item.fund_id} className="flex items-center justify-between px-6 py-3">
              <div>
                <p className="font-medium">{item.fund_name}</p>
                <p className="text-sm text-default-500">{item.fund_code}</p>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-right">
                  <p className="text-sm text-default-500">净值</p>
                  <p className="font-medium">
                    {item.nav?.toFixed(4) || '-'}
                    {item.prev_nav && (
                      <span className="ml-1 text-xs text-default-400">
                        (前日: {item.prev_nav.toFixed(4)})
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-default-500">持有份额</p>
                  <p className="font-medium">{item.shares.toFixed(2)}</p>
                </div>
                <div className="min-w-[100px] text-right">
                  <p className="text-sm text-default-500">收益</p>
                  <p className={`font-medium ${getProfitColor(item.profit)}`}>
                    {formatCurrency(item.profit)}
                  </p>
                </div>
                <div className="min-w-[80px] text-right">
                  <p className="text-sm text-default-500">收益率</p>
                  <p className={`font-medium ${getProfitColor(item.profit_rate ?? 0)}`}>
                    {formatPercent(item.profit_rate)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
