import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, LinkButton, PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { AGREEMENT_STATUSES, listFarmerBuyerAgreements, type FarmerBuyerAgreementRow } from "@/server/repos/agreements";
import { formatDate, formatLKR, formatNumber, humanize } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";

export const metadata: Metadata = { title: "Farmer–buyer agreements" };

export default async function AgreementsPage(props: PageProps<"/agreements">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const status = oneOf(sp, "status", ["", ...AGREEMENT_STATUSES] as const, "");
  const { rows, total, byStatus } = await listFarmerBuyerAgreements({ q: str(sp, "q"), status, page });
  const all = Object.values(byStatus).reduce((a, b) => a + b, 0);

  return (
    <div>
      <PageHeader
        title="Farmer–buyer agreements"
        description="Supply agreements buyers request against marketplace listings. Pending → accepted → delivered → completed."
        actions={
          <LinkButton href="/cancellations?tab=agreements" size="sm" prefetch={false}>
            Cancellation requests
          </LinkButton>
        }
      />
      <Tabs
        active={status || "all"}
        tabs={[
          { key: "all", label: "All", href: "/agreements", count: all },
          ...AGREEMENT_STATUSES.map((s) => ({
            key: s,
            label: humanize(s),
            href: `/agreements?status=${s}`,
            count: byStatus[s] ?? 0,
          })),
        ]}
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search crop, listing, farmer or buyer…"
        extra={status ? <input type="hidden" name="status" value={status} /> : null}
      />
      <DataTable<FarmerBuyerAgreementRow>
        rows={rows}
        rowKey={(c) => c.id}
        empty="No agreements match."
        columns={[
          {
            header: "Crop",
            cell: (c) => (
              <div>
                <p className="font-semibold">{c.crop_required}</p>
                {c.listing_title ? <p className="text-xs text-muted">{c.listing_title}</p> : null}
              </div>
            ),
          },
          {
            header: "Farmer",
            cell: (c) =>
              c.farmer_id ? (
                <Link href={`/users/${c.farmer_id}`} className="hover:underline">
                  {c.farmer_name ?? "Farmer"}
                </Link>
              ) : (
                "—"
              ),
          },
          {
            header: "Buyer",
            cell: (c) => (
              <Link href={`/users/${c.buyer_id}`} className="hover:underline">
                {c.buyer_name ?? "Buyer"}
              </Link>
            ),
          },
          {
            header: "Terms",
            cell: (c) => (
              <span>
                {formatNumber(c.quantity)} {c.unit}
                {c.price_agreed ? ` × ${formatLKR(c.price_agreed)}` : ""}
                {c.payment_terms ? <span className="block text-xs text-muted">{humanize(c.payment_terms)}</span> : null}
              </span>
            ),
          },
          {
            header: "Period",
            cell: (c) => (
              <span className="text-xs">
                {c.agreement_start_date || c.agreement_end_date
                  ? `${formatDate(c.agreement_start_date)} – ${formatDate(c.agreement_end_date)}`
                  : c.delivery_date
                    ? `Deliver ${formatDate(c.delivery_date)}`
                    : "—"}
                {c.delivery_location ? <span className="block text-muted">{c.delivery_location}</span> : null}
              </span>
            ),
          },
          {
            header: "Status",
            cell: (c) => (
              <div className="flex flex-col items-start gap-1">
                <StatusBadge status={c.status} />
                {c.open_cancellation ? <Badge tone="amber">Cancellation requested</Badge> : null}
              </div>
            ),
          },
          { header: "Requested", cell: (c) => <span className="text-xs">{formatDate(c.created_at)}</span> },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/agreements" />
    </div>
  );
}
