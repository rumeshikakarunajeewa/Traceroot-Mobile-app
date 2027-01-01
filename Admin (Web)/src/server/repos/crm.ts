import "server-only";
import { num } from "../db";
import { adminRead } from "../query";

export interface CrmMonthlyActivity {
  month: string;
  agreements: number;
  orders: number;
}

export interface CrmMemberGrowth {
  month: string;
  farmers: number;
  buyers: number;
  suppliers: number;
}

export type CrmRegistrationRange = "3m" | "6m" | "12m";

export type CrmRelationshipActivityKind =
  | "farmer_buyer_agreement"
  | "buyer_order"
  | "supplier_order"
  | "buyback_application"
  | "buyback_agreement";

export interface CrmRelationshipActivity {
  id: string;
  kind: CrmRelationshipActivityKind;
  reference: string;
  title: string;
  status: string;
  created_at: Date;
  partyOneId: string | null;
  partyOneName: string | null;
  partyOneRole: "Farmer" | "Buyer" | "Supplier";
  partyTwoId: string | null;
  partyTwoName: string | null;
  partyTwoRole: "Farmer" | "Buyer" | "Supplier";
}

export interface CrmActivityDateRange {
  from: string;
  toExclusive: string;
}

export interface CrmOverview {
  contacts: {
    total: number;
    farmers: number;
    buyers: number;
    suppliers: number;
  };
  openAgreements: number;
  agreementsLast30Days: number;
  ordersLast30Days: number;
  supplierOrdersLast30Days: number;
  buybacks: {
    activePrograms: number;
    pendingApplications: number;
    openAgreements: number;
  };
  queues: {
    pendingSupplierVerifications: number;
    pendingQrApprovals: number;
    pendingBuybackCancellations: number;
    pendingAgreementCancellations: number;
    openDisputes: number;
  };
  memberGrowth: CrmMemberGrowth[];
  monthlyActivity: CrmMonthlyActivity[];
  relationshipActivity: CrmRelationshipActivity[];
}

