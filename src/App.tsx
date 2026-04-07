import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';

import { showError } from '@/utils/toast';

import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { router } from './router';

function App() {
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

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  );
}

export default App;
