import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import { ArrowLeft, Camera, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, Card, DetailList, PageHeader, StatusBadge } from "@/components/ui";
import { getHarvest } from "@/server/repos/traceability";
import { requireAdmin } from "@/server/auth";
import { isSha256, verifyChain } from "@/server/integrity";
import { signedUrl } from "@/server/storage";
import { formatDate, formatDateTime, formatLKR, humanize } from "@/lib/format";
import { STAGES, osmLink } from "@/lib/stages";

export const metadata: Metadata = { title: "Farming journey" };

/* eslint-disable @typescript-eslint/no-explicit-any */

export default async function HarvestPage(props: PageProps<"/harvests/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireAdmin();
  const data = await getHarvest(id);
  if (!data) notFound();
  const { harvest: h, records, listings, qr } = data;
  const chain = verifyChain(records as any[]);
  const photos = await Promise.all(records.map((r) => signedUrl(r.photo_url, "cultivation-photos")));
  const currentIndex = STAGES.findIndex((s) => s.key === h.current_stage);

  return (
    <div className="space-y-6">
      <Link href="/harvests" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
        <ArrowLeft className="size-4" /> Farming journeys
      </Link>
      <PageHeader
        title={`${h.crop_emoji ? `${h.crop_emoji} ` : ""}${h.crop_name}`}
        description={`Journey ${String(h.id).slice(0, 8).toUpperCase()} · ${humanize(h.farming_type)}`}
      />

      <ol className="grid grid-cols-5 gap-2">
        {STAGES.map((s, i) => (
          <li
            key={s.key}
            className={clsx(
              "rounded-lg border px-3 py-2 text-center text-xs font-semibold",
              i < currentIndex && "border-brand-200 bg-brand-50 text-brand-700",
              i === currentIndex && "border-accent bg-orange-50 text-accent",
              i > currentIndex && "border-line bg-white text-muted",
            )}
          >
            {s.label}
            <span className="block font-normal">
              {records.filter((r) => r.stage === s.key).length} records
            </span>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Journey">
          <DetailList
            items={[
              { label: "Status", value: <StatusBadge status={h.status} /> },
              { label: "Current stage", value: humanize(h.current_stage) },
              { label: "Planted", value: formatDate(h.planted_date) },
              { label: "Expected harvest", value: formatDate(h.expected_harvest_date) },
              {
                label: "Farmer",
                value: (
                  <Link href={`/users/${h.farmer_id}`} className="text-brand-700 hover:underline">
                    {h.farmer_name ?? "—"}
                  </Link>
                ),
              },
              { label: "Farmer verified", value: h.farmer_verified ? "Yes" : "No" },
              { label: "Orders", value: `${data.orders.count} · ${formatLKR(data.orders.value)}` },
              { label: "Agreements", value: data.contracts },
            ]}
          />
          {h.description ? <p className="mt-4 text-sm text-muted">{h.description}</p> : null}
        </Card>
        <Card title="Integrity">
          <div
            className={clsx(
              "flex items-start gap-3 rounded-lg p-3",
              chain.status === "Failed" ? "bg-red-50 text-red-800" : "bg-brand-50 text-brand-800",
            )}
          >
            {chain.status === "Failed" ? <ShieldAlert className="mt-0.5 size-5" /> : <ShieldCheck className="mt-0.5 size-5" />}
            <div className="text-sm">
              <p className="font-semibold">Hash chain: {chain.status}</p>
              <p className="text-xs">
                {chain.reason ??
                  (chain.status === "Not chained"
                    ? "Records do not carry chain links; each record is checked on its own SHA-256 hash."
                    : `${chain.verifiedCount} of ${chain.totalCount} records verified.`)}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted">
            Records with a valid SHA-256 integrity hash: {records.filter((r) => isSha256(r.integrity_hash)).length} / {records.length}
          </p>
          <p className="mt-1 break-all font-mono text-[11px] text-muted">Root {chain.rootHash}</p>
        </Card>
        <Card title="QR traceability code" action={<Link href="/qr-codes" className="text-xs text-brand-600 hover:underline">QR queue</Link>}>
          {qr.length === 0 ? (
            <p className="text-sm text-muted">The farmer has not requested a QR code.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {qr.map((q: any) => (
                <li key={q.id} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs">{q.request_code}</span>
                  <span className="text-xs text-muted">{formatDate(q.created_at)}</span>
                  <StatusBadge status={q.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Marketplace listings" padded={false}>
        {listings.length === 0 ? (
          <p className="p-5 text-sm text-muted">Not listed.</p>
        ) : (
          <ul className="divide-y divide-line">
            {listings.map((l: any) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span className="font-medium">{l.title}</span>
                <span className="text-xs text-muted">
                  {l.agreement_only ? "Long-term agreements only" : `${formatLKR(l.price_per_unit)} / ${l.unit}`} ·{" "}
                  {Number(l.available_qty)} {l.unit} available
                </span>
                {l.is_active ? <Badge tone="green">Live</Badge> : <Badge tone="gray">Paused</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={`Cultivation timeline (${records.length})`} padded={false}>
        {records.length === 0 ? (
          <p className="p-5 text-sm text-muted">No records yet.</p>
        ) : (
          <ol className="divide-y divide-line">
            {records.map((r, i) => {
              const map = osmLink(r.latitude, r.longitude);
              return (
                <li
                  key={r.id}
                  className={clsx("flex flex-wrap gap-4 px-5 py-4", chain.brokenIndex === i && "bg-red-50")}
                >
                  {photos[i] ? (
                    <a href={photos[i]!} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photos[i]!} alt="" className="size-20 rounded-lg object-cover" />
                    </a>
                  ) : (
                    <span className="flex size-20 items-center justify-center rounded-lg bg-cream text-muted">
                      <Camera className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-mono font-semibold text-brand-700">{r.trace_id}</span>{" "}
                      <span className="font-medium">{r.activity_type}</span>{" "}
                      <span className="text-xs text-muted">· {humanize(r.stage)}</span>
                    </p>
                    {r.notes ? <p className="mt-1 text-sm text-muted">{r.notes}</p> : null}
                    {Array.isArray(r.inputs_used) && r.inputs_used.length ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.inputs_used.map((inp: any, j: number) => (
                          <Badge key={j} tone="green">
                            {inp.name} {inp.qty ? `— ${inp.qty}` : ""}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
                      <span>{formatDateTime(r.recorded_at)}</span>
                      {map ? (
                        <a href={map} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-brand-700 hover:underline">
                          <MapPin className="size-3" /> {r.location_name ?? "Location"}
                        </a>
                      ) : null}
                      {r.is_correction ? <Badge tone="amber">Correction</Badge> : null}
                      {r.sync_status === "pending" ? <Badge tone="purple">Pending sync</Badge> : null}
                      {isSha256(r.integrity_hash) ? (
                        <code title={r.integrity_hash}>#{String(r.integrity_hash).slice(0, 12)}</code>
                      ) : (
                        <Badge tone="red">Invalid hash</Badge>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
