import "server-only";
import { db, num } from "../db";
import { likePattern, PAGE_SIZE } from "@/lib/params";

export interface ReportSummary {
  newMembers: Record<string, number>;
  orders: { count: number; value: number; delivered: number; cancelled: number };
  supplierOrders: { count: number; value: number };
  records: { count: number; corrections: number; farmers: number };
  agreements: { requested: number; accepted: number };
  disputes: { filed: number; closed: number };
  verifications: { submitted: number; approved: number; rejected: number };
  topCrops: { crop: string; orders: number; value: number }[];
  leads: {
    created: number;
    new: number;
    contacted: number;
    qualified: number;
    converted: number;
    disqualified: number;
    highPriority: number;
    dueToday: number;
    overdue: number;
  };
}

export async function getReportSummary(from: string, to: string, today: string): Promise<ReportSummary> {
  const sql = db();
  const [members, orders, so, records, agreements, disputes, verifications, crops, leads, leadFollowUps] = await Promise.all([
    sql<{ role: string; n: string }[]>`
      SELECT role, COUNT(*) AS n FROM public.profiles
      WHERE role IN ('farmer', 'buyer', 'supplier') AND created_at >= ${from} AND created_at < ${to}
      GROUP BY role`,
    sql`
      SELECT COUNT(*) AS n, COALESCE(SUM(total_price) FILTER (WHERE status NOT IN ('declined', 'cancelled')), 0) AS value,
             COUNT(*) FILTER (WHERE status = 'delivered') AS delivered,
             COUNT(*) FILTER (WHERE status IN ('declined', 'cancelled')) AS cancelled
      FROM public.orders WHERE created_at >= ${from} AND created_at < ${to}`,
    sql`
      SELECT COUNT(*) AS n, COALESCE(SUM(total_amount) FILTER (WHERE status <> 'cancelled'), 0) AS value
      FROM public.supplier_orders WHERE created_at >= ${from} AND created_at < ${to}`,
    sql`
      SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE is_correction) AS corrections, COUNT(DISTINCT farmer_id) AS farmers
      FROM public.cultivation_records WHERE recorded_at >= ${from} AND recorded_at < ${to}`,
    sql`
      SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE status IN ('accepted', 'delivered', 'completed')) AS accepted
      FROM public.contracts WHERE listing_id IS NOT NULL AND created_at >= ${from} AND created_at < ${to}`,
    sql`
      SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE status IN ('resolved', 'dismissed')) AS closed
      FROM public.disputes WHERE created_at >= ${from} AND created_at < ${to}`,
    sql`
      SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE status = 'approved') AS approved,
             COUNT(*) FILTER (WHERE status = 'rejected') AS rejected
      FROM public.verification_requests WHERE role = 'supplier' AND submitted_at >= ${from} AND submitted_at < ${to}`,
    sql<{ crop: string; n: string; value: string }[]>`
      SELECT COALESCE(h.crop_name, 'Unknown') AS crop, COUNT(*) AS n, COALESCE(SUM(o.total_price), 0) AS value
      FROM public.orders o LEFT JOIN public.harvests h ON h.id = o.crop_id
      WHERE o.created_at >= ${from} AND o.created_at < ${to} AND o.status NOT IN ('declined', 'cancelled')
      GROUP BY 1 ORDER BY value DESC LIMIT 5`,
    sql`
      SELECT COUNT(*) AS created,
             COUNT(*) FILTER (WHERE status = 'new') AS new_leads,
             COUNT(*) FILTER (WHERE status = 'contacted') AS contacted,
             COUNT(*) FILTER (WHERE status = 'qualified') AS qualified,
             COUNT(*) FILTER (WHERE status = 'converted') AS converted,
             COUNT(*) FILTER (WHERE status = 'disqualified') AS disqualified,
             COUNT(*) FILTER (WHERE priority = 'high') AS high_priority
      FROM admin_web.crm_leads
      WHERE created_at >= ${from} AND created_at < ${to}`,
    sql`
      SELECT COUNT(*) FILTER (
               WHERE follow_up_date = ${today}::date
                 AND status NOT IN ('converted', 'disqualified')
             ) AS due_today,
             COUNT(*) FILTER (
               WHERE follow_up_date < ${today}::date
                 AND status NOT IN ('converted', 'disqualified')
             ) AS overdue
      FROM admin_web.crm_leads`,
  ]);
  return {
    newMembers: Object.fromEntries(members.map((m) => [m.role, num(m.n)])),
    orders: { count: num(orders[0].n), value: num(orders[0].value), delivered: num(orders[0].delivered), cancelled: num(orders[0].cancelled) },
    supplierOrders: { count: num(so[0].n), value: num(so[0].value) },
    records: { count: num(records[0].n), corrections: num(records[0].corrections), farmers: num(records[0].farmers) },
    agreements: { requested: num(agreements[0].n), accepted: num(agreements[0].accepted) },
    disputes: { filed: num(disputes[0].n), closed: num(disputes[0].closed) },
    verifications: { submitted: num(verifications[0].n), approved: num(verifications[0].approved), rejected: num(verifications[0].rejected) },
    topCrops: crops.map((c) => ({ crop: c.crop, orders: num(c.n), value: num(c.value) })),
    leads: {
      created: num(leads[0].created),
      new: num(leads[0].new_leads),
      contacted: num(leads[0].contacted),
      qualified: num(leads[0].qualified),
      converted: num(leads[0].converted),
      disqualified: num(leads[0].disqualified),
      highPriority: num(leads[0].high_priority),
      dueToday: num(leadFollowUps[0].due_today),
      overdue: num(leadFollowUps[0].overdue),
    },
  };
}

