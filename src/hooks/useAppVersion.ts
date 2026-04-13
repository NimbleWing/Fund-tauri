import { useState, useEffect } from 'react';

import { getAppVersion } from '@/api/version';

export function useAppVersion() {
  const [version, setVersion] = useState('0.0.0');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAppVersion()
      .then(setVersion)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return { version, loading };
}
