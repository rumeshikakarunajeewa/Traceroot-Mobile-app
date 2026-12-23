import type { Metadata } from "next";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listListings, type ListingRow } from "@/server/repos/commerce";
import { formatDate, formatLKR, formatNumber } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { setListingActiveAction } from "./actions";

export const metadata: Metadata = { title: "Marketplace listings" };

export default async function MarketplacePage(props: PageProps<"/marketplace">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const state = oneOf(sp, "state", ["", "live", "paused"] as const, "");
  const section = oneOf(sp, "section", ["", "sale", "agreement"] as const, "");
  const [{ rows, total }, admin] = await Promise.all([
    listListings({ q: str(sp, "q"), state, section, page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Marketplace listings"
        description="Produce farmers publish for buyers. Pause a listing that breaks the rules — buyers can no longer order it, and the farmer is told why."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search listing, crop or farmer…"
        selects={[
          {
            name: "state",
            label: "State",
            options: [
              { value: "", label: "All" },
              { value: "live", label: "Live" },
              { value: "paused", label: "Paused / sold out" },
            ],
          },
          {
            name: "section",
            label: "Section",
            options: [
              { value: "", label: "All" },
              { value: "sale", label: "Direct sale" },
              { value: "agreement", label: "Long-term agreements" },
            ],
          },
        ]}
      />
      <DataTable<ListingRow>
        rows={rows}
        rowKey={(l) => l.id}
        empty="No listings match."
        columns={[
          {
            header: "Listing",
            cell: (l) => (
              <div>
                <p className="font-semibold">{l.title}</p>
                <Link href={`/harvests/${l.harvest_id}`} className="text-xs text-brand-700 hover:underline">
                  {l.crop_name ?? "Journey"}
                </Link>
                <span className="text-xs text-muted"> · {l.category ?? "—"}</span>
              </div>
            ),
          },
          {
            header: "Farmer",
            cell: (l) => (
              <Link href={`/users/${l.farmer_id}`} className="hover:underline">
                {l.farmer_name ?? "—"}
              </Link>
            ),
          },
          {
            header: "Price",
            cell: (l) =>
              l.agreement_only ? (
                <Badge tone="purple">Agreement only</Badge>
              ) : (
                <span>
                  {formatLKR(l.price_per_unit)} / {l.unit}
                </span>
              ),
          },
          {
            header: "Available",
            cell: (l) => (
              <span>
                {formatNumber(l.available_qty, 2)} {l.unit}
              </span>
            ),
          },
          { header: "Orders", cell: (l) => l.orders },
          {
            header: "State",
            cell: (l) => (l.is_active ? <Badge tone="green">Live</Badge> : <Badge tone="gray">Paused</Badge>),
          },
          { header: "Listed", cell: (l) => <span className="text-xs">{formatDate(l.created_at)}</span> },
          {
            header: "Actions",
            cell: (l) =>
              !canEdit ? null : l.is_active ? (
                <ActionForm
                  action={setListingActiveAction}
                  fields={{ listingId: l.id, active: "false" }}
                  label="Pause"
                  variant="danger"
                  reason="Why pause this listing? (sent to the farmer)"
                  icon={<Pause className="size-3.5" />}
                />
              ) : Number(l.available_qty) > 0 ? (
                <ActionForm
                  action={setListingActiveAction}
                  fields={{ listingId: l.id, active: "true" }}
                  label="Reactivate"
                  confirm="Make this listing live again?"
                  icon={<Play className="size-3.5" />}
                />
              ) : (
                <span className="text-xs text-muted">Sold out</span>
              ),
          },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/marketplace" />
    </div>
  );
}
