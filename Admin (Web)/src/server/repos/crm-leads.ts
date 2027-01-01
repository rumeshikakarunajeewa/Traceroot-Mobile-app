import "server-only";
import { likePattern, PAGE_SIZE } from "@/lib/params";
import { adminRead } from "../query";
import { num } from "../db";

export const CRM_LEAD_TYPES = ["farmer", "buyer", "supplier", "organization"] as const;
export const CRM_LEAD_STATUSES = ["new", "contacted", "qualified", "converted", "disqualified"] as const;
export const CRM_LEAD_PRIORITIES = ["low", "normal", "high"] as const;
export const CRM_LEAD_FOLLOW_UP_FILTERS = ["all", "overdue", "today", "upcoming", "none"] as const;

export type CrmLeadType = (typeof CRM_LEAD_TYPES)[number];
export type CrmLeadStatus = (typeof CRM_LEAD_STATUSES)[number];
export type CrmLeadPriority = (typeof CRM_LEAD_PRIORITIES)[number];
export type CrmLeadFollowUpFilter = (typeof CRM_LEAD_FOLLOW_UP_FILTERS)[number];

export interface CrmLead {
  id: string;
  lead_type: CrmLeadType;
  contact_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  organization_name: string | null;
  district: string | null;
  source: string | null;
  details: string | null;
  status: CrmLeadStatus;
  priority: CrmLeadPriority;
  follow_up_date: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CrmLeadNote {
  id: string;
  note: string;
  created_at: Date;
  author_name: string | null;
}

export interface CrmLeadSummary {
  total: number;
  new: number;
  qualified: number;
  followUpsToday: number;
  overdueFollowUps: number;
}

export async function listCrmLeads(opts: {
  q: string;
  status: CrmLeadStatus | "";
  priority: CrmLeadPriority | "";
  leadType: CrmLeadType | "";
  followUp: CrmLeadFollowUpFilter;
  today: string;
  page: number;
}) {
  return adminRead(async (tx) => {
    const like = opts.q ? likePattern(opts.q.slice(0, 100)) : null;
    const status = opts.status || null;
    const priority = opts.priority || null;
    const leadType = opts.leadType || null;
    const where = tx`
      WHERE (${status}::text IS NULL OR l.status = ${status})
        AND (${priority}::text IS NULL OR l.priority = ${priority})
        AND (${leadType}::text IS NULL OR l.lead_type = ${leadType})
        AND (
          ${opts.followUp}::text = 'all'
          OR (${opts.followUp}::text = 'overdue' AND l.follow_up_date < ${opts.today}::date
              AND l.status NOT IN ('converted', 'disqualified'))
          OR (${opts.followUp}::text = 'today' AND l.follow_up_date = ${opts.today}::date
              AND l.status NOT IN ('converted', 'disqualified'))
          OR (${opts.followUp}::text = 'upcoming' AND l.follow_up_date > ${opts.today}::date
              AND l.status NOT IN ('converted', 'disqualified'))
          OR (${opts.followUp}::text = 'none' AND l.follow_up_date IS NULL
              AND l.status NOT IN ('converted', 'disqualified'))
        )
        AND (
          ${like}::text IS NULL
          OR l.contact_name ILIKE ${like}
          OR l.contact_email ILIKE ${like}
          OR l.contact_phone ILIKE ${like}
          OR l.organization_name ILIKE ${like}
          OR l.district ILIKE ${like}
        )
    `;
    const from = tx`FROM admin_web.crm_leads l ${where}`;
    const [countRow] = await tx<{ n: string }[]>`SELECT COUNT(*) AS n ${from}`;
    const total = num(countRow.n);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(opts.page, pages);

    const rows = await tx<CrmLead[]>`
        SELECT l.id, l.lead_type, l.contact_name, l.contact_email, l.contact_phone,
               l.organization_name, l.district, l.source, l.details, l.status, l.priority,
               l.follow_up_date::text AS follow_up_date, l.created_at, l.updated_at
        ${from}
        ORDER BY l.follow_up_date ASC NULLS LAST, l.created_at DESC
        LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}
      `;
    return { rows, total, page };
  });
}

export async function getCrmLeadSummary(today: string): Promise<CrmLeadSummary> {
  return adminRead(async (tx) => {
    const [row] = await tx<{
      total: string;
      new_count: string;
      qualified: string;
      follow_ups_today: string;
      overdue_follow_ups: string;
    }[]>`
      SELECT COUNT(*) AS total,
             COUNT(*) FILTER (WHERE status = 'new') AS new_count,
             COUNT(*) FILTER (WHERE status = 'qualified') AS qualified,
             COUNT(*) FILTER (
               WHERE follow_up_date = ${today}::date
                 AND status NOT IN ('converted', 'disqualified')
             ) AS follow_ups_today,
             COUNT(*) FILTER (
               WHERE follow_up_date < ${today}::date
                 AND status NOT IN ('converted', 'disqualified')
             ) AS overdue_follow_ups
      FROM admin_web.crm_leads
    `;
    return {
      total: num(row.total),
      new: num(row.new_count),
      qualified: num(row.qualified),
      followUpsToday: num(row.follow_ups_today),
      overdueFollowUps: num(row.overdue_follow_ups),
    };
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getCrmLead(id: string): Promise<{ lead: CrmLead; notes: CrmLeadNote[] } | null> {
  if (!UUID_RE.test(id)) return null;

  return adminRead(async (tx) => {
    const [[lead], notes] = await Promise.all([
      tx<CrmLead[]>`
        SELECT id, lead_type, contact_name, contact_email, contact_phone,
               organization_name, district, source, details, status, priority,
               follow_up_date::text AS follow_up_date, created_at, updated_at
        FROM admin_web.crm_leads
        WHERE id = ${id}::uuid
      `,
      tx<CrmLeadNote[]>`
        SELECT n.id, n.note, n.created_at, a.full_name AS author_name
        FROM admin_web.crm_lead_notes n
        LEFT JOIN admin_web.admin_users a ON a.id = n.created_by
        WHERE n.lead_id = ${id}::uuid
        ORDER BY n.created_at DESC
        LIMIT 100
      `,
    ]);
    return lead ? { lead, notes } : null;
  });
}
