'use client';

import { useEffect, useState } from 'react';

/**
 * Reads the single-use token from the URL fragment and then removes it from the address bar and
 * history. `undefined` while loading, `null` when there is none.
 */
export function useFragmentToken(): string | null | undefined {
  const [token, setToken] = useState<string | null>();
  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (found) window.history.replaceState(window.history.state, '', window.location.pathname);
      // A second run (strict mode) sees the cleaned URL and must keep the first result.
      setToken((current) => found ?? current ?? null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return token;
}
