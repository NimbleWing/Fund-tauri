import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { transactionApi, fundApi, type TransactionInput } from '@/api';
import { showSuccess, showError } from '@/utils/toast';

import { PORTFOLIO_SUMMARY_QUERY_KEY, PORTFOLIO_HISTORY_QUERY_KEY } from './usePortfolioHistory';
import { POSITIONS_QUERY_KEY } from './usePositions';

export const TRANSACTIONS_QUERY_KEY = ['transactions'];
export const LOCAL_FUNDS_QUERY_KEY = ['localFunds'];

export function useTransactions(fundId?: number, type?: string) {
  return useQuery({
    queryKey: [...TRANSACTIONS_QUERY_KEY, fundId, type],
    queryFn: () => transactionApi.getTransactions(fundId, type),
  });
}

export function useLocalFunds() {
  return useQuery({
    queryKey: LOCAL_FUNDS_QUERY_KEY,
    queryFn: () => fundApi.getLocalFunds(),
  });
}

export function useAddTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TransactionInput) => transactionApi.addTransaction(input),
    onSuccess: () => {
      showSuccess('交易记录已添加');
      queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POSITIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_SUMMARY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_HISTORY_QUERY_KEY });
    },
    onError: () => {
      showError('提交失败，请稍后重试');
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: TransactionInput }) =>
      transactionApi.updateTransaction(id, input),
    onSuccess: () => {
      showSuccess('交易记录已更新');
      queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POSITIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_SUMMARY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_HISTORY_QUERY_KEY });
    },
    onError: () => {
      showError('提交失败，请稍后重试');
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => transactionApi.deleteTransaction(id),
    onSuccess: () => {
      showSuccess('交易记录已删除');
      queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POSITIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_SUMMARY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PORTFOLIO_HISTORY_QUERY_KEY });
    },
    onError: () => {
      showError('删除失败，请稍后重试');
    },
  });
}
