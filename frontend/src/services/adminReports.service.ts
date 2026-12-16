// src/services/adminReports.service.ts
// Live data for the Admin Reports screen: record activity, crop mix and
// compliance by region, computed from the platform tables for a chosen period.
// Admin RLS policies (migrations 011, 013, 018) let the admin read every row.

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';

export type ReportPeriod = 'week' | 'month' | 'season';

export interface ReportBucket {
  label: string;
  records: number;
  corrections: number;
}

export interface CropMixItem {
  crop: string;
  journeys: number;
  percent: number;
}

export interface RegionCompliance {
  region: string;
  farms: number;
  records: number;
  compliantRecords: number;
  /** 0–100, or null when the region has no records in the period. */
  compliance: number | null;
  /** Records missing a photo or a valid integrity seal. */
  missingEvidence: number;
}

export interface AdminReportData {
  generatedAt: string;
  period: ReportPeriod;
  periodLabel: string;
  rangeStart: string;
  /** Records captured in the period. */
  records: number;
  /** Records in the equally long window just before the period. */
  previousRecords: number;
  /** % change vs the previous window, or null if there is nothing to compare. */
  changePercent: number | null;
  corrections: number;
  activeFarms: number;
  tradeValue: number;
  /** Overall compliance 0–100, or null with no records. */
  compliance: number | null;
  activity: ReportBucket[];
  cropMix: CropMixItem[];
  cropJourneys: number;
  regions: RegionCompliance[];
}

/** Compliance below this is flagged as needing follow-up. */
export const COMPLIANCE_FOLLOW_UP = 90;

/** Tables whose changes can alter a report. */
const REPORT_TABLES = ['cultivation_records', 'harvests', 'profiles', 'farmer_profiles', 'orders'] as const;

const PAGE_SIZE = 1000;
const UNKNOWN_REGION = 'Location not set';
const CROP_MIX_SLOTS = 4;

/** Fetch every row of a query, page by page (PostgREST caps one response). */
async function fetchAll<T>(build: () => any): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

interface PeriodWindow {
  start: Date;
  end: Date;
  label: string;
  buckets: { label: string; start: Date; end: Date }[];
}

/**
 * Period windows, in the admin's local time:
 *  - week:   the last 7 days, one bar per day
 *  - month:  the current calendar month, one bar per week (W1 = days 1–7 …)
 *  - season: the current Sri Lankan cultivation season, one bar per month
 *            (Maha: October–March, Yala: April–September)
 */
export function getPeriodWindow(period: ReportPeriod, now = new Date()): PeriodWindow {
  const end = now;

  if (period === 'week') {
    const start = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    const buckets = Array.from({ length: 7 }, (_, i) => {
      const s = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
      return { label: s.toLocaleDateString([], { weekday: 'short' }), start: s, end: e };
    });
    return { start, end, label: 'Last 7 days', buckets };
  }

  if (period === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const weeks = Math.floor((now.getDate() - 1) / 7) + 1;
    const buckets = Array.from({ length: weeks }, (_, i) => {
      const s = new Date(start.getFullYear(), start.getMonth(), 1 + i * 7);
      const e = new Date(start.getFullYear(), start.getMonth(), 1 + (i + 1) * 7);
      return { label: `W${i + 1}`, start: s, end: e };
    });
    return {
      start,
      end,
      label: start.toLocaleDateString([], { month: 'long', year: 'numeric' }),
      buckets,
    };
  }

  // season
  const month = now.getMonth(); // 0 = Jan
  const isMaha = month >= 9 || month <= 2;
  const startYear = isMaha && month <= 2 ? now.getFullYear() - 1 : now.getFullYear();
  const start = new Date(startYear, isMaha ? 9 : 3, 1);
  const monthsElapsed =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()) + 1;
  const buckets = Array.from({ length: monthsElapsed }, (_, i) => {
    const s = new Date(start.getFullYear(), start.getMonth() + i, 1);
    const e = new Date(start.getFullYear(), start.getMonth() + i + 1, 1);
    return { label: s.toLocaleDateString([], { month: 'short' }), start: s, end: e };
  });
  const label = isMaha
    ? `Maha ${startYear}/${String(startYear + 1).slice(-2)}`
    : `Yala ${startYear}`;
  return { start, end, label, buckets };
}

