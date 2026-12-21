import "server-only";
import { num } from "../db";
import { adminRead } from "../query";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface Member {
  id: string;
  role: string;
  full_name: string;
  business_name?: string;
  farm_name?: string;
  email?: string;
  phone?: string;
  district?: string;
  province?: string;
  is_verified: boolean;
  has_pending_verification: boolean;
  created_at: string;
  last_sign_in_at?: string;
  last_activity_at?: string;
}

export async function listMembers(opts: { role?: string; search?: string; verified?: string }) {
  return adminRead(async (tx) => {
    const [row] = await tx`
      SELECT public.admin_members(${opts.role || null}, ${opts.search || null}, NULL) AS v
    `;
    const raw = (row.v as any) ?? {};
    let members: Member[] = Array.isArray(raw.members) ? raw.members : [];
    if (opts.verified) members = members.filter((m) => m.role === "supplier");
    if (opts.verified === "yes") members = members.filter((m) => m.is_verified);
    if (opts.verified === "no") members = members.filter((m) => !m.is_verified);
    if (opts.verified === "pending") members = members.filter((m) => m.has_pending_verification);
    const c = raw.counts ?? {};
    const [verified] = await tx`SELECT count(*) AS n FROM public.profiles WHERE role = 'supplier' AND is_verified`;
    return {
      members,
      counts: {
        total: num(c.total),
        farmers: num(c.farmers),
        buyers: num(c.buyers),
        suppliers: num(c.suppliers),
        verified: num(verified.n),
        joined7d: num(c.joined_7d),
      },
    };
  });
}

export async function getMember(userId: string) {
  return adminRead(async (tx) => {
    const [[details], history, [extra]] = await Promise.all([
      tx`SELECT public.admin_user_details(${userId}::uuid) AS v`,
      tx`SELECT public.admin_user_history(${userId}::uuid, 60) AS v`,
      tx`
        SELECT p.trust_score, p.rating, p.rating_count, p.role_locked,
          (SELECT COUNT(*) FROM public.trace_qr_requests q WHERE q.farmer_id = p.id) AS qr_requests,
          (SELECT COUNT(*) FROM public.disputes d WHERE d.reporter_id = p.id OR d.respondent_id = p.id) AS disputes
        FROM public.profiles p WHERE p.id = ${userId}::uuid
      `,
    ]);
    if (!details?.v) return null;
    const d = details.v as any;
    const h = (history[0]?.v as any) ?? [];
    return {
      profile: (d.profile ?? {}) as Record<string, any>,
      roleProfile: (d.role_profile ?? null) as Record<string, any> | null,
      auth: d.auth ?? null,
      verification: d.verification ?? null,
      stats: (d.stats ?? {}) as Record<string, any>,
      history: (Array.isArray(h) ? h : []) as {
        kind: string;
        title: string;
        detail?: string;
        status?: string;
        amount?: number;
        at: string;
      }[],
      extra: {
        trustScore: num(extra?.trust_score),
        rating: num(extra?.rating),
        ratingCount: num(extra?.rating_count),
        qrRequests: num(extra?.qr_requests),
        disputes: num(extra?.disputes),
      },
    };
  });
}
