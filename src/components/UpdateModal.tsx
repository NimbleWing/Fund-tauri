import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';

import { useUpdaterStore } from '@/stores/updater';

export function UpdateModal() {
  const { status, info, downloadAndInstall, closeModal } = useUpdaterStore();
  const [downloadPercent, setDownloadPercent] = useState(0);

  useEffect(() => {
    const unlisten = listen<string>('download-progress', (event) => {
      const payload = event.payload;
      if (payload === 'started') {
        setDownloadPercent(0);
      } else if (payload === 'complete') {
        setDownloadPercent(100);
      } else if (payload.endsWith('%')) {
        const percent = parseInt(payload.replace('%', ''), 10);
        setDownloadPercent(percent);
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const isOpen = status !== 'idle';

  const handleDownload = async () => {
    try {
      await downloadAndInstall();
    } catch {
      console.error('Download failed');
    }
  };

  const handleRestart = async () => {
    try {
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch {
      console.error('Restart failed');
    }
  };

  if (!isOpen) return null;

  const getStatusIcon = () => {
    if (status === 'checking') return '⏳';
    if (status === 'available') return '🎉';
    if (status === 'downloading') return '⬇️';
    if (status === 'downloaded') return '✅';
    if (status === 'error') return '❌';
    return 'ℹ️';
  };

  const getStatusText = () => {
    if (status === 'checking') return '检查更新中...';
    if (status === 'available') return '发现新版本';
    if (status === 'downloading') return '正在下载更新';
    if (status === 'downloaded') return '更新已就绪';
    if (status === 'error') return '更新失败';
    return '';
  };

  const getStatusDesc = () => {
    if (status === 'available' && info) {
      return [
        { label: '新版本', value: info.version, highlight: true },
        { label: '当前版本', value: info.currentVersion, highlight: false },
      ];
    }
    if (status === 'downloading')
      return [{ label: '', value: `正在下载更新包... ${downloadPercent}%`, highlight: false }];
    if (status === 'downloaded')
      return [{ label: '', value: '更新已下载完成，需要重启应用以完成安装', highlight: false }];
    if (status === 'error')
      return [{ label: '', value: '检查更新时出错了，请稍后重试', highlight: false }];
    return [];
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.7)' }}
    >
      <div
        className="w-full max-w-xs rounded-2xl p-6"
        style={{
          backgroundColor: '#181825',
          border: '1px solid #313244',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div className="text-center mb-5">
          <div
            className="inline-flex items-center justify-center w-14 h-14 rounded-full mb-3"
            style={{
              backgroundColor:
                status === 'available'
                  ? 'rgba(34, 211, 238, 0.15)'
                  : status === 'error'
                    ? 'rgba(248, 113, 113, 0.15)'
                    : 'rgba(166, 227, 161, 0.15)',
            }}
          >
            <span className="text-2xl">{getStatusIcon()}</span>
          </div>
          <h2 className="text-lg font-semibold" style={{ color: '#cdd6f4' }}>
            {getStatusText()}
          </h2>
        </div>

        <div className="mb-5 space-y-2">
          {status === 'downloading' && downloadPercent > 0 && (
            <div className="mt-2">
              <div
                className="h-2 rounded-full overflow-hidden"
                style={{ backgroundColor: '#313244' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${downloadPercent}%`,
                    backgroundColor: '#22d3ee',
                  }}
                />
              </div>
            </div>
          )}
          {getStatusDesc().map((item, idx) => (
            <div key={idx} className="flex justify-between items-center text-sm">
              <span style={{ color: '#6c7086' }}>{item.label}</span>
              <span
                style={{
                  color: item.highlight ? '#22d3ee' : '#a6adc8',
                  fontWeight: item.highlight ? 600 : 400,
                }}
              >
                {item.value}
              </span>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          {status === 'available' && (
            <>
              <button
                type="button"
                className="flex-1 rounded-xl py-2.5 text-sm font-medium transition-all"
                style={{
                  backgroundColor: '#313244',
                  color: '#a6adc8',
                }}
                onClick={closeModal}
                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#45475a')}
                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#313244')}
              >
                稍后再说
              </button>
              <button
                type="button"
                className="flex-1 rounded-xl py-2.5 text-sm font-medium transition-all"
                style={{
                  backgroundColor: '#22d3ee',
                  color: '#1e1e2e',
                }}
                onClick={handleDownload}
                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#67e8f9')}
                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#22d3ee')}
              >
                下载更新
              </button>
            </>
          )}
          {status === 'downloaded' && (
            <>
              <button
                type="button"
                className="flex-1 rounded-xl py-2.5 text-sm font-medium transition-all"
                style={{
                  backgroundColor: '#313244',
                  color: '#a6adc8',
                }}
                onClick={closeModal}
              >
                稍后重启
              </button>
              <button
                type="button"
                className="flex-1 rounded-xl py-2.5 text-sm font-medium transition-all"
                style={{
                  backgroundColor: '#22d3ee',
                  color: '#1e1e2e',
                }}
                onClick={handleRestart}
              >
                立即重启
              </button>
            </>
          )}
          {status === 'checking' && (
            <button
              type="button"
              className="flex-1 rounded-xl py-2.5 text-sm"
              style={{ opacity: 0.5, color: '#6c7086' }}
              disabled
            >
              检查中...
            </button>
          )}
          {(status === 'error' || status === 'downloading') && (
            <button
              type="button"
              className="flex-1 rounded-xl py-2.5 text-sm font-medium transition-all"
              style={{
                backgroundColor: '#313244',
                color: '#a6adc8',
              }}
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
