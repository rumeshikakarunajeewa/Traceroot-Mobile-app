// src/hooks/useAdminOverview.ts
// Live data for the Admin Overview screen: loads the snapshot once, then
// refetches whenever Supabase Realtime reports a change on a watched table.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { adminService, AdminOverviewSnapshot } from '../services/admin.service';

/** Bursts of changes (e.g. a batch of synced records) collapse into one refetch. */
const REFETCH_DEBOUNCE_MS = 800;
/** Safety-net polling: frequent while realtime is down, occasional while it is live. */
const POLL_OFFLINE_MS = 15_000;
const POLL_LIVE_MS = 60_000;

/** Milliseconds until the next local midnight (plus a small margin). */
function msUntilNextMidnight(): number {
  const next = new Date();
  next.setHours(24, 0, 1, 0);
  return Math.max(1000, next.getTime() - Date.now());
}

export function useAdminOverview() {
  const [data, setData] = useState<AdminOverviewSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mounted = useRef(true);
  const inFlight = useRef(false);
  const pending = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    // Never run two fetches at once; queue one more if changes arrive mid-fetch.
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    do {
      pending.current = false;
      try {
        const snapshot = await adminService.getOverviewSnapshot();
        if (mounted.current) {
          setData(snapshot);
          setError(null);
        }
      } catch (err: any) {
        console.warn('[useAdminOverview] load failed:', err);
        if (mounted.current) setError(err?.message || 'Failed to load overview');
      }
    } while (pending.current && mounted.current);
    inFlight.current = false;
    if (mounted.current) {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const scheduleRefetch = useCallback(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(load, REFETCH_DEBOUNCE_MS);
  }, [load]);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    load();
  }, [load]);

  useEffect(() => {
    mounted.current = true;
    // Initial fetch runs as a callback (not synchronously in the effect body).
    const initialLoad = setTimeout(load, 0);

    let hasConnectedBefore = false;
    const unsubscribe = adminService.subscribeToOverviewChanges(scheduleRefetch, (connected) => {
      setIsLive(connected);
      if (connected && hasConnectedBefore) scheduleRefetch();
      if (connected) hasConnectedBefore = true;
    });

    // Realtime events are missed while the app is backgrounded; catch up on return.
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });

    return () => {
      mounted.current = false;
      clearTimeout(initialLoad);
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      unsubscribe();
      appStateSub.remove();
    };
  }, [load, scheduleRefetch]);

  // Keep the Platform Activity counters fresh even if a realtime event is
  // missed or the channel is down.
  useEffect(() => {
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, isLive ? POLL_LIVE_MS : POLL_OFFLINE_MS);
    return () => clearInterval(interval);
  }, [isLive, load]);

  // "Records Today" starts from local midnight; refetch when the day rolls over.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => {
        load();
        arm();
      }, msUntilNextMidnight());
    };
    arm();
    return () => clearTimeout(timer);
  }, [load]);

  return { data, isLoading, isRefreshing, isLive, error, refresh };
}
