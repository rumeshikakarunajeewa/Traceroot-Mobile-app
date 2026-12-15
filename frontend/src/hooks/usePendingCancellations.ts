// src/hooks/usePendingCancellations.ts
// Live count of buy-back cancellation requests waiting for admin review.

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { cancellationService } from '../services/cancellation.service';

export function usePendingCancellations(): number | undefined {
  const [count, setCount] = useState<number | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const load = async () => {
      const n = await cancellationService.adminPendingCount();
      if (active) setCount(n);
    };

    const initial = setTimeout(load, 0);
    const unsubscribe = cancellationService.subscribe(() => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(load, 500);
    });
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 60_000);
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void load();
    });

    return () => {
      active = false;
      clearTimeout(initial);
      if (debounce) clearTimeout(debounce);
      clearInterval(poll);
      unsubscribe();
      appState.remove();
    };
  }, []);

  return count;
}