export async function getCrmOverview(
  registrationRange: CrmRegistrationRange,
  activityDateRange: CrmActivityDateRange,
): Promise<CrmOverview> {
  const rangeMonths = { "3m": 3, "6m": 6, "12m": 12 }[registrationRange];

  return adminRead(async (tx) => {
    const [
      [contacts],
      [agreements],
      [orders],
      [supplierOrders],
      [buybacks],
      [queues],
      memberGrowth,
      monthlyActivity,
      relationshipActivity,
    ] = await Promise.all([
      tx<{
        total: string;
        farmers: string;
        buyers: string;
        suppliers: string;
      }[]>`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE role = 'farmer') AS farmers,
               COUNT(*) FILTER (WHERE role = 'buyer') AS buyers,
               COUNT(*) FILTER (WHERE role = 'supplier') AS suppliers
        FROM public.profiles
        WHERE role IN ('farmer', 'buyer', 'supplier')
      `,
      tx<{ open: string; last_30_days: string }[]>`
        SELECT COUNT(*) FILTER (WHERE status IN ('pending', 'accepted', 'delivered')) AS open,
               COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days') AS last_30_days
        FROM public.contracts
        WHERE listing_id IS NOT NULL
      `,
      tx<{ last_30_days: string }[]>`
        SELECT COUNT(*) AS last_30_days
        FROM public.orders
        WHERE created_at >= NOW() - INTERVAL '30 days'
      `,
      tx<{ last_30_days: string }[]>`
        SELECT COUNT(*) AS last_30_days
        FROM public.supplier_orders
        WHERE created_at >= NOW() - INTERVAL '30 days'
      `,
      tx<{
        active_programs: string;
        pending_applications: string;
        open_agreements: string;
      }[]>`
        SELECT
          (SELECT COUNT(*) FROM public.buyback_programs WHERE status = 'active') AS active_programs,
          (SELECT COUNT(*) FROM public.buyback_project_applications WHERE status = 'pending') AS pending_applications,
          (SELECT COUNT(*) FROM public.buyback_agreements WHERE status IN ('pending', 'active')) AS open_agreements
      `,
      tx<{
        pending_supplier_verifications: string;
        pending_qr_approvals: string;
        pending_buyback_cancellations: string;
        pending_agreement_cancellations: string;
        open_disputes: string;
      }[]>`
        SELECT
          (SELECT COUNT(*)
             FROM public.verification_requests vr
             JOIN public.profiles p ON p.id = vr.user_id
            WHERE vr.role = 'supplier' AND p.role = 'supplier' AND vr.status = 'pending')
            AS pending_supplier_verifications,
          (SELECT COUNT(*) FROM public.trace_qr_requests WHERE status = 'pending')
            AS pending_qr_approvals,
          (SELECT COUNT(*) FROM public.cancellation_requests WHERE status = 'pending')
            AS pending_buyback_cancellations,
          (SELECT COUNT(*) FROM public.agreement_cancellations WHERE status = 'pending')
            AS pending_agreement_cancellations,
          (SELECT COUNT(*) FROM public.disputes WHERE status IN ('open', 'under_investigation'))
            AS open_disputes
      `,
      tx<{
        month: string;
        farmers: string;
        buyers: string;
        suppliers: string;
      }[]>`
        WITH bounds AS (
          SELECT date_trunc('month', NOW() AT TIME ZONE 'Asia/Colombo') AS current_month,
                 ${rangeMonths}::int AS months
        ),
        months AS (
          SELECT generate_series(
            current_month - ((months - 1) * INTERVAL '1 month'),
            current_month,
            INTERVAL '1 month'
          ) AS month
          FROM bounds
        ),
        member_counts AS (
          SELECT date_trunc('month', p.created_at AT TIME ZONE 'Asia/Colombo') AS month,
                 COUNT(*) FILTER (WHERE p.role = 'farmer') AS farmers,
                 COUNT(*) FILTER (WHERE p.role = 'buyer') AS buyers,
                 COUNT(*) FILTER (WHERE p.role = 'supplier') AS suppliers
          FROM public.profiles p
          CROSS JOIN bounds b
          WHERE p.role IN ('farmer', 'buyer', 'supplier')
            AND p.created_at >= (
              b.current_month - ((b.months - 1) * INTERVAL '1 month')
            ) AT TIME ZONE 'Asia/Colombo'
            AND p.created_at < NOW()
          GROUP BY 1
        )
        SELECT to_char(m.month, 'YYYY-MM') AS month,
               COALESCE(c.farmers, 0) AS farmers,
               COALESCE(c.buyers, 0) AS buyers,
               COALESCE(c.suppliers, 0) AS suppliers
        FROM months m
        LEFT JOIN member_counts c ON c.month = m.month
        ORDER BY m.month
      `,
      tx<{ month: string; agreements: string; orders: string }[]>`
        WITH bounds AS (
          SELECT date_trunc('month', NOW() AT TIME ZONE 'Asia/Colombo') AS current_month
        ),
        months AS (
          SELECT generate_series(
            current_month - INTERVAL '5 months',
            current_month,
            INTERVAL '1 month'
          ) AS month
          FROM bounds
        ),
        agreement_counts AS (
          SELECT date_trunc('month', c.created_at AT TIME ZONE 'Asia/Colombo') AS month,
                 COUNT(*) AS total
          FROM public.contracts c
          CROSS JOIN bounds b
          WHERE c.listing_id IS NOT NULL
            AND c.created_at >= (b.current_month - INTERVAL '5 months') AT TIME ZONE 'Asia/Colombo'
            AND c.created_at < (b.current_month + INTERVAL '1 month') AT TIME ZONE 'Asia/Colombo'
          GROUP BY 1
        ),
        order_counts AS (
          SELECT date_trunc('month', o.created_at AT TIME ZONE 'Asia/Colombo') AS month,
                 COUNT(*) AS total
          FROM public.orders o
          CROSS JOIN bounds b
          WHERE o.created_at >= (b.current_month - INTERVAL '5 months') AT TIME ZONE 'Asia/Colombo'
            AND o.created_at < (b.current_month + INTERVAL '1 month') AT TIME ZONE 'Asia/Colombo'
          GROUP BY 1
        )
        SELECT to_char(m.month, 'YYYY-MM') AS month,
               COALESCE(a.total, 0) AS agreements,
               COALESCE(o.total, 0) AS orders
        FROM months m
        LEFT JOIN agreement_counts a ON a.month = m.month
        LEFT JOIN order_counts o ON o.month = m.month
        ORDER BY m.month
      `,
      tx<CrmRelationshipActivity[]>`
        SELECT
          kind, id, reference, title, status, created_at,
          "partyOneId", "partyOneName", "partyOneRole",
          "partyTwoId", "partyTwoName", "partyTwoRole"
        FROM (
          SELECT
            'farmer_buyer_agreement'::text AS kind,
            c.id::text AS id,
            c.id::text AS reference,
            COALESCE(NULLIF(c.crop_required, ''), 'Farmer-buyer agreement')::text AS title,
            c.status::text AS status,
            c.created_at,
            f.id::text AS "partyOneId",
            COALESCE(f.farm_name, f.full_name)::text AS "partyOneName",
            'Farmer'::text AS "partyOneRole",
            b.id::text AS "partyTwoId",
            b.full_name::text AS "partyTwoName",
            'Buyer'::text AS "partyTwoRole"
          FROM public.contracts c
          LEFT JOIN public.profiles f ON f.id = c.farmer_id
          LEFT JOIN public.profiles b ON b.id = c.buyer_id
          WHERE c.listing_id IS NOT NULL
            AND c.created_at >= ${activityDateRange.from}::timestamptz
            AND c.created_at < ${activityDateRange.toExclusive}::timestamptz

          UNION ALL

          SELECT
            'buyer_order'::text AS kind,
            o.id::text AS id,
            o.id::text AS reference,
            COALESCE(NULLIF(h.crop_name, ''), 'Buyer order')::text AS title,
            o.status::text AS status,
            o.created_at,
            f.id::text AS "partyOneId",
            COALESCE(f.farm_name, f.full_name)::text AS "partyOneName",
            'Farmer'::text AS "partyOneRole",
            b.id::text AS "partyTwoId",
            b.full_name::text AS "partyTwoName",
            'Buyer'::text AS "partyTwoRole"
          FROM public.orders o
          LEFT JOIN public.harvests h ON h.id = o.crop_id
          LEFT JOIN public.profiles f ON f.id = o.farmer_id
          LEFT JOIN public.profiles b ON b.id = o.buyer_id
          WHERE o.created_at >= ${activityDateRange.from}::timestamptz
            AND o.created_at < ${activityDateRange.toExclusive}::timestamptz

          UNION ALL

          SELECT
            'supplier_order'::text AS kind,
            so.id::text AS id,
            so.id::text AS reference,
            'Farm input order'::text AS title,
            so.status::text AS status,
            so.created_at,
            f.id::text AS "partyOneId",
            COALESCE(f.farm_name, f.full_name)::text AS "partyOneName",
            'Farmer'::text AS "partyOneRole",
            s.id::text AS "partyTwoId",
            s.full_name::text AS "partyTwoName",
            'Supplier'::text AS "partyTwoRole"
          FROM public.supplier_orders so
          LEFT JOIN public.profiles f ON f.id = so.farmer_id
          LEFT JOIN public.profiles s ON s.id = so.supplier_id
          WHERE so.created_at >= ${activityDateRange.from}::timestamptz
            AND so.created_at < ${activityDateRange.toExclusive}::timestamptz

          UNION ALL

          SELECT
            'buyback_application'::text AS kind,
            a.id::text AS id,
            a.id::text AS reference,
            COALESCE(
              NULLIF(CONCAT_WS(' · ', NULLIF(b.program_code, ''), NULLIF(b.crop_name, '')), ''),
              'Buy-back application'
            )::text AS title,
            a.status::text AS status,
            a.created_at,
            f.id::text AS "partyOneId",
            COALESCE(f.farm_name, f.full_name)::text AS "partyOneName",
            'Farmer'::text AS "partyOneRole",
            s.id::text AS "partyTwoId",
            s.full_name::text AS "partyTwoName",
            'Supplier'::text AS "partyTwoRole"
          FROM public.buyback_project_applications a
          LEFT JOIN public.buyback_programs b ON b.id = a.program_id
          LEFT JOIN public.profiles f ON f.id = a.farmer_id
          LEFT JOIN public.profiles s ON s.id = a.supplier_id
          WHERE a.created_at >= ${activityDateRange.from}::timestamptz
            AND a.created_at < ${activityDateRange.toExclusive}::timestamptz

          UNION ALL

          SELECT
            'buyback_agreement'::text AS kind,
            g.id::text AS id,
            g.agreement_code::text AS reference,
            COALESCE(NULLIF(g.crop_name, ''), 'Buy-back agreement')::text AS title,
            g.status::text AS status,
            g.created_at,
            f.id::text AS "partyOneId",
            COALESCE(f.farm_name, f.full_name)::text AS "partyOneName",
            'Farmer'::text AS "partyOneRole",
            s.id::text AS "partyTwoId",
            s.full_name::text AS "partyTwoName",
            'Supplier'::text AS "partyTwoRole"
          FROM public.buyback_agreements g
          LEFT JOIN public.profiles f ON f.id = g.farmer_id
          LEFT JOIN public.profiles s ON s.id = g.supplier_id
          WHERE g.created_at >= ${activityDateRange.from}::timestamptz
            AND g.created_at < ${activityDateRange.toExclusive}::timestamptz
        ) AS activity
        ORDER BY created_at DESC
        LIMIT 50
      `,
    ]);

    return {
      contacts: {
        total: num(contacts.total),
        farmers: num(contacts.farmers),
        buyers: num(contacts.buyers),
        suppliers: num(contacts.suppliers),
      },
      openAgreements: num(agreements.open),
      agreementsLast30Days: num(agreements.last_30_days),
      ordersLast30Days: num(orders.last_30_days),
      supplierOrdersLast30Days: num(supplierOrders.last_30_days),
      buybacks: {
        activePrograms: num(buybacks.active_programs),
        pendingApplications: num(buybacks.pending_applications),
        openAgreements: num(buybacks.open_agreements),
      },
      queues: {
        pendingSupplierVerifications: num(queues.pending_supplier_verifications),
        pendingQrApprovals: num(queues.pending_qr_approvals),
        pendingBuybackCancellations: num(queues.pending_buyback_cancellations),
        pendingAgreementCancellations: num(queues.pending_agreement_cancellations),
        openDisputes: num(queues.open_disputes),
      },
      memberGrowth: memberGrowth.map((row) => ({
        month: row.month,
        farmers: num(row.farmers),
        buyers: num(row.buyers),
        suppliers: num(row.suppliers),
      })),
      monthlyActivity: monthlyActivity.map((row) => ({
        month: row.month,
        agreements: num(row.agreements),
        orders: num(row.orders),
      })),
      relationshipActivity,
    };
  });
}
