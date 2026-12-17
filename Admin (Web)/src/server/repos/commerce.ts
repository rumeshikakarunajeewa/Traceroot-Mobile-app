import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

/* Marketplace listings, buyer orders, supplier orders and the supplier catalogue. */

export interface ListingRow {
  id: string;
  title: string;
  category: string | null;
  price_per_unit: string | null;
  unit: string | null;
  available_qty: string | null;
  is_active: boolean;
  agreement_only: boolean;
  created_at: Date;
  harvest_id: string;
  crop_name: string | null;
  farmer_id: string;
  farmer_name: string | null;
  orders: string;
}

export async function listListings(opts: { q: string; state: string; section: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const where = sql`
    WHERE (${like}::text IS NULL OR l.title ILIKE ${like} OR h.crop_name ILIKE ${like}
           OR p.full_name ILIKE ${like} OR p.farm_name ILIKE ${like})
      ${opts.state === "live" ? sql`AND l.is_active` : opts.state === "paused" ? sql`AND NOT COALESCE(l.is_active, FALSE)` : sql``}
      ${opts.section === "sale" ? sql`AND NOT l.agreement_only` : opts.section === "agreement" ? sql`AND l.agreement_only` : sql``}
  `;
  const [rows, [count]] = await Promise.all([
    sql<ListingRow[]>`
      SELECT l.id, l.title, l.category, l.price_per_unit, l.unit, l.available_qty,
             COALESCE(l.is_active, FALSE) AS is_active, l.agreement_only, l.created_at,
             l.harvest_id, h.crop_name, l.farmer_id, COALESCE(p.farm_name, p.full_name) AS farmer_name,
             (SELECT COUNT(*) FROM public.orders o WHERE o.crop_id = l.harvest_id) AS orders
      FROM public.harvest_listings l
      LEFT JOIN public.harvests h ON h.id = l.harvest_id
      LEFT JOIN public.profiles p ON p.id = l.farmer_id
      ${where}
      ORDER BY l.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n FROM public.harvest_listings l
      LEFT JOIN public.harvests h ON h.id = l.harvest_id
      LEFT JOIN public.profiles p ON p.id = l.farmer_id
      ${where}
    `,
  ]);
  return { rows, total: num(count.n) };
}

export const ORDER_STATUS_GROUPS: Record<string, string[]> = {
  open: ["new", "Pending"],
  confirmed: ["accepted", "confirmed", "processing", "Growing"],
  shipping: ["ready", "in_transit"],
  delivered: ["delivered"],
  closed: ["declined", "cancelled"],
};

export interface OrderRow {
  id: string;
  status: string;
  quantity: string;
  unit: string;
  unit_price: string;
  total_price: string;
  invoice_number: string | null;
  decline_reason: string | null;
  buyer_notes: string | null;
  created_at: Date;
  updated_at: Date | null;
  crop_id: string | null;
  crop_name: string | null;
  buyer_id: string | null;
  buyer_name: string | null;
  farmer_id: string | null;
  farmer_name: string | null;
}

export async function listOrders(opts: { q: string; group: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const statuses = ORDER_STATUS_GROUPS[opts.group] ?? null;
  const where = sql`
    WHERE (${like}::text IS NULL OR o.id ILIKE ${like} OR o.invoice_number ILIKE ${like}
           OR h.crop_name ILIKE ${like} OR b.full_name ILIKE ${like} OR f.full_name ILIKE ${like}
           OR f.farm_name ILIKE ${like})
      ${statuses ? sql`AND o.status IN ${sql(statuses)}` : sql``}
  `;
  const [rows, [agg]] = await Promise.all([
    sql<OrderRow[]>`
      SELECT o.id, o.status, o.quantity, o.unit, o.unit_price, o.total_price, o.invoice_number,
             o.decline_reason, o.buyer_notes, o.created_at, o.updated_at, o.crop_id, h.crop_name,
             o.buyer_id, b.full_name AS buyer_name, o.farmer_id, COALESCE(f.farm_name, f.full_name) AS farmer_name
      FROM public.orders o
      LEFT JOIN public.harvests h ON h.id = o.crop_id
      LEFT JOIN public.profiles b ON b.id = o.buyer_id
      LEFT JOIN public.profiles f ON f.id = o.farmer_id
      ${where}
      ORDER BY o.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n, COALESCE(SUM(o.total_price), 0) AS value
      FROM public.orders o
      LEFT JOIN public.harvests h ON h.id = o.crop_id
      LEFT JOIN public.profiles b ON b.id = o.buyer_id
      LEFT JOIN public.profiles f ON f.id = o.farmer_id
      ${where}
    `,
  ]);
  return { rows, total: num(agg.n), value: num(agg.value) };
}

export interface SupplierOrderRow {
  id: string;
  status: string;
  items: unknown;
  total_amount: string;
  notes: string | null;
  created_at: Date;
  farmer_id: string;
  farmer_name: string | null;
  supplier_id: string;
  supplier_name: string | null;
}

export async function listSupplierOrders(opts: { q: string; status: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const status = opts.status || null;
  const where = sql`
    WHERE (${status}::text IS NULL OR so.status = ${status})
      AND (${like}::text IS NULL OR f.full_name ILIKE ${like} OR f.farm_name ILIKE ${like}
           OR s.full_name ILIKE ${like} OR so.id::text ILIKE ${like})
  `;
  const [rows, [agg]] = await Promise.all([
    sql<SupplierOrderRow[]>`
      SELECT so.id, so.status, so.items, so.total_amount, so.notes, so.created_at,
             so.farmer_id, COALESCE(f.farm_name, f.full_name) AS farmer_name,
             so.supplier_id, s.full_name AS supplier_name
      FROM public.supplier_orders so
      LEFT JOIN public.profiles f ON f.id = so.farmer_id
      LEFT JOIN public.profiles s ON s.id = so.supplier_id
      ${where}
      ORDER BY so.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`
      SELECT COUNT(*) AS n, COALESCE(SUM(so.total_amount), 0) AS value
      FROM public.supplier_orders so
      LEFT JOIN public.profiles f ON f.id = so.farmer_id
      LEFT JOIN public.profiles s ON s.id = so.supplier_id
      ${where}
    `,
  ]);
  return { rows, total: num(agg.n), value: num(agg.value) };
}

export interface CatalogueRow {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: string;
  unit: string;
  stock_qty: number | null;
  image_url: string | null;
  is_available: boolean;
  created_at: Date;
  supplier_id: string;
  supplier_name: string | null;
}

export async function listCatalogue(opts: { q: string; category: string; state: string; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const category = opts.category || null;
  const where = sql`
    WHERE (${category}::text IS NULL OR c.category = ${category})
      AND (${like}::text IS NULL OR c.name ILIKE ${like} OR c.description ILIKE ${like} OR s.full_name ILIKE ${like})
      ${opts.state === "available" ? sql`AND c.is_available IS NOT FALSE` : opts.state === "hidden" ? sql`AND c.is_available = FALSE` : opts.state === "out" ? sql`AND COALESCE(c.stock_qty, 0) <= 0` : sql``}
  `;
  const [rows, [count]] = await Promise.all([
    sql<CatalogueRow[]>`
      SELECT c.id, c.name, c.category, c.description, c.price, c.unit, c.stock_qty, c.image_url,
             c.is_available IS NOT FALSE AS is_available, c.created_at, c.supplier_id, s.full_name AS supplier_name
      FROM public.catalogue_items c
      LEFT JOIN public.profiles s ON s.id = c.supplier_id
      ${where}
      ORDER BY c.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n FROM public.catalogue_items c LEFT JOIN public.profiles s ON s.id = c.supplier_id ${where}`,
  ]);
  return { rows, total: num(count.n) };
}
