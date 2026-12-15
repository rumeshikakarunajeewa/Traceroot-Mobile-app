// src/hooks/useAdminMembers.ts
// Live member list for the Admin Users screen, plus per-member history.
// Loads via RPC, then refetches whenever Supabase Realtime reports a change on
// a table that can affect members or their history.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  adminService,
  AdminMembersResult,
  AdminUserDetails,
  AdminUserHistoryEvent,
} from '../services/admin.service';
import { UserRole } from '../types/auth.types';

const REFETCH_DEBOUNCE_MS = 800;
const SEARCH_DEBOUNCE_MS = 300;

export function useAdminMembers(role: UserRole | 'all', search: string) {
  const [data, setData] = useState<AdminMembersResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bumped after each realtime burst so open history panels refetch too. */
  const [changeVersion, setChangeVersion] = useState(0);

  const mounted = useRef(true);
  const filters = useRef({ role, search });
  const requestId = useRef(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    // Only the newest request may write state, so stale filter results are dropped.
    const id = ++requestId.current;
    try {
      const result = await adminService.getMembers(filters.current);
      if (mounted.current && id === requestId.current) {
        setData(result);
        setError(null);
      }
    } catch (err: any) {
      console.warn('[useAdminMembers] load failed:', err);
      if (mounted.current && id === requestId.current) {
        setError(err?.message || 'Failed to load members');
      }
    } finally {
      if (mounted.current && id === requestId.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  // Refetch when the role filter changes (now) or the search text changes (debounced).
  useEffect(() => {
    const immediate = filters.current.role !== role || requestId.current === 0;
    filters.current = { role, search };
    const timer = setTimeout(load, immediate ? 0 : SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [role, search, load]);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    setChangeVersion((v) => v + 1);
    load();
  }, [load]);

  useEffect(() => {
    mounted.current = true;

    const onChange = () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(() => {
        setChangeVersion((v) => v + 1);
        load();
      }, REFETCH_DEBOUNCE_MS);
    };

    const unsubscribe = adminService.subscribeToMemberChanges(onChange, setIsLive);

    // Realtime events are missed while backgrounded; catch up on return.
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setChangeVersion((v) => v + 1);
        load();
      }
    });

    return () => {
      mounted.current = false;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      unsubscribe();
      appStateSub.remove();
    };
  }, [load]);

  return { data, isLoading, isRefreshing, isLive, error, refresh, changeVersion };
}

/**
 * One member's history. Fetches when `userId` is set and again whenever
 * `changeVersion` moves (a realtime change or pull-to-refresh).
 */
export function useUserHistory(userId: string | null, changeVersion: number) {
  const [events, setEvents] = useState<AdminUserHistoryEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const id = ++requestId.current;
    let cancelled = false;

    adminService
      .getUserHistory(userId)
      .then((result) => {
        if (!cancelled && id === requestId.current) {
          setEvents(result);
          setError(null);
        }
      })
      .catch((err: any) => {
        console.warn('[useUserHistory] load failed:', err);
        if (!cancelled && id === requestId.current) {
          setError(err?.message || 'Failed to load history');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId, changeVersion]);

  return { events, error };
}

/**
 * All stored details for one member. Fetches when `userId` is set and again
 * whenever `changeVersion` moves (a realtime change or pull-to-refresh).
 * `details` is undefined while the first load is pending, null if the
 * member no longer exists.
 */
export function useUserDetails(userId: string | null, changeVersion: number) {
  const [details, setDetails] = useState<AdminUserDetails | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const id = ++requestId.current;
    let cancelled = false;

    adminService
      .getUserDetails(userId)
      .then((result) => {
        if (!cancelled && id === requestId.current) {
          setDetails(result);
          setError(null);
        }
      })
      .catch((err: any) => {
        console.warn('[useUserDetails] load failed:', err);
        if (!cancelled && id === requestId.current) {
          setError(err?.message || 'Failed to load details');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId, changeVersion]);

  return { details, error };
}
