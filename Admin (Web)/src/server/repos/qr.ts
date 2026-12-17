import "server-only";
import QRCode from "qrcode";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

export interface QrRequestRow {
  id: string;
  request_code: string;
  harvest_id: string;
  farmer_id: string;
  trace_url: string | null;
  status: string;
  admin_notes: string | null;
  created_at: Date;
  reviewed_at: Date | null;
  reviewer_name: string | null;
  crop_name: string | null;
  crop_emoji: string | null;
  harvest_status: string | null;
  current_stage: string | null;
  farmer_name: string | null;
  farmer_verified: boolean | null;
  records: string;
  photos: string;
  valid_hashes: string;
  corrections: string;
}

export function traceUrlFor(row: Pick<QrRequestRow, "trace_url" | "harvest_id">): string {
  const base = (process.env.PUBLIC_TRACE_BASE_URL || "https://traceroot.app").replace(/\/$/, "");
  const fallback = `${base}/trace/${row.harvest_id}`;
  // Only trust a stored URL that points at the same journey.
  return row.trace_url && row.trace_url.endsWith(`/trace/${row.harvest_id}`) ? row.trace_url : fallback;
}

export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, { errorCorrectionLevel: "M", margin: 1, width: 220, color: { dark: "#163820", light: "#FFFFFF" } });
}

export async function listQrRequests(opts: { status: string; q: string; page: number }) {
  const sql = db();
  const status = opts.status || null;
  const like = opts.q ? likePattern(opts.q) : null;
  const where = sql`
    WHERE (${status}::text IS NULL OR q.status = ${status})
      AND (${like}::text IS NULL OR q.request_code ILIKE ${like} OR h.crop_name ILIKE ${like}
           OR p.full_name ILIKE ${like} OR p.farm_name ILIKE ${like})
  `;
  const [rows, [count]] = await Promise.all([
    sql<QrRequestRow[]>`
      SELECT q.id, q.request_code, q.harvest_id, q.farmer_id, q.trace_url, q.status, q.admin_notes,
             q.created_at, q.reviewed_at, rv.full_name AS reviewer_name,
             h.crop_name, h.crop_emoji, h.status AS harvest_status, h.current_stage,
             COALESCE(p.farm_name, p.full_name) AS farmer_name, p.is_verified AS farmer_verified,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = q.harvest_id) AS records,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = q.harvest_id AND cr.photo_url IS NOT NULL) AS photos,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = q.harvest_id AND cr.integrity_hash ~* '^[0-9a-f]{64}$') AS valid_hashes,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = q.harvest_id AND cr.is_correction) AS corrections
      FROM public.trace_qr_requests q
      LEFT JOIN public.harvests h ON h.id = q.harvest_id
      LEFT JOIN public.profiles p ON p.id = q.farmer_id
      LEFT JOIN public.profiles rv ON rv.id = q.reviewed_by
      ${where}
      ORDER BY (q.status = 'pending') DESC, q.created_at ASC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n FROM public.trace_qr_requests q
      LEFT JOIN public.harvests h ON h.id = q.harvest_id
      LEFT JOIN public.profiles p ON p.id = q.farmer_id
      ${where}
    `,
  ]);
  return { rows, total: num(count.n) };
}
