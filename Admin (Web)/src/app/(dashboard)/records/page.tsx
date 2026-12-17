import type { Metadata } from "next";
import Link from "next/link";
import { Camera, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader } from "@/components/ui";
import { listRecords, type RecordRow } from "@/server/repos/traceability";
import { isSha256 } from "@/server/integrity";
import { signedUrl } from "@/server/storage";
import { formatDateTime, humanize } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { STAGE_OPTIONS, osmLink } from "@/lib/stages";

export const metadata: Metadata = { title: "Cultivation records" };

export default async function RecordsPage(props: PageProps<"/records">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const kind = oneOf(sp, "kind", ["", "corrections", "pending", "invalid"] as const, "");
  const { rows, total } = await listRecords({ q: str(sp, "q"), stage: str(sp, "stage"), kind, page });
  const photos = await Promise.all(rows.map((r) => signedUrl(r.photo_url, "cultivation-photos")));
  const photoById = new Map(rows.map((r, i) => [r.id, photos[i]]));

  return (
    <div>
      <PageHeader
        title="Cultivation records ledger"
        description="Append-only farming activity records with live-capture photos, GPS tags and SHA-256 integrity hashes. Records cannot be edited — farmers file corrections that link to the original."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search TR-ID, activity, crop, farmer or location…"
        selects={[
          { name: "stage", label: "Stage", options: STAGE_OPTIONS },
          {
            name: "kind",
            label: "Show",
            options: [
              { value: "", label: "All records" },
              { value: "corrections", label: "Corrections only" },
              { value: "pending", label: "Pending sync" },
              { value: "invalid", label: "Invalid hash" },
            ],
          },
        ]}
      />
      <DataTable<RecordRow>
        rows={rows}
        rowKey={(r) => r.id}
        empty="No records match."
        columns={[
          {
            header: "Trace ID",
            cell: (r) => (
              <div>
                <span className="font-mono text-sm font-semibold text-brand-700">{r.trace_id}</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.is_correction ? (
                    <Badge tone="amber">Corrects {r.corrects_trace_id ?? "record"}</Badge>
                  ) : null}
                  {r.sync_status === "pending" ? <Badge tone="purple">Pending sync</Badge> : null}
                </div>
              </div>
            ),
          },
          {
            header: "Activity",
            cell: (r) => (
              <div>
                <p className="font-medium">{r.activity_type}</p>
                <p className="text-xs text-muted">{humanize(r.stage)}</p>
                {r.notes ? <p className="mt-1 line-clamp-2 max-w-xs text-xs text-muted">{r.notes}</p> : null}
              </div>
            ),
          },
          {
            header: "Journey",
            cell: (r) => (
              <div>
                <Link href={`/harvests/${r.harvest_id}`} className="text-brand-700 hover:underline">
                  {r.crop_name ?? "Crop"}
                </Link>
                <p className="text-xs">
                  <Link href={`/users/${r.farmer_id}`} className="text-muted hover:underline">
                    {r.farmer_name ?? "Farmer"}
                  </Link>
                </p>
              </div>
            ),
          },
          {
            header: "Evidence",
            cell: (r) => {
              const url = photoById.get(r.id);
              const map = osmLink(r.latitude, r.longitude);
              return (
                <div className="flex items-center gap-2">
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer" title="Open photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" className="size-12 rounded-md object-cover" />
                    </a>
                  ) : (
                    <span className="flex size-12 items-center justify-center rounded-md bg-cream text-muted" title="No photo">
                      <Camera className="size-4" />
                    </span>
                  )}
                  <div className="text-xs">
                    {map ? (
                      <a href={map} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-brand-700 hover:underline">
                        <MapPin className="size-3" /> {r.location_name ?? "Map"}
                      </a>
                    ) : (
                      <span className="text-muted">{r.location_name ?? "No GPS"}</span>
                    )}
                  </div>
                </div>
              );
            },
          },
          {
            header: "Integrity",
            cell: (r) =>
              isSha256(r.integrity_hash) ? (
                <span className="flex items-center gap-1 text-xs text-brand-700" title={r.integrity_hash ?? ""}>
                  <ShieldCheck className="size-4" />
                  <code>{r.integrity_hash!.slice(0, 10)}…</code>
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-red-700">
                  <ShieldAlert className="size-4" /> Invalid hash
                </span>
              ),
          },
          { header: "Recorded", cell: (r) => <span className="text-xs">{formatDateTime(r.recorded_at)}</span> },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/records" />
    </div>
  );
}
