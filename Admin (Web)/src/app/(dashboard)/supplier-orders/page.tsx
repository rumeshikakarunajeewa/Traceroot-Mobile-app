import type { Metadata } from "next";
import Link from "next/link";
import { Download, XCircle } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { LinkButton, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listSupplierOrders, type SupplierOrderRow } from "@/server/repos/commerce";
import { formatDateTime, formatLKR, formatNumber, shortId } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { cancelSupplierOrderAction } from "../orders/actions";

export const metadata: Metadata = { title: "Supplier orders" };

function itemSummary(items: unknown): string {
  if (!Array.isArray(items) || items.length === 0) return "—";
  return items
    .slice(0, 3)
    .map((i: { name?: string; item_name?: string; qty?: number; quantity?: number }) => {
      const name = i.name ?? i.item_name ?? "Item";
      const qty = i.qty ?? i.quantity;
      return qty ? `${name} × ${qty}` : name;
    })
    .join(", ")
    .concat(items.length > 3 ? ` +${items.length - 3} more` : "");
}

export default async function SupplierOrdersPage(props: PageProps<"/supplier-orders">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const status = oneOf(sp, "status", ["", "pending", "confirmed", "shipped", "delivered", "cancelled"] as const, "");
  const [{ rows, total, value }, admin] = await Promise.all([
    listSupplierOrders({ q: str(sp, "q"), status, page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Supplier orders"
        description="Seeds, fertilizer and other inputs farmers buy from suppliers."
        actions={
          <LinkButton href="/api/export/supplier-orders?format=csv" prefetch={false}>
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
        searchPlaceholder="Search farmer, supplier or order id…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "", label: "All" },
              { value: "pending", label: "Pending" },
              { value: "confirmed", label: "Confirmed" },
              { value: "shipped", label: "Shipped" },
              { value: "delivered", label: "Delivered" },
              { value: "cancelled", label: "Cancelled" },
            ],
          },
        ]}
      />
      <DataTable<SupplierOrderRow>
        rows={rows}
        rowKey={(o) => o.id}
        empty="No supplier orders match."
        columns={[
          { header: "Order", cell: (o) => <span className="font-mono text-xs">{shortId(o.id)}</span> },
          {
            header: "Farmer",
            cell: (o) => (
              <Link href={`/users/${o.farmer_id}`} className="hover:underline">
                {o.farmer_name ?? "Farmer"}
              </Link>
            ),
          },
          {
            header: "Supplier",
            cell: (o) => (
              <Link href={`/users/${o.supplier_id}`} className="hover:underline">
                {o.supplier_name ?? "Supplier"}
              </Link>
            ),
          },
          { header: "Items", cell: (o) => <span className="text-xs">{itemSummary(o.items)}</span> },
          { header: "Total", cell: (o) => <span className="font-semibold">{formatLKR(o.total_amount)}</span> },
          { header: "Status", cell: (o) => <StatusBadge status={o.status} /> },
          { header: "Placed", cell: (o) => <span className="text-xs">{formatDateTime(o.created_at)}</span> },
          {
            header: "Actions",
            cell: (o) =>
              canEdit && !["delivered", "cancelled"].includes(o.status) ? (
                <ActionForm
                  action={cancelSupplierOrderAction}
                  fields={{ orderId: o.id }}
                  label="Cancel"
                  variant="danger"
                  reason="Reason (sent to farmer and supplier)"
                  icon={<XCircle className="size-3.5" />}
                />
              ) : null,
          },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/supplier-orders" />
    </div>
  );
}
