import { useQuery } from '@tanstack/react-query';

import { settingsApi, type AppSettings } from '@/api';

export const SETTINGS_QUERY_KEY = ['settings'];

export function useSettings() {
  return useQuery<AppSettings>({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => settingsApi.getSettings(),
  });
}
