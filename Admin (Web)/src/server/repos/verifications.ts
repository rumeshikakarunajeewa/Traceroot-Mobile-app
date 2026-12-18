import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

export interface VerificationRow {
  id: string;
  user_id: string;
  role: string;
  document_type: string;
  document_number: string | null;
  document_urls: string[];
  status: string;
  reviewer_notes: string | null;
  submitted_at: Date;
  reviewed_at: Date | null;
  user_name: string | null;
  email: string | null;
  district: string | null;
  is_verified: boolean;
  reviewer_name: string | null;
}

export async function listVerifications(opts: { status: string; role: string; q: string; page: number }) {
  const sql = db();
  const status = opts.status || null;
  const role = opts.role || null;
  const like = opts.q ? likePattern(opts.q) : null;
  const where = sql`
    WHERE (${status}::text IS NULL OR vr.status = ${status})
      AND (${role}::text IS NULL OR vr.role = ${role})
      AND (${like}::text IS NULL OR p.full_name ILIKE ${like} OR p.email ILIKE ${like}
           OR p.farm_name ILIKE ${like} OR vr.document_number ILIKE ${like})
  `;
  const [rows, [count]] = await Promise.all([
    sql<VerificationRow[]>`
      SELECT vr.id, vr.user_id, vr.role, vr.document_type, vr.document_number,
             COALESCE(vr.document_urls, ARRAY[]::text[]) AS document_urls, vr.status,
             vr.reviewer_notes, vr.submitted_at, vr.reviewed_at,
             COALESCE(p.farm_name, p.full_name) AS user_name, p.email, p.district,
             COALESCE(p.is_verified, FALSE) AS is_verified,
             rv.full_name AS reviewer_name
      FROM public.verification_requests vr
      LEFT JOIN public.profiles p ON p.id = vr.user_id
      LEFT JOIN public.profiles rv ON rv.id = vr.reviewed_by
      ${where}
      ORDER BY (vr.status IN ('pending', 'more_info_needed')) DESC, vr.submitted_at ASC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n FROM public.verification_requests vr
      LEFT JOIN public.profiles p ON p.id = vr.user_id
      ${where}
    `,
  ]);
  return { rows, total: num(count.n) };
}
