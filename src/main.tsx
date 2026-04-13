import { Toast } from '@heroui/react';
import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App';

import './index.css';
import { QueryProvider } from './providers/QueryProvider';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <QueryProvider>
      <Toast.Provider />
      <App />
    </QueryProvider>
  </React.StrictMode>
);
