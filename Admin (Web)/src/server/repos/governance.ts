import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

/* Disputes and broadcast notifications. */

export const DISPUTE_CATEGORIES = ["quality_issue", "delivery_failure", "payment_default", "record_tampering", "other"] as const;

export interface DisputeRow {
  id: string;
  dispute_code: string;
  category: string;
  description: string;
  evidence_urls: string[] | null;
  status: string;
  resolution_notes: string | null;
  created_at: Date;
  resolved_at: Date | null;
  order_id: string | null;
  contract_id: string | null;
  contract_crop: string | null;
  reporter_id: string;
  reporter_name: string | null;
  reporter_role: string | null;
  respondent_id: string;
  respondent_name: string | null;
  respondent_role: string | null;
  resolver_name: string | null;
}

export async function listDisputes(opts: { q: string; status: string; category: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status === "active" ? null : opts.status || null;
  const category = opts.category || null;
  const where = sql`
    WHERE (${category}::text IS NULL OR d.category = ${category})
      ${opts.status === "active" ? sql`AND d.status IN ('open', 'under_investigation')` : sql`AND (${status}::text IS NULL OR d.status = ${status})`}
      AND (${like}::text IS NULL OR d.dispute_code ILIKE ${like} OR d.description ILIKE ${like}
           OR rp.full_name ILIKE ${like} OR rs.full_name ILIKE ${like} OR d.order_id ILIKE ${like})
  `;
  const from = sql`
    FROM public.disputes d
    LEFT JOIN public.profiles rp ON rp.id = d.reporter_id
    LEFT JOIN public.profiles rs ON rs.id = d.respondent_id
    LEFT JOIN public.profiles rv ON rv.id = d.resolved_by
    LEFT JOIN public.contracts c ON c.id = d.contract_id
  `;
  const [rows, [count], counts] = await Promise.all([
    sql<DisputeRow[]>`
      SELECT d.id, d.dispute_code, d.category, d.description, d.evidence_urls, d.status, d.resolution_notes,
             d.created_at, d.resolved_at, d.order_id, d.contract_id, c.crop_required AS contract_crop,
             d.reporter_id, COALESCE(rp.farm_name, rp.full_name) AS reporter_name, rp.role AS reporter_role,
             d.respondent_id, COALESCE(rs.farm_name, rs.full_name) AS respondent_name, rs.role AS respondent_role,
             rv.full_name AS resolver_name
      ${from} ${where}
      ORDER BY (d.status IN ('open', 'under_investigation')) DESC, d.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n ${from} ${where}`,
    sql<{ status: string; n: string }[]>`SELECT status, COUNT(*) AS n FROM public.disputes GROUP BY status`,
  ]);
  return { rows, total: num(count.n), byStatus: Object.fromEntries(counts.map((c) => [c.status, num(c.n)])) };
}

export interface BroadcastRow {
  id: string;
  title: string;
  body: string;
  target_role: string | null;
  verified_only: boolean;
  recipients: number;
  created_at: Date;
  sender: string | null;
  read_count: string;
}

export async function listBroadcasts(page: number) {
  const sql = db();
  const [rows, [count]] = await Promise.all([
    sql<BroadcastRow[]>`
      SELECT b.id, b.title, b.body, b.target_role, b.verified_only, b.recipients, b.created_at,
             COALESCE(w.full_name, p.full_name) AS sender,
             (SELECT COUNT(*) FROM public.notifications n
               WHERE n.ref_key = 'broadcast:' || b.id::text AND n.is_read) AS read_count
      FROM public.admin_broadcasts b
      LEFT JOIN admin_web.admin_users w ON w.id = b.web_admin_id
      LEFT JOIN public.profiles p ON p.id = b.sent_by
      ORDER BY b.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n FROM public.admin_broadcasts`,
  ]);
  return { rows, total: num(count.n) };
}

/** How many accounts each audience would reach (for the compose form). */
export async function audienceSizes() {
  const sql = db();
  const rows = await sql<{ role: string; total: string; verified: string }[]>`
    SELECT role, COUNT(*) AS total, COUNT(*) FILTER (WHERE is_verified) AS verified
    FROM public.profiles
    WHERE role IN ('farmer', 'buyer', 'supplier')
    GROUP BY role
  `;
  const out: Record<string, { total: number; verified: number }> = { all: { total: 0, verified: 0 } };
  for (const r of rows) {
    out[r.role] = { total: num(r.total), verified: num(r.verified) };
    out.all.total += num(r.total);
    out.all.verified += num(r.verified);
  }
  return out;
}
