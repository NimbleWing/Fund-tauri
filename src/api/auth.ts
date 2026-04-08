import { invoke } from '@tauri-apps/api/core';

export const authApi = {
  setPassword: (password: string) => invoke('set_password', { password }),

  verifyPassword: (password: string) => invoke<boolean>('verify_password', { password }),

  removePassword: () => invoke('remove_password'),

  hasPassword: () => invoke<boolean>('has_password'),
};
