import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface RecordRow {
  id: string;
  trace_id: string;
  harvest_id: string;
  farmer_id: string;
  stage: string;
  activity_type: string;
  notes: string | null;
  inputs_used: any;
  photo_url: string | null;
  location_name: string | null;
  latitude: string | null;
  longitude: string | null;
  sync_status: string | null;
  recorded_at: Date;
  is_correction: boolean;
  corrects_id: string | null;
  corrects_trace_id: string | null;
  integrity_hash: string | null;
  crop_name: string | null;
  farmer_name: string | null;
}

export async function listRecords(opts: { q: string; stage: string; kind: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const stage = opts.stage || null;
  const where = sql`
    WHERE (${like}::text IS NULL OR cr.trace_id ILIKE ${like} OR cr.activity_type ILIKE ${like}
           OR cr.location_name ILIKE ${like} OR h.crop_name ILIKE ${like}
           OR p.full_name ILIKE ${like} OR p.farm_name ILIKE ${like})
      AND (${stage}::text IS NULL OR cr.stage = ${stage})
      ${opts.kind === "corrections" ? sql`AND cr.is_correction` : sql``}
      ${opts.kind === "pending" ? sql`AND cr.sync_status = 'pending'` : sql``}
      ${opts.kind === "invalid" ? sql`AND (cr.integrity_hash IS NULL OR cr.integrity_hash !~* '^[0-9a-f]{64}$')` : sql``}
  `;
  const [rows, [count]] = await Promise.all([
    sql<RecordRow[]>`
      SELECT cr.id, cr.trace_id, cr.harvest_id, cr.farmer_id, cr.stage, cr.activity_type, cr.notes,
             cr.inputs_used, cr.photo_url, cr.location_name, cr.latitude, cr.longitude, cr.sync_status,
             cr.recorded_at, COALESCE(cr.is_correction, FALSE) AS is_correction, cr.corrects_id,
             orig.trace_id AS corrects_trace_id, cr.integrity_hash,
             h.crop_name, COALESCE(p.farm_name, p.full_name) AS farmer_name
      FROM public.cultivation_records cr
      LEFT JOIN public.harvests h ON h.id = cr.harvest_id
      LEFT JOIN public.profiles p ON p.id = cr.farmer_id
      LEFT JOIN public.cultivation_records orig ON orig.id = cr.corrects_id
      ${where}
      ORDER BY cr.recorded_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n
      FROM public.cultivation_records cr
      LEFT JOIN public.harvests h ON h.id = cr.harvest_id
      LEFT JOIN public.profiles p ON p.id = cr.farmer_id
      ${where}
    `,
  ]);
  return { rows, total: num(count.n) };
}

export interface HarvestRow {
  id: string;
  crop_name: string;
  crop_emoji: string | null;
  farming_type: string;
  status: string;
  current_stage: string;
  planted_date: Date | null;
  expected_harvest_date: Date | null;
  is_listed: boolean;
  created_at: Date;
  farmer_id: string;
  farmer_name: string | null;
  records: string;
  photos: string;
  qr_status: string | null;
}

export async function listHarvests(opts: { q: string; status: string; stage: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const stage = opts.stage || null;
  const where = sql`
    WHERE (${like}::text IS NULL OR h.crop_name ILIKE ${like} OR p.full_name ILIKE ${like}
           OR p.farm_name ILIKE ${like} OR h.id::text ILIKE ${like})
      AND (${status}::text IS NULL OR h.status = ${status})
      AND (${stage}::text IS NULL OR h.current_stage = ${stage})
  `;
  const [rows, [count]] = await Promise.all([
    sql<HarvestRow[]>`
      SELECT h.id, h.crop_name, h.crop_emoji, h.farming_type, h.status, h.current_stage, h.planted_date,
             h.expected_harvest_date, COALESCE(h.is_listed, FALSE) AS is_listed, h.created_at, h.farmer_id,
             COALESCE(p.farm_name, p.full_name) AS farmer_name,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = h.id) AS records,
             (SELECT COUNT(*) FROM public.cultivation_records cr WHERE cr.harvest_id = h.id AND cr.photo_url IS NOT NULL) AS photos,
             (SELECT q.status FROM public.trace_qr_requests q WHERE q.harvest_id = h.id ORDER BY q.created_at DESC LIMIT 1) AS qr_status
      FROM public.harvests h
      LEFT JOIN public.profiles p ON p.id = h.farmer_id
      ${where}
      ORDER BY h.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n FROM public.harvests h LEFT JOIN public.profiles p ON p.id = h.farmer_id ${where}
    `,
  ]);
  return { rows, total: num(count.n) };
}

export async function getHarvest(id: string) {
  const sql = db();
  const [harvest] = await sql<Record<string, any>[]>`
    SELECT h.*, COALESCE(p.farm_name, p.full_name) AS farmer_name, p.email AS farmer_email,
           p.district AS farmer_district, p.is_verified AS farmer_verified
    FROM public.harvests h
    LEFT JOIN public.profiles p ON p.id = h.farmer_id
    WHERE h.id = ${id}
  `;
  if (!harvest) return null;

  const [records, listings, qr, orders, contracts] = await Promise.all([
    sql<Record<string, any>[]>`
      SELECT * FROM public.cultivation_records WHERE harvest_id = ${id} ORDER BY recorded_at ASC
    `,
    sql`
      SELECT id, title, price_per_unit, unit, available_qty, is_active, agreement_only, created_at
      FROM public.harvest_listings WHERE harvest_id = ${id} ORDER BY created_at DESC
    `,
    sql`
      SELECT q.*, rv.full_name AS reviewer_name
      FROM public.trace_qr_requests q LEFT JOIN public.profiles rv ON rv.id = q.reviewed_by
      WHERE q.harvest_id = ${id} ORDER BY q.created_at DESC
    `,
    sql`SELECT COUNT(*) AS n, COALESCE(SUM(total_price), 0) AS value FROM public.orders WHERE crop_id = ${id}`,
    sql`SELECT COUNT(*) AS n FROM public.contracts WHERE harvest_id = ${id}`,
  ]);

  return {
    harvest,
    records,
    listings,
    qr,
    orders: { count: num(orders[0]?.n), value: num(orders[0]?.value) },
    contracts: num(contracts[0]?.n),
  };
}
