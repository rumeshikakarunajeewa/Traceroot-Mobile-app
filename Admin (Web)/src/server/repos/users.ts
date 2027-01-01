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

export interface MemberHistoryEvent {
  kind: string;
  title: string;
  detail?: string;
  status?: string;
  amount?: number;
  at: string;
  href?: string;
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
    const [[details], history, agreements, applications, [extra]] = await Promise.all([
      tx`SELECT public.admin_user_details(${userId}::uuid) AS v`,
      tx`SELECT public.admin_user_history(${userId}::uuid, 60) AS v`,
      tx<{
        id: string;
        crop_required: string;
        status: string;
        created_at: Date;
        other_party: string | null;
      }[]>`
        SELECT c.id, c.crop_required, c.status, c.created_at,
               CASE
                 WHEN c.farmer_id = ${userId}::uuid THEN b.full_name
                 ELSE COALESCE(f.farm_name, f.full_name)
               END AS other_party
        FROM public.contracts c
        LEFT JOIN public.profiles f ON f.id = c.farmer_id
        LEFT JOIN public.profiles b ON b.id = c.buyer_id
        WHERE c.listing_id IS NOT NULL
          AND (c.farmer_id = ${userId}::uuid OR c.buyer_id = ${userId}::uuid)
        ORDER BY c.created_at DESC NULLS LAST
        LIMIT 60
      `,
      tx<{
        id: string;
        status: string;
        created_at: Date;
        program_code: string | null;
        crop_name: string | null;
        other_party: string | null;
      }[]>`
        SELECT a.id, a.status, a.created_at, b.program_code, b.crop_name,
               CASE
                 WHEN a.farmer_id = ${userId}::uuid THEN s.full_name
                 ELSE COALESCE(f.farm_name, f.full_name)
               END AS other_party
        FROM public.buyback_project_applications a
        LEFT JOIN public.buyback_programs b ON b.id = a.program_id
        LEFT JOIN public.profiles f ON f.id = a.farmer_id
        LEFT JOIN public.profiles s ON s.id = a.supplier_id
        WHERE a.farmer_id = ${userId}::uuid OR a.supplier_id = ${userId}::uuid
        ORDER BY a.created_at DESC NULLS LAST
        LIMIT 60
      `,
      tx`
        SELECT p.trust_score, p.role_locked,
          (SELECT COUNT(*) FROM public.trace_qr_requests q WHERE q.farmer_id = p.id) AS qr_requests,
          (SELECT COUNT(*) FROM public.disputes d WHERE d.reporter_id = p.id OR d.respondent_id = p.id) AS disputes
        FROM public.profiles p WHERE p.id = ${userId}::uuid
      `,
    ]);
    if (!details?.v) return null;
    const d = details.v as any;
    const h = (history[0]?.v as any) ?? [];
    const existingHistory: MemberHistoryEvent[] = Array.isArray(h) ? h : [];
    const relationshipHistory: MemberHistoryEvent[] = [
      ...agreements.map((agreement) => ({
        kind: "agreement",
        title: `Farmer–buyer agreement for ${agreement.crop_required}`,
        detail: agreement.other_party ?? undefined,
        status: agreement.status,
        at: agreement.created_at.toISOString(),
        href: `/agreements?q=${encodeURIComponent(agreement.id)}`,
      })),
      ...applications.map((application) => ({
        kind: "buyback_application",
        title: `Buy-back application for ${application.crop_name ?? "project"}`,
        detail: [application.program_code, application.other_party].filter(Boolean).join(" · ") || undefined,
        status: application.status,
        at: application.created_at.toISOString(),
        href: `/buybacks?tab=applications&q=${encodeURIComponent(application.id)}`,
      })),
    ];
    const mergedHistory = [...existingHistory, ...relationshipHistory]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, 60);

    return {
      profile: (d.profile ?? {}) as Record<string, any>,
      roleProfile: (d.role_profile ?? null) as Record<string, any> | null,
      auth: d.auth ?? null,
      verification: d.verification ?? null,
      stats: (d.stats ?? {}) as Record<string, any>,
      history: mergedHistory,
      extra: {
        trustScore: num(extra?.trust_score),
        qrRequests: num(extra?.qr_requests),
        disputes: num(extra?.disputes),
      },
    };
  });
}
