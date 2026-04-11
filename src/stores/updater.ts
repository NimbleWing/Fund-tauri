import { create } from 'zustand';

import { checkForUpdates, downloadUpdate, UpdateInfo } from '@/api/updater';
import { showSuccess } from '@/utils/toast';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error';

interface UpdaterStore {
  status: UpdateStatus;
  info: UpdateInfo | null;
  checkUpdates: () => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  closeModal: () => void;
}

export const useUpdaterStore = create<UpdaterStore>((set) => ({
  status: 'idle',
  info: null,

  checkUpdates: async () => {
    set({ status: 'checking', info: null });
    try {
      const info = await checkForUpdates();
      if (info) {
        set({ status: 'available', info });
      } else {
        set({ status: 'idle', info: null });
        showSuccess('当前已是最新版本');
      }
    } catch {
      set({ status: 'error', info: null });
    }
  },

  downloadAndInstall: async () => {
    set({ status: 'downloading' });
    try {
      console.log('Starting download...');
      await downloadUpdate();
      console.log('Download complete');
      set({ status: 'downloaded' });
    } catch (e: unknown) {
      console.error('Download error:', e);
      const msg = e instanceof Error ? e.message : String(e);
      set({ status: 'error', info: null });
      alert('下载失败: ' + msg);
    }
  },

  closeModal: () => {
    set({ status: 'idle', info: null });
  },
}));
