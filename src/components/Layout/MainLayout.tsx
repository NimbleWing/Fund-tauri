import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';

import { settingsApi } from '@/api';
import { useAppStore } from '@/stores/app';

import { Header } from './Header';
import { Sidebar } from './Sidebar';

export function MainLayout() {
  const { mobileMenuOpen, setMobileMenuOpen } = useAppStore();
  const [showWarning, setShowWarning] = useState(false);

  useEffect(() => {
    const checkNonTradingDays = async () => {
      try {
        const currentYear = new Date().getFullYear();
        const days = await settingsApi.getNonTradingDays(currentYear);
        if (days.length === 0) {
          setShowWarning(true);
        }
      } catch (error) {
        console.error('Failed to check non-trading days:', error);
      }
    };

    checkNonTradingDays();
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* 全局警告提示 */}
      {showWarning && (
        <div className="fixed top-0 left-0 right-0 z-50 flex justify-center bg-warning/90 backdrop-blur-sm">
          <div className="flex items-center gap-2 px-4 py-2 text-sm text-warning-foreground">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <span>{new Date().getFullYear()}年休市日期未设置，请在设置中添加</span>
            <button
              onClick={() => setShowWarning(false)}
              className="ml-2 rounded-full p-0.5 hover:bg-warning-foreground/10"
            >
              <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* 移动端遮罩 */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* 侧边栏 */}
      <Sidebar />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header />

        <main className={`flex-1 overflow-auto p-3 sm:p-4 ${showWarning ? 'pt-12' : ''}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
