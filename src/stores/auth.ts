import { create } from 'zustand';

import { authApi } from '@/api/auth';

interface AuthState {
  isLocked: boolean;
  authEnabled: boolean;
  isLoading: boolean;
  error: string | null;
  checkAuth: () => Promise<void>;
  unlock: (password: string) => Promise<boolean>;
  lock: () => void;
  enableAuth: (password: string) => Promise<void>;
  disableAuth: (password: string) => Promise<boolean>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isLocked: true,
  authEnabled: false,
  isLoading: false,
  error: null,

  checkAuth: async () => {
    set({ isLoading: true, error: null });
    try {
      const hasPassword = await authApi.hasPassword();
      set({ authEnabled: hasPassword, isLocked: hasPassword, isLoading: false });
    } catch (e) {
      set({ isLoading: false, error: String(e) });
    }
  },

  unlock: async (password: string) => {
    set({ isLoading: true, error: null });
    try {
      const valid = await authApi.verifyPassword(password);
      if (valid) {
        set({ isLocked: false, isLoading: false });
        return true;
      } else {
        set({ error: '密码错误', isLoading: false });
        return false;
      }
    } catch (e) {
      set({ error: String(e), isLoading: false });
      return false;
    }
  },

  lock: () => {
    set({ isLocked: true });
  },

  enableAuth: async (password: string) => {
    set({ isLoading: true, error: null });
    try {
      await authApi.setPassword(password);
      set({ authEnabled: true, isLoading: false });
    } catch (e) {
      set({ error: String(e), isLoading: false });
      throw e;
    }
  },

  disableAuth: async (password: string) => {
    set({ isLoading: true, error: null });
    try {
      const valid = await authApi.verifyPassword(password);
      if (valid) {
        await authApi.removePassword();
        set({ authEnabled: false, isLocked: false, isLoading: false });
        return true;
      } else {
        set({ error: '密码错误', isLoading: false });
        return false;
      }
    } catch (e) {
      set({ error: String(e), isLoading: false });
      return false;
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));
