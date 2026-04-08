import { useMutation } from '@tanstack/react-query';
import { useState, useCallback, useRef } from 'react';

import { fundApi, type FundListItem } from '@/api';
import { showError } from '@/utils/toast';

/**
 * 基金搜索 Hook
 * 统一管理搜索状态和逻辑
 */
export function useFundSearch() {
  const [keyword, setKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<FundListItem[]>([]);
  const [searching, setSearching] = useState(false);

  const searchMutation = useMutation({
    mutationFn: (kw: string) => fundApi.searchFunds(kw),
  });

  const searchMutationRef = useRef(searchMutation);
  searchMutationRef.current = searchMutation;

  const handleSearch = useCallback(async () => {
    if (!keyword.trim()) return;

    setSearching(true);
    try {
      const results = await searchMutationRef.current.mutateAsync(keyword);
      setSearchResults(results);
    } catch (error) {
      console.error('Search failed:', error);
      showError('搜索失败，请稍后重试');
    } finally {
      setSearching(false);
    }
  }, [keyword]);

  const clearSearch = useCallback(() => {
    setKeyword('');
    setSearchResults([]);
  }, []);

  return {
    keyword,
    setKeyword,
    searchResults,
    setSearchResults,
    searching,
    handleSearch,
    clearSearch,
  };
}
