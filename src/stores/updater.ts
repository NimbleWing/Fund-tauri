import { create } from 'zustand';

import { checkForUpdates, downloadUpdate, UpdateInfo } from '@/api/updater';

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
      }
    } catch {
      set({ status: 'error', info: null });
    }
  },

  downloadAndInstall: async () => {
    set({ status: 'downloading' });
    try {
      await downloadUpdate();
      set({ status: 'downloaded' });
    } catch {
      set({ status: 'error', info: null });
    }
  },

  closeModal: () => {
    set({ status: 'idle', info: null });
  },
}));