export interface AuditRow {
  id: string;
  created_at: Date;
  action: string;
  target_entity: string;
  target_id: string | null;
  details: Record<string, unknown> | null;
  source: string;
  admin_id: string;
  profile_name: string | null;
  web_admin_name: string | null;
  web_admin_email: string | null;
}

export async function listAuditLogs(opts: { q: string; source: string; entity: string; from: string | null; to: string | null; page: number }) {
  const sql = db();
  const like = opts.q ? likePattern(opts.q) : null;
  const source = opts.source || null;
  const entity = opts.entity || null;
  const where = sql`
    WHERE (${source}::text IS NULL OR l.source = ${source})
      AND (${entity}::text IS NULL OR l.target_entity = ${entity})
      AND (${opts.from}::timestamptz IS NULL OR l.created_at >= ${opts.from})
      AND (${opts.to}::timestamptz IS NULL OR l.created_at < ${opts.to})
      AND (${like}::text IS NULL OR l.action ILIKE ${like} OR l.target_id ILIKE ${like}
           OR l.details::text ILIKE ${like} OR w.full_name ILIKE ${like} OR w.email ILIKE ${like} OR p.full_name ILIKE ${like})
  `;
  const from = sql`
    FROM public.admin_audit_logs l
    LEFT JOIN public.profiles p ON p.id = l.admin_id
    LEFT JOIN admin_web.admin_users w ON w.id = l.web_admin_id
  `;
  const [rows, [count], entities] = await Promise.all([
    sql<AuditRow[]>`
      SELECT l.id, l.created_at, l.action, l.target_entity, l.target_id, l.details, l.source, l.admin_id,
             p.full_name AS profile_name, w.full_name AS web_admin_name, w.email AS web_admin_email
      ${from} ${where}
      ORDER BY l.created_at DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
    `,
    sql`SELECT COUNT(*) AS n ${from} ${where}`,
    sql<{ target_entity: string }[]>`SELECT DISTINCT target_entity FROM public.admin_audit_logs ORDER BY 1`,
  ]);
  return { rows, total: num(count.n), entities: entities.map((e) => e.target_entity) };
}
