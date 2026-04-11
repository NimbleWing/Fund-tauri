import { invoke } from '@tauri-apps/api/core';

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
  pubDate: string | null;
}

export async function checkForUpdates(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>('check_for_updates');
}

export async function downloadUpdate(): Promise<void> {
  return invoke('download_update');
}
