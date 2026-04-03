import { invoke } from '@tauri-apps/api/core';

import type { Fund } from '@/types/fund';

export interface Transaction {
  id: number;
  fund_id: number;
  type: string;
  amount: number;
  shares: number | null;
  nav: number;
  fee: number | null;
  date: string;
  note: string | null;
  created_at: string | null;
}

export interface TransactionInput {
  fund_id: number;
  type: string;
  amount: number;
  shares?: number;
  nav: number;
  fee?: number;
  date: string;
  note?: string;
}

export interface Position {
  id: number;
  fund_id: number;
  total_shares: number;
  cost_amount: number;
  current_value: number | null;
  profit_loss: number | null;
  profit_rate: number | null;
  updated_at: string | null;
}

export interface PositionWithFund {
  position: Position;
  fund: Fund;
}

export interface PortfolioSummary {
  total_assets: number;
  total_cost: number;
  total_profit_loss: number;
  total_profit_rate: number;
  fund_count: number;
  today_profit: number;
}

export interface PortfolioSnapshot {
  id: number;
  date: string;
  total_assets: number;
  total_cost: number;
  total_profit_loss: number;
  total_profit_rate: number;
  today_profit: number;
  created_at: string | null;
}

export interface DailyFundProfit {
  fund_id: number;
  fund_code: string;
  fund_name: string;
  nav: number | null;
  prev_nav: number | null;
  shares: number;
  profit: number;
  profit_rate: number | null;
}

export const transactionApi = {
  addTransaction: (input: TransactionInput): Promise<Transaction> =>
    invoke('add_transaction', { input }),

  getTransactions: (fundId?: number, type?: string): Promise<Transaction[]> =>
    invoke('get_transactions', { fundId, type }),

  updateTransaction: (id: number, input: TransactionInput): Promise<Transaction> =>
    invoke('update_transaction', { id, input }),

  deleteTransaction: (id: number): Promise<void> => invoke('delete_transaction', { id }),
};

export const positionApi = {
  getPositions: (): Promise<PositionWithFund[]> => invoke('get_positions'),

  getPortfolioSummary: (): Promise<PortfolioSummary> => invoke('get_portfolio_summary'),

  savePortfolioSnapshot: (): Promise<PortfolioSnapshot> => invoke('save_portfolio_snapshot'),

  getPortfolioHistory: (days?: number): Promise<PortfolioSnapshot[]> =>
    invoke('get_portfolio_history', { days }),

  getDailyProfitDetail: (date: string): Promise<DailyFundProfit[]> =>
    invoke('get_daily_profit_detail', { date }),

  recalculateTodayProfit: (): Promise<number> => invoke('recalculate_today_profit'),

  getLatestNavDate: (): Promise<string | null> => invoke('get_latest_nav_date'),
};
