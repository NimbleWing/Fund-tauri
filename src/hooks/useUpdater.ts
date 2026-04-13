import { useCallback, useState } from 'react';

import { checkForUpdates, downloadUpdate, UpdateInfo } from '@/api/updater';
import { showSuccess, showError } from '@/utils/toast';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error';

interface UpdaterState {
  status: UpdateStatus;
  info: UpdateInfo | null;
}

export function useUpdater() {
  const [state, setState] = useState<UpdaterState>({
    status: 'idle',
    info: null,
  });

  const checkUpdates = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'checking' }));
    try {
      const info = await checkForUpdates();
      if (info) {
        setState({ status: 'available', info });
      } else {
        setState((prev) => ({ ...prev, status: 'idle' }));
        showSuccess('已是最新版本');
      }
    } catch (e) {
      setState({ status: 'error', info: null });
      showError(`检查更新失败: ${e}`);
    }
  }, []);

  const downloadAndInstall = useCallback(async () => {
    try {
      setState((prev) => ({ ...prev, status: 'downloading' }));
      await downloadUpdate();
      setState((prev) => ({ ...prev, status: 'downloaded' }));
    } catch (e) {
      setState({ status: 'error', info: null });
      showError(`下载失败: ${e}`);
    }
  }, []);

  const closeModal = useCallback(() => {
    setState({ status: 'idle', info: null });
  }, []);

  return { ...state, checkUpdates, downloadAndInstall, closeModal };
}
