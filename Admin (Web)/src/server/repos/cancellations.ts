import "server-only";
import { db, num } from "../db";
import { PAGE_SIZE } from "@/lib/params";

export interface BuybackCancellationRow {
  id: string;
  request_code: string;
  target_type: "program" | "application" | "agreement";
  status: string;
  reason: string;
  admin_notes: string | null;
  created_at: Date;
  reviewed_at: Date | null;
  requester_role: string;
  requested_by: string;
  requester_name: string | null;
  reviewer_name: string | null;
  program_code: string | null;
  crop_name: string | null;
  supplier_name: string | null;
  program_status: string | null;
  farmer_name: string | null;
  application_status: string | null;
  active_agreements: string;
}

export async function listBuybackCancellations(opts: { status: string; page: number }) {
  const sql = db();
  const status = opts.status || null;
  const where = sql`WHERE (${status}::text IS NULL OR cr.status = ${status})`;
  return sql<BuybackCancellationRow[]>`
    SELECT cr.id, cr.request_code, cr.target_type, cr.status, cr.reason, cr.admin_notes,
           cr.created_at, cr.reviewed_at, cr.requester_role, cr.requested_by,
           COALESCE(rq.farm_name, rq.full_name) AS requester_name, rv.full_name AS reviewer_name,
           b.program_code, b.crop_name, sp.full_name AS supplier_name,
           f.full_name AS farmer_name, b.status AS program_status, a.status AS application_status,
           (SELECT COUNT(*) FROM public.buyback_agreements g
             WHERE g.program_id = b.id AND g.status IN ('pending', 'active')) AS active_agreements
    FROM public.cancellation_requests cr
    LEFT JOIN public.buyback_project_applications a ON a.id = cr.application_id
    LEFT JOIN public.buyback_agreements ag ON ag.id = cr.agreement_id
    LEFT JOIN public.buyback_programs b ON b.id = COALESCE(cr.program_id, a.program_id, ag.program_id)
    LEFT JOIN public.profiles f ON f.id = a.farmer_id
    LEFT JOIN public.profiles sp ON sp.id = b.supplier_id
    LEFT JOIN public.profiles rq ON rq.id = cr.requested_by
    LEFT JOIN public.profiles rv ON rv.id = cr.reviewed_by
    ${where}
    ORDER BY (cr.status = 'pending') DESC, cr.created_at DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
  `;
}

export interface AgreementCancellationRow {
  id: string;
  status: string;
  reason: string;
  admin_notes: string | null;
  created_at: Date;
  reviewed_at: Date | null;
  requested_by: string;
  requester_name: string | null;
  requester_role: string | null;
  reviewer_name: string | null;
  contract_id: string;
  contract_status: string;
  crop_required: string;
  quantity: string;
  unit: string;
  farmer_name: string | null;
  buyer_name: string | null;
}

export async function listAgreementCancellations(opts: { status: string; page: number }) {
  const sql = db();
  const status = opts.status || null;
  const where = sql`WHERE (${status}::text IS NULL OR x.status = ${status})`;
  return sql<AgreementCancellationRow[]>`
    SELECT x.id, x.status, x.reason, x.admin_notes, x.created_at, x.reviewed_at,
           x.requested_by, COALESCE(rq.farm_name, rq.full_name) AS requester_name, rq.role AS requester_role,
           rv.full_name AS reviewer_name,
           c.id AS contract_id, c.status AS contract_status, c.crop_required, c.quantity, c.unit,
           COALESCE(f.farm_name, f.full_name) AS farmer_name, b.full_name AS buyer_name
    FROM public.agreement_cancellations x
    JOIN public.contracts c ON c.id = x.contract_id
    LEFT JOIN public.profiles f ON f.id = c.farmer_id
    LEFT JOIN public.profiles b ON b.id = c.buyer_id
    LEFT JOIN public.profiles rq ON rq.id = x.requested_by
    LEFT JOIN public.profiles rv ON rv.id = x.reviewed_by
    ${where}
    ORDER BY (x.status = 'pending') DESC, x.created_at DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
  `;
}

export async function cancellationCounts(tab: "buyback" | "agreements", status: string) {
  const sql = db();
  const table = tab === "buyback" ? sql`public.cancellation_requests` : sql`public.agreement_cancellations`;
  const [counts] = await sql`
    SELECT (SELECT COUNT(*) FROM public.cancellation_requests WHERE status = 'pending') AS buyback,
           (SELECT COUNT(*) FROM public.agreement_cancellations WHERE status = 'pending') AS agreements,
           (SELECT COUNT(*) FROM ${table} WHERE (${status}::text = '' OR status = ${status})) AS total
  `;
  return { buyback: num(counts.buyback), agreements: num(counts.agreements), total: num(counts.total) };
}
