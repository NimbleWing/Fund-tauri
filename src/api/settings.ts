import { invoke } from '@tauri-apps/api/core';

export type BackgroundStyle = 'transparent' | 'glass' | 'solid';

export interface AppSettings {
  float_opacity: number;
  float_always_on_top: boolean;
  float_background_style: BackgroundStyle;
  position_shortcut: string;
  float_show_total_assets: boolean;
  float_show_total_profit: boolean;
}

export interface SelfCheckResult {
  watchlist_synced: number;
  nav_history_synced: number;
  estimate_nav_synced: number;
  message: string;
}

export interface NonTradingDay {
  id: number;
  date: string;
  description: string | null;
}

export const settingsApi = {
  getSettings: (): Promise<AppSettings> => invoke('get_settings'),

  setSetting: (key: string, value: string): Promise<void> => invoke('set_setting', { key, value }),

  updatePositionShortcut: (shortcut: string): Promise<void> =>
    invoke('update_position_shortcut', { shortcut }),

  triggerSelfCheck: (): Promise<SelfCheckResult> => invoke('trigger_self_check'),

  getNonTradingDays: (year: number): Promise<NonTradingDay[]> =>
    invoke('get_non_trading_days', { year }),

  addNonTradingDays: (dates: string[], description: string): Promise<number> =>
    invoke('add_non_trading_days', { dates, description }),

  removeNonTradingDays: (date: string): Promise<void> =>
    invoke('remove_non_trading_days', { date }),
};
