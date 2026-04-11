import { useUpdaterStore } from '@/stores/updater';

export function UpdateModal() {
  const { status, info, downloadAndInstall, closeModal } = useUpdaterStore();

  const isOpen = status !== 'idle';

  const handleDownload = async () => {
    try {
      await downloadAndInstall();
    } catch (e) {
      console.error(e);
    }
  };

  const handleRestart = async () => {
    try {
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (e) {
      console.error(e);
    }
  };

  if (!isOpen) return null;

  const title =
    status === 'checking'
      ? '检查更新中...'
      : status === 'available'
        ? '发现新版本'
        : status === 'downloading'
          ? '正在下载更新'
          : status === 'downloaded'
            ? '更新已就绪'
            : '更新失败';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-lg bg-content1 p-6 shadow-lg">
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>

        <div className="mb-6">
          {status === 'available' && info && (
            <div className="py-2">
              <p className="text-sm text-default-600">
                新版本: <span className="font-semibold">{info.version}</span>
              </p>
              <p className="text-sm text-default-500">当前版本: {info.currentVersion}</p>
              {info.notes && <p className="mt-2 text-sm text-default-600">{info.notes}</p>}
            </div>
          )}
          {status === 'downloading' && <p className="text-sm text-default-600">正在下载更新...</p>}
          {status === 'downloaded' && (
            <p className="text-sm text-default-600">更新已下载完成，需要重启应用以完成安装。</p>
          )}
          {status === 'error' && (
            <p className="text-sm text-danger">更新过程中出现错误，请重试。</p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          {status === 'available' && (
            <>
              <button
                type="button"
                className="rounded px-4 py-2 text-sm hover:bg-default-100"
                onClick={closeModal}
              >
                稍后再说
              </button>
              <button
                type="button"
                className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
                onClick={handleDownload}
              >
                下载并安装
              </button>
            </>
          )}
          {status === 'downloaded' && (
            <>
              <button
                type="button"
                className="rounded px-4 py-2 text-sm hover:bg-default-100"
                onClick={closeModal}
              >
                稍后重启
              </button>
              <button
                type="button"
                className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
                onClick={handleRestart}
              >
                立即重启
              </button>
            </>
          )}
          {status === 'checking' && (
            <button
              type="button"
              className="rounded px-4 py-2 text-sm hover:bg-default-100 disabled:opacity-50"
              onClick={closeModal}
              disabled
            >
              取消
            </button>
          )}
          {(status === 'error' || status === 'downloading') && (
            <button
              type="button"
              className="rounded px-4 py-2 text-sm hover:bg-default-100"
              onClick={closeModal}
            >
              关闭
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
