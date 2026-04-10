import { useState, useEffect } from 'react';

import { useAuthStore } from '@/stores/auth';

import { useInactivityTimer } from './useInactivityTimer';

export function LockScreen() {
  const [password, setPassword] = useState('');
  const { unlock, isLoading, error, clearError } = useAuthStore();

  useInactivityTimer();

  useEffect(() => {
    clearError();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    await unlock(password);
    setPassword('');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900">
      <div className="w-full max-w-md p-8 bg-gray-800/50 backdrop-blur-xl rounded-2xl border border-gray-700 shadow-2xl">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gray-700/50 flex items-center justify-center">
            <svg
              className="w-8 h-8 text-gray-300"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white">应用已锁定</h1>
          <p className="text-gray-400 mt-2">请输入密码解锁</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="space-y-2">
            <label className="block text-sm text-gray-300">密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入密码"
              disabled={isLoading}
              className={`w-full rounded-lg border bg-gray-700/30 px-4 py-3 text-white placeholder-gray-500 focus:border-primary focus:outline-none ${
                error ? 'border-danger' : 'border-gray-600'
              }`}
            />
            {error && <p className="text-sm text-danger">{error}</p>}
          </div>

          <button
            type="submit"
            className="w-full mt-6 rounded-lg bg-primary px-4 py-3 text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={!password || isLoading}
          >
            {isLoading ? '解锁中...' : '解锁'}
          </button>
        </form>
      </div>
    </div>
  );
}
