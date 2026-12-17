import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { Tx } from "./db";

/* Datasets that can be exported as CSV or PDF from /api/export/[dataset]. */

type Value = string | number | boolean | Date | null | undefined;
type Row = Record<string, Value>;

export interface Dataset {
  title: string;
  description: string;
  /** Column key → header; also the column order. */
  columns: [key: string, label: string, pdfWidth?: number][];
  /** Rows created between from (inclusive) and to (exclusive). */
  query: (sql: Tx, range: { from: string; to: string }, limit: number) => Promise<Row[]>;
}

export const DATASETS: Record<string, Dataset> = {
  users: {
    title: "Members",
    description: "Farmers, buyers and suppliers with verification state.",
    columns: [
      ["full_name", "Name", 2],
      ["email", "Email", 2.2],
      ["phone", "Phone", 1.2],
      ["role", "Role", 0.8],
      ["district", "District", 1],
      ["is_verified", "Verified", 0.7],
      ["created_at", "Joined", 1.1],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT COALESCE(p.farm_name, p.full_name) AS full_name, p.email, p.phone, p.role, p.district,
             COALESCE(p.is_verified, FALSE) AS is_verified, p.created_at
      FROM public.profiles p
      WHERE p.role IN ('farmer', 'buyer', 'supplier') AND p.created_at >= ${r.from} AND p.created_at < ${r.to}
      ORDER BY p.created_at DESC LIMIT ${limit}`,
  },
  orders: {
    title: "Buyer orders",
    description: "Marketplace orders between buyers and farmers.",
    columns: [
      ["id", "Order", 1.1],
      ["created_at", "Placed", 1.1],
      ["crop_name", "Crop", 1.2],
      ["buyer_name", "Buyer", 1.5],
      ["farmer_name", "Farmer", 1.5],
      ["quantity", "Qty", 0.6],
      ["unit", "Unit", 0.5],
      ["unit_price", "Unit price", 0.8],
      ["total_price", "Total (LKR)", 0.9],
      ["status", "Status", 0.9],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT o.id, o.created_at, h.crop_name, b.full_name AS buyer_name, COALESCE(f.farm_name, f.full_name) AS farmer_name,
             o.quantity, o.unit, o.unit_price, o.total_price, o.status
      FROM public.orders o
      LEFT JOIN public.harvests h ON h.id = o.crop_id
      LEFT JOIN public.profiles b ON b.id = o.buyer_id
      LEFT JOIN public.profiles f ON f.id = o.farmer_id
      WHERE o.created_at >= ${r.from} AND o.created_at < ${r.to}
      ORDER BY o.created_at DESC LIMIT ${limit}`,
  },
  "supplier-orders": {
    title: "Supplier orders",
    description: "Farm input orders placed by farmers with suppliers.",
    columns: [
      ["id", "Order", 2],
      ["created_at", "Placed", 1.1],
      ["farmer_name", "Farmer", 1.6],
      ["supplier_name", "Supplier", 1.6],
      ["items", "Items", 2.2],
      ["total_amount", "Total (LKR)", 0.9],
      ["status", "Status", 0.9],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT so.id, so.created_at, COALESCE(f.farm_name, f.full_name) AS farmer_name, s.full_name AS supplier_name,
             (SELECT string_agg(COALESCE(i->>'name', i->>'item_name', 'Item') || ' x' || COALESCE(i->>'qty', i->>'quantity', '1'), ', ')
                FROM jsonb_array_elements(CASE WHEN jsonb_typeof(so.items) = 'array' THEN so.items ELSE '[]'::jsonb END) i) AS items,
             so.total_amount, so.status
      FROM public.supplier_orders so
      LEFT JOIN public.profiles f ON f.id = so.farmer_id
      LEFT JOIN public.profiles s ON s.id = so.supplier_id
      WHERE so.created_at >= ${r.from} AND so.created_at < ${r.to}
      ORDER BY so.created_at DESC LIMIT ${limit}`,
  },
  records: {
    title: "Cultivation records",
    description: "The traceability ledger: every farming activity with its integrity hash.",
    columns: [
      ["trace_id", "Trace ID", 0.9],
      ["recorded_at", "Recorded", 1.1],
      ["farmer_name", "Farmer", 1.4],
      ["crop_name", "Crop", 1],
      ["stage", "Stage", 0.9],
      ["activity_type", "Activity", 1.1],
      ["location_name", "Location", 1.2],
      ["is_correction", "Correction", 0.7],
      ["integrity_hash", "SHA-256", 2.2],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT cr.trace_id, cr.recorded_at, COALESCE(p.farm_name, p.full_name) AS farmer_name, h.crop_name,
             cr.stage, cr.activity_type, cr.location_name, COALESCE(cr.is_correction, FALSE) AS is_correction,
             cr.integrity_hash
      FROM public.cultivation_records cr
      LEFT JOIN public.harvests h ON h.id = cr.harvest_id
      LEFT JOIN public.profiles p ON p.id = cr.farmer_id
      WHERE cr.recorded_at >= ${r.from} AND cr.recorded_at < ${r.to}
      ORDER BY cr.recorded_at DESC LIMIT ${limit}`,
  },
  harvests: {
    title: "Farming journeys",
    description: "Crops being grown, their stage and QR approval state.",
    columns: [
      ["crop_name", "Crop", 1.2],
      ["farmer_name", "Farmer", 1.6],
      ["farming_type", "Type", 0.9],
      ["current_stage", "Stage", 0.9],
      ["status", "Status", 0.8],
      ["planted_date", "Planted", 0.9],
      ["records", "Records", 0.6],
      ["qr_status", "QR", 0.8],
      ["created_at", "Created", 1.1],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT h.crop_name, COALESCE(p.farm_name, p.full_name) AS farmer_name, h.farming_type, h.current_stage, h.status,
             h.planted_date,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = h.id) AS records,
             COALESCE((SELECT q.status FROM public.trace_qr_requests q WHERE q.harvest_id = h.id
                       ORDER BY q.created_at DESC LIMIT 1), 'none') AS qr_status,
             h.created_at
      FROM public.harvests h LEFT JOIN public.profiles p ON p.id = h.farmer_id
      WHERE h.created_at >= ${r.from} AND h.created_at < ${r.to}
      ORDER BY h.created_at DESC LIMIT ${limit}`,
  },
  agreements: {
    title: "Farmer–buyer agreements",
    description: "Supply agreements requested against marketplace listings.",
    columns: [
      ["created_at", "Requested", 1.1],
      ["crop_required", "Crop", 1.1],
      ["farmer_name", "Farmer", 1.5],
      ["buyer_name", "Buyer", 1.5],
      ["quantity", "Qty", 0.6],
      ["unit", "Unit", 0.5],
      ["price_agreed", "Price", 0.7],
      ["payment_terms", "Payment", 1],
      ["status", "Status", 0.8],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT c.created_at, c.crop_required, COALESCE(f.farm_name, f.full_name) AS farmer_name, b.full_name AS buyer_name,
             c.quantity, c.unit, c.price_agreed, c.payment_terms, c.status
      FROM public.contracts c
      LEFT JOIN public.profiles f ON f.id = c.farmer_id
      LEFT JOIN public.profiles b ON b.id = c.buyer_id
      WHERE c.listing_id IS NOT NULL AND c.created_at >= ${r.from} AND c.created_at < ${r.to}
      ORDER BY c.created_at DESC LIMIT ${limit}`,
  },
  "buyback-agreements": {
    title: "Buy-back agreements",
    description: "Supplier buy-back commitments with farmers.",
    columns: [
      ["agreement_code", "Code", 0.8],
      ["created_at", "Created", 1.1],
      ["program_code", "Project", 0.7],
      ["crop_name", "Crop", 1],
      ["farmer_name", "Farmer", 1.5],
      ["supplier_name", "Supplier", 1.5],
      ["target_quantity", "Qty", 0.6],
      ["agreed_price", "Price", 0.7],
      ["total_commitment", "Total (LKR)", 0.9],
      ["status", "Status", 0.8],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT g.agreement_code, g.created_at, b.program_code, g.crop_name,
             COALESCE(f.farm_name, f.full_name) AS farmer_name, s.full_name AS supplier_name,
             g.target_quantity, g.agreed_price, g.total_commitment, g.status
      FROM public.buyback_agreements g
      LEFT JOIN public.buyback_programs b ON b.id = g.program_id
      LEFT JOIN public.profiles f ON f.id = g.farmer_id
      LEFT JOIN public.profiles s ON s.id = g.supplier_id
      WHERE g.created_at >= ${r.from} AND g.created_at < ${r.to}
      ORDER BY g.created_at DESC LIMIT ${limit}`,
  },
  verifications: {
    title: "Verification requests",
    description: "Identity and business document reviews.",
    columns: [
      ["submitted_at", "Submitted", 1.1],
      ["user_name", "Member", 1.6],
      ["role", "Role", 0.7],
      ["document_type", "Document", 1.1],
      ["status", "Status", 0.9],
      ["reviewer_name", "Reviewer", 1.2],
      ["reviewed_at", "Reviewed", 1.1],
      ["reviewer_notes", "Notes", 2],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT vr.submitted_at, COALESCE(p.farm_name, p.full_name) AS user_name, vr.role, vr.document_type, vr.status,
             rv.full_name AS reviewer_name, vr.reviewed_at, vr.reviewer_notes
      FROM public.verification_requests vr
      LEFT JOIN public.profiles p ON p.id = vr.user_id
      LEFT JOIN public.profiles rv ON rv.id = vr.reviewed_by
      WHERE vr.submitted_at >= ${r.from} AND vr.submitted_at < ${r.to}
      ORDER BY vr.submitted_at DESC LIMIT ${limit}`,
  },
  disputes: {
    title: "Disputes",
    description: "Complaints between platform members and how they were closed.",
    columns: [
      ["dispute_code", "Code", 0.8],
      ["created_at", "Filed", 1.1],
      ["category", "Category", 1],
      ["reporter_name", "Reporter", 1.4],
      ["respondent_name", "Against", 1.4],
      ["status", "Status", 0.9],
      ["resolution_notes", "Resolution", 2.4],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT d.dispute_code, d.created_at, d.category, COALESCE(rp.farm_name, rp.full_name) AS reporter_name,
             COALESCE(rs.farm_name, rs.full_name) AS respondent_name, d.status, d.resolution_notes
      FROM public.disputes d
      LEFT JOIN public.profiles rp ON rp.id = d.reporter_id
      LEFT JOIN public.profiles rs ON rs.id = d.respondent_id
      WHERE d.created_at >= ${r.from} AND d.created_at < ${r.to}
      ORDER BY d.created_at DESC LIMIT ${limit}`,
  },
  "audit-logs": {
    title: "Admin audit log",
    description: "Every admin action, from mobile and web.",
    columns: [
      ["created_at", "When", 1.1],
      ["admin_name", "Admin", 1.4],
      ["source", "Source", 0.6],
      ["action", "Action", 1.6],
      ["target_entity", "Target", 1.3],
      ["target_id", "Target ID", 1.6],
      ["details", "Details", 2.6],
    ],
    query: (sql, r, limit) => sql<Row[]>`
      SELECT l.created_at, COALESCE(w.full_name, p.full_name) AS admin_name, l.source, l.action, l.target_entity,
             l.target_id, l.details::text AS details
      FROM public.admin_audit_logs l
      LEFT JOIN public.profiles p ON p.id = l.admin_id
      LEFT JOIN admin_web.admin_users w ON w.id = l.web_admin_id
      WHERE l.created_at >= ${r.from} AND l.created_at < ${r.to}
      ORDER BY l.created_at DESC LIMIT ${limit}`,
  },
};

/* ── formatting ─────────────────────────────────────────────────── */

const TZ = "Asia/Colombo";

function cellText(v: Value): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    return v.toLocaleString("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/** RFC 4180 CSV. Cells starting with = + - @ are prefixed with ' so spreadsheets don't run them. */
export function toCsv(dataset: Dataset, rows: Row[]): string {
  const esc = (raw: string) => {
    const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [dataset.columns.map(([, label]) => esc(label)).join(",")];
  for (const row of rows) lines.push(dataset.columns.map(([key]) => esc(cellText(row[key]))).join(","));
  // BOM so Excel opens UTF-8 (Sinhala/Tamil names) correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** The standard PDF fonts only cover WinAnsi; replace anything else so drawing never throws. */
function pdfSafe(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.replace(/[\r\n\t]+/g, " ")) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function fit(font: PDFFont, text: string, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(text.slice(0, mid) + "…", size) <= width) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + "…";
}

export async function toPdf(
  dataset: Dataset,
  rows: Row[],
  meta: { from: string; to: string; generatedBy: string; truncated: boolean },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`TraceRoot – ${dataset.title}`);
  doc.setProducer("TraceRoot Admin");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const [W, H] = [841.89, 595.28]; // A4 landscape
  const margin = 32;
  const rowH = 15;
  const size = 7.5;
  const brand = rgb(0.122, 0.478, 0.302); // #1F7A4D
  const totalWeight = dataset.columns.reduce((a, [, , w]) => a + (w ?? 1), 0);
  const widths = dataset.columns.map(([, , w]) => ((w ?? 1) / totalWeight) * (W - margin * 2));

  let page = doc.addPage([W, H]);
  let y = H - margin;
  let pageNo = 1;

  const header = (first: boolean) => {
    if (first) {
      page.drawText(pdfSafe(bold, `TraceRoot · ${dataset.title}`), { x: margin, y: y - 14, size: 15, font: bold, color: brand });
      y -= 30;
      const sub = `${meta.from} to ${meta.to} · ${rows.length} rows${meta.truncated ? " (limit reached)" : ""} · generated by ${meta.generatedBy} on ${cellText(new Date())}`;
      page.drawText(pdfSafe(font, sub), { x: margin, y, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
      y -= 16;
    }
    page.drawRectangle({ x: margin, y: y - rowH + 4, width: W - margin * 2, height: rowH, color: rgb(0.93, 0.96, 0.94) });
    let x = margin + 3;
    dataset.columns.forEach(([, label], i) => {
      page.drawText(fit(bold, pdfSafe(bold, label), size, widths[i] - 6), { x, y: y - 7, size, font: bold, color: brand });
      x += widths[i];
    });
    y -= rowH;
  };
  const footer = () =>
    page.drawText(`Page ${pageNo}`, { x: W - margin - 40, y: margin / 2, size: 7, font, color: rgb(0.5, 0.5, 0.5) });

  header(true);
  rows.forEach((row, r) => {
    if (y - rowH < margin) {
      footer();
      page = doc.addPage([W, H]);
      pageNo += 1;
      y = H - margin;
      header(false);
    }
    if (r % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - rowH + 4, width: W - margin * 2, height: rowH, color: rgb(0.98, 0.97, 0.95) });
    }
    let x = margin + 3;
    dataset.columns.forEach(([key], i) => {
      const text = fit(font, pdfSafe(font, cellText(row[key])), size, widths[i] - 6);
      page.drawText(text, { x, y: y - 7, size, font, color: rgb(0.15, 0.15, 0.15) });
      x += widths[i];
    });
    y -= rowH;
  });
  if (rows.length === 0) page.drawText("No rows in this date range.", { x: margin, y: y - 12, size: 9, font });
  footer();
  return doc.save();
}
