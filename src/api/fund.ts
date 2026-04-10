import { invoke } from '@tauri-apps/api/core';

export interface Fund {
  id: number;
  code: string;
  name: string;
  type: string | null;
  company: string | null;
  manager: string | null;
  nav: number | null;
  acc_nav: number | null;
  nav_date: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface FundListItem {
  code: string;
  abbreviation: string;
  name: string;
  type: string;
  pinyin: string;
}

export interface FundRealtime {
  fundcode: string;
  name: string;
  jzrq: string;
  dwjz: string;
  gsz: string;
  gszzl: string;
  gztime: string;
}

export interface NavRecord {
  date: string;
  nav: number | null;
  acc_nav: number | null;
  growth_rate: number | null;
  estimate_nav: number | null;
  estimate_growth_rate: number | null;
  estimate_time: string | null;
}

export interface FundInput {
  code: string;
  name: string;
  type?: string;
  company?: string;
  manager?: string;
}

export interface FundRankItem {
  code: string;
  name: string;
  nav: number | null;
  acc_nav: number | null;
  nav_date: string | null;
  day_growth: number | null;
  week_growth: number | null;
  month_growth: number | null;
  year_growth: number | null;
}

export const fundApi = {
  searchFunds: (keyword: string): Promise<FundListItem[]> => invoke('search_funds', { keyword }),

  getFundRealtime: (code: string): Promise<FundRealtime> => invoke('get_fund_realtime', { code }),

  getNavHistory: (code: string, page?: number, perPage?: number): Promise<NavRecord[]> =>
    invoke('get_nav_history', { code, page, per_page: perPage }),

  getNavByDate: (code: string, date: string): Promise<number | null> =>
    invoke('get_nav_by_date', { code, date }),

  addFund: (input: FundInput): Promise<Fund> => invoke('add_fund', { input }),

  getLocalFunds: (): Promise<Fund[]> => invoke('get_local_funds'),

  getFundByCode: (code: string): Promise<Fund | null> => invoke('get_fund_by_code', { code }),

  updateFundNav: (code: string): Promise<Fund> => invoke('update_fund_nav', { code }),

  getFundRank: (
    fundType: string,
    sortColumn?: string,
    sortOrder?: string,
    page?: number,
    pageSize?: number
  ): Promise<FundRankItem[]> =>
    invoke('get_fund_rank', {
      fundType,
      sortColumn,
      sortOrder,
      page,
      pageSize,
    }),
};
