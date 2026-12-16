// src/hooks/useAdminReports.ts
// Live data for the Admin Reports screen: loads the report for the selected
// period, then refetches on Supabase Realtime changes, on a safety-net poll,
// and when the app returns to the foreground.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { adminReportsService, AdminReportData, ReportPeriod } from '../services/adminReports.service';

const REFETCH_DEBOUNCE_MS = 800;
const POLL_OFFLINE_MS = 15_000;
const POLL_LIVE_MS = 60_000;

export function useAdminReports(period: ReportPeriod) {
  const [data, setData] = useState<AdminReportData | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [errorState, setErrorState] = useState<{ period: ReportPeriod; message: string } | null>(null);

  const mounted = useRef(true);
  const periodRef = useRef(period);
  const inFlight = useRef(false);
  const pending = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    do {
      pending.current = false;
      const requested = periodRef.current;
      try {
        const report = await adminReportsService.getReport(requested);
        // Drop results for a period the admin has already switched away from.
        if (mounted.current && requested === periodRef.current) {
          setData(report);
          setErrorState(null);
        } else if (requested !== periodRef.current) {
          pending.current = true;
        }
      } catch (err: any) {
        console.warn('[useAdminReports] load failed:', err);
        if (mounted.current && requested === periodRef.current) {
          setErrorState({ period: requested, message: err?.message || 'Failed to load report' });
        }
      }
    } while (pending.current && mounted.current);
    inFlight.current = false;
    if (mounted.current) {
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

  // Reload whenever the period changes.
  useEffect(() => {
    periodRef.current = period;
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [period, load]);

  // Realtime subscription + foreground catch-up.
  useEffect(() => {
    mounted.current = true;
    let hasConnectedBefore = false;
    const unsubscribe = adminReportsService.subscribeToReportChanges(scheduleRefetch, (connected) => {
      setIsLive(connected);
      if (connected && hasConnectedBefore) scheduleRefetch();
      if (connected) hasConnectedBefore = true;
    });
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      mounted.current = false;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      unsubscribe();
      appStateSub.remove();
    };
  }, [load, scheduleRefetch]);

  // Safety-net polling (also rolls the periods over at day/week/month boundaries).
  useEffect(() => {
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, isLive ? POLL_LIVE_MS : POLL_OFFLINE_MS);
    return () => clearInterval(interval);
  }, [isLive, load]);

  // Data shown belongs to the selected period only.
  const current = data && data.period === period ? data : null;

  const error = errorState && errorState.period === period ? errorState.message : null;
  // Loading until the selected period has data or has failed.
  const isLoading = !current && !error;

  return { data: current, isLoading, isRefreshing, isLive, error, refresh };
}
