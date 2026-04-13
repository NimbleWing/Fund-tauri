import { useState, useCallback, useRef } from 'react';

import { fundApi, type FundRealtime } from '@/api';

const CACHE_DURATION_MS = 60 * 1000; // 1分钟缓存

interface CacheEntry {
  data: FundRealtime;
  timestamp: number;
}

/**
 * 实时估值数据 Hook
 * 支持请求去重和本地缓存
 */
export function useRealtimeData() {
  const [realtimeData, setRealtimeData] = useState<Record<string, FundRealtime>>({});
  const [loading, setLoading] = useState(false);
  const cacheRef = useRef<Record<string, CacheEntry>>({});
  const pendingRequestsRef = useRef<Set<string>>(new Set());

  /**
   * 检查缓存是否有效
   */
  const isCacheValid = useCallback((code: string): boolean => {
    const entry = cacheRef.current[code];
    if (!entry) return false;
    return Date.now() - entry.timestamp < CACHE_DURATION_MS;
  }, []);

  /**
   * 获取缓存数据
   */
  const getCachedData = useCallback((code: string): FundRealtime | null => {
    const entry = cacheRef.current[code];
    return entry?.data ?? null;
  }, []);

  /**
   * 批量获取实时估值数据（带缓存和去重）
   * @param codes 基金代码列表
   */
  const fetchRealtimeData = useCallback(
    async (codes: string[]) => {
      if (codes.length === 0) return;

      // 过滤出需要请求的代码（未缓存或缓存过期）
      const codesToFetch = codes.filter((code) => {
        // 如果正在请求中，跳过
        if (pendingRequestsRef.current.has(code)) {
          return false;
        }
        // 如果缓存有效，跳过
        if (isCacheValid(code)) {
          return false;
        }
        return true;
      });

      // 如果所有数据都已缓存，直接使用缓存
      if (codesToFetch.length === 0) {
        const cachedMap: Record<string, FundRealtime> = {};
        for (const code of codes) {
          const cached = getCachedData(code);
          if (cached) {
            cachedMap[code] = cached;
          }
        }
        setRealtimeData((prev) => ({ ...prev, ...cachedMap }));
        return;
      }

      // 标记请求中的代码
      for (const code of codesToFetch) {
        pendingRequestsRef.current.add(code);
      }

      setLoading(true);
      try {
        const results = await Promise.allSettled(
          codesToFetch.map(async (code) => {
            const data = await fundApi.getFundRealtime(code);
            return { code, data };
          })
        );

        const realtimeMap: Record<string, FundRealtime> = {};
        results.forEach((result) => {
          if (result.status === 'fulfilled') {
            const { code, data } = result.value;
            realtimeMap[code] = data;
            // 更新缓存
            cacheRef.current[code] = {
              data,
              timestamp: Date.now(),
            };
          }
        });

        // 合并缓存的数据
        for (const code of codes) {
          if (!realtimeMap[code]) {
            const cached = getCachedData(code);
            if (cached) {
              realtimeMap[code] = cached;
            }
          }
        }

        setRealtimeData((prev) => ({ ...prev, ...realtimeMap }));
      } catch (error) {
        console.error('Failed to fetch realtime data:', error);
      } finally {
        // 清除请求中标记
        for (const code of codesToFetch) {
          pendingRequestsRef.current.delete(code);
        }
        setLoading(false);
      }
    },
    [isCacheValid, getCachedData]
  );

  /**
   * 从持仓列表中提取基金代码并获取实时数据
   * @param items 包含 fund.code 的对象数组
   */
  const fetchRealtimeByPositions = useCallback(
    async <T extends { fund: { code: string } }>(items: T[]) => {
      const codes = [...new Set(items.map((item) => item.fund.code))];
      await fetchRealtimeData(codes);
    },
    [fetchRealtimeData]
  );

  /**
   * 清除实时数据
   */
  const clearRealtimeData = useCallback(() => {
    setRealtimeData({});
    cacheRef.current = {};
    pendingRequestsRef.current.clear();
  }, []);

  return {
    realtimeData,
    loading,
    fetchRealtimeData,
    fetchRealtimeByPositions,
    clearRealtimeData,
  };
}
