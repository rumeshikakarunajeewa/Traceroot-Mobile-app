import "server-only";
import { num } from "../db";
import { adminRead, startOfTodayColombo } from "../query";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Overview {
  stats: Record<string, number>;
  daily: { date: string; records: number; corrections: number }[];
  queues: { verifications: number; qr: number; buybackCancellations: number; agreementCancellations: number; disputes: number };
  recentRecords: {
    id: string;
    trace_id: string;
    stage: string;
    activity_type: string;
    recorded_at: string;
    is_correction: boolean;
    crop_name?: string;
    farmer_name?: string;
  }[];
  pendingVerifications: { id: string; role: string; document_type: string; submitted_at: string; user_name?: string; district?: string }[];
  roles: any;
}

export async function getOverview(): Promise<Overview> {
  return adminRead(async (tx) => {
    const since = startOfTodayColombo();
    const [[snap], [activity], [roles], [queues]] = await Promise.all([
      tx`SELECT public.admin_overview_snapshot(${since}::timestamptz, 6, 6) AS v`,
      tx`SELECT public.admin_platform_activity_analysis('Asia/Colombo') AS v`,
      tx`SELECT public.admin_role_processes(${since}::timestamptz, 5) AS v`,
      tx`
        SELECT
          (SELECT COUNT(*) FROM public.verification_requests vr JOIN public.profiles p ON p.id = vr.user_id WHERE vr.role = 'supplier' AND p.role = 'supplier' AND vr.status = 'pending') AS verifications,
          (SELECT COUNT(*) FROM public.trace_qr_requests WHERE status = 'pending') AS qr,
          (SELECT COUNT(*) FROM public.cancellation_requests WHERE status = 'pending') AS buyback_cancellations,
          (SELECT COUNT(*) FROM public.agreement_cancellations WHERE status = 'pending') AS agreement_cancellations,
          (SELECT COUNT(*) FROM public.disputes WHERE status IN ('open', 'under_investigation')) AS disputes
      `,
    ]);

    const s = (snap.v as any) ?? {};
    const a = (activity.v as any) ?? {};
    const stats: Record<string, number> = {};
    for (const [k, v] of Object.entries(s.stats ?? {})) stats[k] = num(v);

    return {
      stats,
      daily: (Array.isArray(a.daily_records) ? a.daily_records : []).map((d: any) => ({
        date: String(d.date),
        records: num(d.records),
        corrections: num(d.corrections),
      })),
      queues: {
        verifications: num(queues.verifications),
        qr: num(queues.qr),
        buybackCancellations: num(queues.buyback_cancellations),
        agreementCancellations: num(queues.agreement_cancellations),
        disputes: num(queues.disputes),
      },
      recentRecords: Array.isArray(s.recent_records) ? s.recent_records : [],
      pendingVerifications: Array.isArray(s.pending_verifications) ? s.pending_verifications : [],
      roles: roles.v ?? {},
    };
  });
}
