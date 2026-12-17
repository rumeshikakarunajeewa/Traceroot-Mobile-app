import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

/* Supplier buy-back projects (programs, applications, agreements) and farmer↔buyer agreements. */

export interface ProgramRow {
  id: string;
  program_code: string;
  crop_name: string;
  buyback_price: string;
  unit: string;
  expected_volume_kg: string;
  max_farmers: number;
  enrolled_farmers: number;
  status: string;
  included_inputs: string[] | null;
  created_at: Date;
  supplier_id: string;
  supplier_name: string | null;
  applications: string;
  open_agreements: string;
}

export async function listPrograms(opts: { q: string; status: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const where = sql`
    WHERE (${status}::text IS NULL OR b.status = ${status})
      AND (${like}::text IS NULL OR b.program_code ILIKE ${like} OR b.crop_name ILIKE ${like} OR s.full_name ILIKE ${like})
  `;
  const [rows, [count]] = await Promise.all([
    sql<ProgramRow[]>`
      SELECT b.id, b.program_code, b.crop_name, b.buyback_price, b.unit, b.expected_volume_kg,
             b.max_farmers, b.enrolled_farmers, b.status, b.included_inputs, b.created_at,
             b.supplier_id, s.full_name AS supplier_name,
             (SELECT COUNT(*) FROM public.buyback_project_applications a WHERE a.program_id = b.id) AS applications,
             (SELECT COUNT(*) FROM public.buyback_agreements g
               WHERE g.program_id = b.id AND g.status IN ('pending', 'active')) AS open_agreements
      FROM public.buyback_programs b
      LEFT JOIN public.profiles s ON s.id = b.supplier_id
      ${where}
      ORDER BY b.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n FROM public.buyback_programs b LEFT JOIN public.profiles s ON s.id = b.supplier_id ${where}`,
  ]);
  return { rows, total: num(count.n) };
}

export interface ApplicationRow {
  id: string;
  status: string;
  requested_quantity: string;
  notes: string | null;
  created_at: Date;
  program_id: string;
  program_code: string | null;
  crop_name: string | null;
  unit: string | null;
  farmer_id: string;
  farmer_name: string | null;
  supplier_id: string;
  supplier_name: string | null;
}

export async function listApplications(opts: { q: string; status: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const where = sql`
    WHERE (${status}::text IS NULL OR a.status = ${status})
      AND (${like}::text IS NULL OR b.program_code ILIKE ${like} OR b.crop_name ILIKE ${like}
           OR f.full_name ILIKE ${like} OR s.full_name ILIKE ${like})
  `;
  const from = sql`
    FROM public.buyback_project_applications a
    LEFT JOIN public.buyback_programs b ON b.id = a.program_id
    LEFT JOIN public.profiles f ON f.id = a.farmer_id
    LEFT JOIN public.profiles s ON s.id = a.supplier_id
  `;
  const [rows, [count]] = await Promise.all([
    sql<ApplicationRow[]>`
      SELECT a.id, a.status, a.requested_quantity, a.notes, a.created_at,
             a.program_id, b.program_code, b.crop_name, b.unit,
             a.farmer_id, COALESCE(f.farm_name, f.full_name) AS farmer_name,
             a.supplier_id, s.full_name AS supplier_name
      ${from} ${where}
      ORDER BY a.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n ${from} ${where}`,
  ]);
  return { rows, total: num(count.n) };
}

export interface BuybackAgreementRow {
  id: string;
  agreement_code: string;
  crop_name: string;
  target_quantity: string;
  unit: string;
  agreed_price: string;
  total_commitment: string;
  deadline: Date | null;
  status: string;
  created_at: Date;
  program_code: string | null;
  farmer_id: string;
  farmer_name: string | null;
  supplier_id: string;
  supplier_name: string | null;
}

export async function listBuybackAgreements(opts: { q: string; status: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const where = sql`
    WHERE (${status}::text IS NULL OR g.status = ${status})
      AND (${like}::text IS NULL OR g.agreement_code ILIKE ${like} OR g.crop_name ILIKE ${like}
           OR f.full_name ILIKE ${like} OR s.full_name ILIKE ${like})
  `;
  const from = sql`
    FROM public.buyback_agreements g
    LEFT JOIN public.buyback_programs b ON b.id = g.program_id
    LEFT JOIN public.profiles f ON f.id = g.farmer_id
    LEFT JOIN public.profiles s ON s.id = g.supplier_id
  `;
  const [rows, [count]] = await Promise.all([
    sql<BuybackAgreementRow[]>`
      SELECT g.id, g.agreement_code, g.crop_name, g.target_quantity, g.unit, g.agreed_price,
             g.total_commitment, g.deadline, g.status, g.created_at, b.program_code,
             g.farmer_id, COALESCE(f.farm_name, f.full_name) AS farmer_name,
             g.supplier_id, s.full_name AS supplier_name
      ${from} ${where}
      ORDER BY g.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n ${from} ${where}`,
  ]);
  return { rows, total: num(count.n) };
}

export const AGREEMENT_STATUSES = ["pending", "accepted", "delivered", "completed", "rejected", "cancelled"] as const;

export interface FarmerBuyerAgreementRow {
  id: string;
  status: string;
  crop_required: string;
  quantity: string;
  unit: string;
  price_agreed: string | null;
  payment_terms: string | null;
  delivery_date: Date | null;
  delivery_location: string | null;
  agreement_start_date: Date | null;
  agreement_end_date: Date | null;
  created_at: Date;
  accepted_at: Date | null;
  listing_id: string | null;
  listing_title: string | null;
  farmer_id: string | null;
  farmer_name: string | null;
  buyer_id: string;
  buyer_name: string | null;
  open_cancellation: boolean;
}

export async function listFarmerBuyerAgreements(opts: { q: string; status: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const where = sql`
    WHERE c.listing_id IS NOT NULL
      AND (${status}::text IS NULL OR c.status = ${status})
      AND (${like}::text IS NULL OR c.crop_required ILIKE ${like} OR l.title ILIKE ${like}
           OR f.full_name ILIKE ${like} OR f.farm_name ILIKE ${like} OR b.full_name ILIKE ${like})
  `;
  const from = sql`
    FROM public.contracts c
    LEFT JOIN public.harvest_listings l ON l.id = c.listing_id
    LEFT JOIN public.profiles f ON f.id = c.farmer_id
    LEFT JOIN public.profiles b ON b.id = c.buyer_id
  `;
  const [rows, [count], totals] = await Promise.all([
    sql<FarmerBuyerAgreementRow[]>`
      SELECT c.id, c.status, c.crop_required, c.quantity, c.unit, c.price_agreed, c.payment_terms,
             c.delivery_date, c.delivery_location, c.agreement_start_date, c.agreement_end_date,
             c.created_at, c.accepted_at, c.listing_id, l.title AS listing_title,
             c.farmer_id, COALESCE(f.farm_name, f.full_name) AS farmer_name,
             c.buyer_id, b.full_name AS buyer_name,
             EXISTS (SELECT 1 FROM public.agreement_cancellations x
                     WHERE x.contract_id = c.id AND x.status = 'pending') AS open_cancellation
      ${from} ${where}
      ORDER BY c.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n ${from} ${where}`,
    sql<{ status: string; n: string }[]>`
      SELECT status, COUNT(*) AS n FROM public.contracts WHERE listing_id IS NOT NULL GROUP BY status
    `,
  ]);
  const byStatus = Object.fromEntries(totals.map((t) => [t.status, num(t.n)]));
  return { rows, total: num(count.n), byStatus };
}
