import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router-dom';

import { showError } from '@/utils/toast';

import type { UpdateInfo } from './api/updater';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { UpdateModal } from './components/UpdateModal';
import { LockScreen } from './features/auth';
import { router } from './router';
import { useAuthStore } from './stores/auth';
import { useUpdaterStore } from './stores/updater';

function App() {
  const [initialized, setInitialized] = useState(false);
  const { checkAuth, isLocked, authEnabled } = useAuthStore();
  useUpdaterStore();

  useEffect(() => {
    checkAuth().then(() => setInitialized(true));
  }, []);

  useEffect(() => {
    const unlisten = listen<UpdateInfo>('update-available', (event) => {
      const info = event.payload;
      useUpdaterStore.setState({
        status: 'available',
        info,
      });
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error('Unhandled promise rejection:', event.reason);
      showError('操作失败，请稍后重试');
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  if (!initialized) {
    return null;
  }

  if (authEnabled && isLocked) {
    return <LockScreen />;
  }

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
      <UpdateModal />
    </ErrorBoundary>
  );
}

export default App;