/** "  tomato " → "Tomato" so the same crop typed differently is grouped. */
function normalizeCrop(name: string | null | undefined): string {
  const clean = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Unnamed crop';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

/** District from the profile, else the first part of the farm location. */
function resolveRegion(district?: string | null, farmLocation?: string | null): string {
  const d = district?.trim();
  if (d) return d;
  const loc = farmLocation?.split(',')[0]?.trim();
  return loc || UNKNOWN_REGION;
}

/** A record counts as compliant when it carries photo evidence and a valid SHA-256 seal. */
function isCompliantRecord(r: { photo_url?: string | null; integrity_hash?: string | null }): boolean {
  return Boolean(r.photo_url) && typeof r.integrity_hash === 'string' && /^[0-9a-f]{64}$/i.test(r.integrity_hash);
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

class AdminReportsService {
  async getReport(period: ReportPeriod): Promise<AdminReportData> {
    const win = getPeriodWindow(period);
    const spanMs = win.end.getTime() - win.start.getTime();
    const prevStart = new Date(win.start.getTime() - spanMs);
    const startIso = win.start.toISOString();

    const [records, prevCount, harvests, farmers, farmerProfiles, orders] = await Promise.all([
      fetchAll<any>(() =>
        supabase
          .from('cultivation_records')
          .select('id, harvest_id, farmer_id, recorded_at, is_correction, photo_url, integrity_hash')
          .gte('recorded_at', startIso)
          .lte('recorded_at', win.end.toISOString())
          .order('recorded_at', { ascending: true })
      ),
      supabase
        .from('cultivation_records')
        .select('id', { count: 'exact', head: true })
        .gte('recorded_at', prevStart.toISOString())
        .lt('recorded_at', startIso),
      fetchAll<any>(() =>
        supabase
          .from('harvests')
          .select('id, crop_name, status, planted_date, created_at, farmer_id')
          .order('created_at', { ascending: true })
      ),
      fetchAll<any>(() =>
        supabase.from('profiles').select('id, district').eq('role', 'farmer').order('id')
      ),
      // Optional: older databases may not have farm_location; regions then fall back to district only.
      fetchAll<any>(() => supabase.from('farmer_profiles').select('id, farm_location').order('id')).catch(
        (err) => {
          console.warn('[adminReports] farmer_profiles unavailable:', err?.message);
          return [] as any[];
        }
      ),
      fetchAll<any>(() =>
        supabase
          .from('orders')
          .select('id, total_price, status, created_at')
          .gte('created_at', startIso)
          .order('created_at', { ascending: true })
      ).catch((err) => {
        console.warn('[adminReports] orders unavailable:', err?.message);
        return [] as any[];
      }),
    ]);

    if (prevCount.error) throw new Error(prevCount.error.message);

    // ── Record activity ──────────────────────────────────────────
    const activity: ReportBucket[] = win.buckets.map((b) => ({ label: b.label, records: 0, corrections: 0 }));
    let corrections = 0;
    for (const r of records) {
      const at = new Date(r.recorded_at).getTime();
      const idx = win.buckets.findIndex((b) => at >= b.start.getTime() && at < b.end.getTime());
      const isCorrection = Boolean(r.is_correction);
      if (isCorrection) corrections += 1;
      if (idx >= 0) {
        activity[idx].records += 1;
        if (isCorrection) activity[idx].corrections += 1;
      }
    }

    const previousRecords = prevCount.count ?? 0;
    const changePercent =
      previousRecords > 0 ? Math.round(((records.length - previousRecords) / previousRecords) * 100) : null;

    // ── Crop mix: crop journeys in the field during the period ───
    const harvestsWithRecords = new Set(records.map((r) => r.harvest_id));
    const endDay = win.end.toISOString().slice(0, 10);
    const inField = harvests.filter(
      (h) =>
        harvestsWithRecords.has(h.id) ||
        ((h.status === 'active' || h.status === 'harvested') && (!h.planted_date || h.planted_date <= endDay))
    );
    const cropCounts = new Map<string, number>();
    inField.forEach((h) => {
      const crop = normalizeCrop(h.crop_name);
      cropCounts.set(crop, (cropCounts.get(crop) ?? 0) + 1);
    });
    const sortedCrops = [...cropCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const topCrops = sortedCrops.length > CROP_MIX_SLOTS + 1 ? sortedCrops.slice(0, CROP_MIX_SLOTS) : sortedCrops;
    const otherJourneys = sortedCrops.slice(topCrops.length).reduce((t, [, n]) => t + n, 0);
    const mixEntries: [string, number][] = otherJourneys > 0 ? [...topCrops, ['Other', otherJourneys]] : topCrops;
    const cropMix: CropMixItem[] = mixEntries.map(([crop, journeys]) => ({
      crop,
      journeys,
      percent: inField.length > 0 ? Math.round((journeys / inField.length) * 100) : 0,
    }));

    // ── Compliance by region ─────────────────────────────────────
    const farmLocation = new Map<string, string | null>(farmerProfiles.map((f) => [f.id, f.farm_location]));
    const regionOf = new Map<string, string>(
      farmers.map((p) => [p.id, resolveRegion(p.district, farmLocation.get(p.id))])
    );

    const regionStats = new Map<string, { farms: Set<string>; records: number; compliant: number }>();
    const regionEntry = (region: string) => {
      let e = regionStats.get(region);
      if (!e) {
        e = { farms: new Set(), records: 0, compliant: 0 };
        regionStats.set(region, e);
      }
      return e;
    };

    // Every farm with a crop in the field belongs to its region, even with no records yet.
    inField.forEach((h) => regionEntry(regionOf.get(h.farmer_id) ?? UNKNOWN_REGION).farms.add(h.farmer_id));

    let compliantTotal = 0;
    const activeFarmIds = new Set<string>();
    for (const r of records) {
      activeFarmIds.add(r.farmer_id);
      const e = regionEntry(regionOf.get(r.farmer_id) ?? UNKNOWN_REGION);
      e.farms.add(r.farmer_id);
      e.records += 1;
      if (isCompliantRecord(r)) {
        e.compliant += 1;
        compliantTotal += 1;
      }
    }

    const regions: RegionCompliance[] = [...regionStats.entries()]
      .map(([region, e]) => ({
        region,
        farms: e.farms.size,
        records: e.records,
        compliantRecords: e.compliant,
        compliance: pct(e.compliant, e.records),
        missingEvidence: e.records - e.compliant,
      }))
      .sort((a, b) => {
        // Regions with data first (lowest compliance first so follow-ups surface), unknown location last.
        if ((a.region === UNKNOWN_REGION) !== (b.region === UNKNOWN_REGION)) return a.region === UNKNOWN_REGION ? 1 : -1;
        if ((a.compliance === null) !== (b.compliance === null)) return a.compliance === null ? 1 : -1;
        return (b.records - a.records) || a.region.localeCompare(b.region);
      });

    // ── Trade value: orders placed in the period that weren't declined/cancelled ──
    const tradeValue = orders
      .filter((o) => o.status !== 'declined' && o.status !== 'cancelled')
      .reduce((t, o) => t + (Number(o.total_price) || 0), 0);

    return {
      generatedAt: new Date().toISOString(),
      period,
      periodLabel: win.label,
      rangeStart: startIso,
      records: records.length,
      previousRecords,
      changePercent,
      corrections,
      activeFarms: activeFarmIds.size,
      tradeValue,
      compliance: pct(compliantTotal, records.length),
      activity,
      cropMix,
      cropJourneys: inField.length,
      regions,
    };
  }

  /** Listen for changes on the report tables; callers should debounce and refetch. */
  subscribeToReportChanges(onChange: (table: string) => void, onStatus?: (connected: boolean) => void): () => void {
    let channel = supabase.channel(uniqueChannelName('admin-reports'));
    REPORT_TABLES.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table));
    });
    channel.subscribe((status) => onStatus?.(status === 'SUBSCRIBED'));
    return () => {
      supabase.removeChannel(channel);
    };
  }
}

export const adminReportsService = new AdminReportsService();
