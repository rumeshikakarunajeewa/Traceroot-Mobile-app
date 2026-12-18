import type { Metadata } from "next";
import Link from "next/link";
import { Download, XCircle } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { LinkButton, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listOrders, type OrderRow } from "@/server/repos/commerce";
import { formatDateTime, formatLKR, formatNumber } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { cancelOrderAction } from "./actions";

export const metadata: Metadata = { title: "Buyer orders" };

const FINAL = new Set(["delivered", "declined", "cancelled"]);

export default async function OrdersPage(props: PageProps<"/orders">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const group = oneOf(sp, "group", ["", "open", "confirmed", "shipping", "delivered", "closed"] as const, "");
  const [{ rows, total, value }, admin] = await Promise.all([
    listOrders({ q: str(sp, "q"), group, page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Buyer orders"
        description="Orders buyers place on farmers' marketplace listings. Force-cancel an order that is fraudulent or stuck; reserved stock goes back to the listing."
        actions={
          <LinkButton href="/api/export/orders?format=csv" prefetch={false}>
            <Download className="size-4" /> Export CSV
          </LinkButton>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 md:w-1/2">
        <StatCard label="Orders (filtered)" value={formatNumber(total)} />
        <StatCard label="Value (filtered)" value={formatLKR(value)} />
      </div>
      <Filters
        sp={sp}
        searchPlaceholder="Search order id, invoice, crop, buyer or farmer…"
        selects={[
          {
            name: "group",
            label: "Status",
            options: [
              { value: "", label: "All" },
              { value: "open", label: "New / pending" },
              { value: "confirmed", label: "Accepted / processing" },
              { value: "shipping", label: "Ready / in transit" },
              { value: "delivered", label: "Delivered" },
              { value: "closed", label: "Declined / cancelled" },
            ],
          },
        ]}
      />
      <DataTable<OrderRow>
        rows={rows}
        rowKey={(o) => o.id}
        empty="No orders match."
        columns={[
          {
            header: "Order",
            cell: (o) => (
              <div>
                <p className="font-mono text-sm font-semibold text-brand-700">{o.id}</p>
                <p className="text-xs text-muted">{o.invoice_number ?? ""}</p>
              </div>
            ),
          },
          {
            header: "Produce",
            cell: (o) =>
              o.crop_id ? (
                <Link href={`/harvests/${o.crop_id}`} className="hover:underline">
                  {o.crop_name ?? "Crop"}
                </Link>
              ) : (
                (o.crop_name ?? "—")
              ),
          },
          {
            header: "Buyer → Farmer",
            cell: (o) => (
              <div className="text-xs">
                {o.buyer_id ? (
                  <Link href={`/users/${o.buyer_id}`} className="hover:underline">
                    {o.buyer_name ?? "Buyer"}
                  </Link>
                ) : (
                  "—"
                )}
                <span className="text-muted"> → </span>
                {o.farmer_id ? (
                  <Link href={`/users/${o.farmer_id}`} className="hover:underline">
                    {o.farmer_name ?? "Farmer"}
                  </Link>
                ) : (
                  "—"
                )}
              </div>
            ),
          },
          {
            header: "Amount",
            cell: (o) => (
              <div>
                <p className="font-semibold">{formatLKR(o.total_price)}</p>
                <p className="text-xs text-muted">
                  {formatNumber(o.quantity, 2)} {o.unit} × {formatLKR(o.unit_price)}
                </p>
              </div>
            ),
          },
          {
            header: "Status",
            cell: (o) => (
              <div>
                <StatusBadge status={o.status} />
                {o.decline_reason ? <p className="mt-1 max-w-48 text-xs text-muted">{o.decline_reason}</p> : null}
              </div>
            ),
          },
          { header: "Placed", cell: (o) => <span className="text-xs">{formatDateTime(o.created_at)}</span> },
          {
            header: "Actions",
            cell: (o) =>
              canEdit && !FINAL.has(o.status) ? (
                <ActionForm
                  action={cancelOrderAction}
                  fields={{ orderId: o.id }}
                  label="Cancel"
                  variant="danger"
                  reason="Reason (sent to buyer and farmer)"
                  icon={<XCircle className="size-3.5" />}
                />
              ) : null,
          },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/orders" />
    </div>
  );
}
