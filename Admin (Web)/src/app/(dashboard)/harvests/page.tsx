import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";
import { listHarvests, type HarvestRow } from "@/server/repos/traceability";
import { formatDate, humanize } from "@/lib/format";
import { page as pageOf, str } from "@/lib/params";
import { STAGE_OPTIONS } from "@/lib/stages";

export const metadata: Metadata = { title: "Farming journeys" };

export default async function HarvestsPage(props: PageProps<"/harvests">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const { rows, total } = await listHarvests({ q: str(sp, "q"), status: str(sp, "status"), stage: str(sp, "stage"), page });

  return (
    <div>
      <PageHeader
        title="Farming journeys"
        description="Each journey is one crop cycle (harvest) moving through five growth stages, with its records, marketplace listing and QR approval."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search crop, farmer or journey id…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "harvested", label: "Harvested" },
              { value: "sold", label: "Sold" },
              { value: "contracted", label: "Contracted" },
            ],
          },
          { name: "stage", label: "Stage", options: STAGE_OPTIONS },
        ]}
      />
      <DataTable<HarvestRow>
        rows={rows}
        rowKey={(h) => h.id}
        empty="No farming journeys match."
        columns={[
          {
            header: "Crop",
            cell: (h) => (
              <Link href={`/harvests/${h.id}`} className="font-semibold text-brand-700 hover:underline">
                {h.crop_emoji ? `${h.crop_emoji} ` : ""}
                {h.crop_name}
              </Link>
            ),
          },
          {
            header: "Farmer",
            cell: (h) => (
              <Link href={`/users/${h.farmer_id}`} className="hover:underline">
                {h.farmer_name ?? "—"}
              </Link>
            ),
          },
          { header: "Type", cell: (h) => <span className="text-xs">{humanize(h.farming_type)}</span> },
          {
            header: "Stage",
            cell: (h) => (
              <div className="flex flex-col items-start gap-1">
                <StatusBadge status={h.status} />
                <span className="text-xs text-muted">{humanize(h.current_stage)}</span>
              </div>
            ),
          },
          {
            header: "Records",
            cell: (h) => (
              <span className="text-xs">
                {h.records} records · {h.photos} photos
              </span>
            ),
          },
          {
            header: "Market / QR",
            cell: (h) => (
              <div className="flex flex-col items-start gap-1">
                {h.is_listed ? <Badge tone="blue">Listed</Badge> : <Badge tone="gray">Not listed</Badge>}
                <span className="text-xs text-muted">QR: {humanize(h.qr_status ?? "none")}</span>
              </div>
            ),
          },
          { header: "Planted", cell: (h) => <span className="text-xs">{formatDate(h.planted_date)}</span> },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/harvests" />
    </div>
  );
}
