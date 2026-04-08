import { useEffect, useRef } from 'react';

import { useAuthStore } from '@/stores/auth';

const INACTIVITY_TIMEOUT = 5 * 60 * 1000;

export function useInactivityTimer() {
  const timerRef = useRef<number | null>(null);
  const { lock, authEnabled, isLocked } = useAuthStore();

  const resetTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    if (authEnabled && !isLocked) {
      timerRef.current = window.setTimeout(() => {
        lock();
      }, INACTIVITY_TIMEOUT);
    }
  };

  useEffect(() => {
    if (!authEnabled || isLocked) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];

    const handleActivity = () => {
      resetTimer();
    };

    events.forEach((event) => {
      document.addEventListener(event, handleActivity);
    });

    resetTimer();

    return () => {
      events.forEach((event) => {
        document.removeEventListener(event, handleActivity);
      });
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [authEnabled, isLocked]);
}
