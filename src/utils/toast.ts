import { toast } from '@heroui/react';

/**
 * 显示成功通知
 */
export function showSuccess(message: string, description?: string) {
  toast.success(message, { description });
}

/**
 * 显示错误通知
 */
export function showError(message: string, description?: string) {
  toast.danger(message, { description });
}

/**
 * 显示信息通知
 */
export function showInfo(message: string, description?: string) {
  toast.info(message, { description });
}

/**
 * 显示警告通知
 */
export function showWarning(message: string, description?: string) {
  toast.warning(message, { description });
}

/**
 * 显示默认通知
 */
export function showToast(message: string, description?: string) {
  toast(message, { description });
}
