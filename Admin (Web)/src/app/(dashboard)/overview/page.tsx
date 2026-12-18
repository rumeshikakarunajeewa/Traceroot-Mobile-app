import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, BadgeCheck, Ban, Gavel, QrCode } from "lucide-react";
import { ActivityChart } from "@/components/ActivityChart";
import { Badge, Card, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { getOverview } from "@/server/repos/overview";
import { formatLKR, formatNumber, humanize, timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Overview" };

/* eslint-disable @typescript-eslint/no-explicit-any */

export default async function OverviewPage(props: PageProps<"/overview">) {
  const sp = await props.searchParams;
  const o = await getOverview();
  const s = o.stats;
  const r = o.roles ?? {};
  const n = (v: unknown) => formatNumber(Number(v ?? 0));

  const queues = [
    { label: "Verifications", value: o.queues.verifications, href: "/verifications", icon: BadgeCheck },
    { label: "QR approvals", value: o.queues.qr, href: "/qr-codes", icon: QrCode },
    {
      label: "Cancellations",
      value: o.queues.buybackCancellations + o.queues.agreementCancellations,
      href: "/cancellations",
      icon: Ban,
    },
    { label: "Open disputes", value: o.queues.disputes, href: "/disputes", icon: Gavel },
  ];

  return (
    <div className="space-y-6">
      {sp.denied ? (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="size-4" /> Your admin role cannot open that page.
        </p>
      ) : null}
      <PageHeader title="Overview" description="Live platform figures from the TraceRoot database." />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {queues.map((q) => (
          <StatCard
            key={q.label}
            label={`Pending · ${q.label}`}
            value={q.value}
            href={q.href}
            icon={<q.icon className="size-4" />}
            tone={q.value > 0 ? "warn" : "good"}
            hint={q.value > 0 ? "Needs review" : "All clear"}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Farmers" value={n(s.farmers)} href="/users?role=farmer" />
        <StatCard label="Buyers" value={n(s.buyers)} href="/users?role=buyer" />
        <StatCard label="Suppliers" value={n(s.suppliers)} href="/users?role=supplier" />
        <StatCard label="Records" value={n(s.records)} hint={`${n(s.records_today)} today`} href="/records" />
        <StatCard label="Active journeys" value={n(s.active_journeys)} hint={`${n(s.listed_harvests)} listed`} href="/harvests" />
        <StatCard label="Active projects" value={n(s.active_projects)} href="/buybacks" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Cultivation activity · last 7 days" className="lg:col-span-2">
          {o.daily.length ? (
            <ActivityChart data={o.daily} />
          ) : (
            <p className="text-sm text-muted">No activity data.</p>
          )}
        </Card>
        <Card title="Pending verifications" action={<Link className="text-xs text-brand-600 hover:underline" href="/verifications">View all</Link>}>
          {o.pendingVerifications.length === 0 ? (
            <p className="text-sm text-muted">No pending requests.</p>
          ) : (
            <ul className="divide-y divide-line">
              {o.pendingVerifications.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{v.user_name ?? "Applicant"}</p>
                    <p className="text-xs text-muted">
                      {humanize(v.document_type)} · {v.district ?? "—"} · {timeAgo(v.submitted_at)}
                    </p>
                  </div>
                  <StatusBadge status={v.role} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <RoleCard
          title="Farmers"
          rows={[
            ["Registered", r.farmers?.registered],
            ["Verified", r.farmers?.verified],
            ["Active journeys", r.farmers?.active_journeys],
            ["Harvested", r.farmers?.harvested],
            ["Listed", r.farmers?.listed],
            ["Sold / contracted", r.farmers?.sold],
            ["Project applications", r.farmers?.project_applications],
          ]}
          recent={r.farmers?.recent}
        />
        <RoleCard
          title="Buyers"
          rows={[
            ["Registered", r.buyers?.registered],
            ["Verified", r.buyers?.verified],
            ["Orders placed (open)", r.buyers?.orders_placed],
            ["Confirmed", r.buyers?.orders_confirmed],
            ["Shipping", r.buyers?.orders_shipping],
            ["Delivered", r.buyers?.orders_delivered],
            ["Delivered value", formatLKR(r.buyers?.delivered_value)],
          ]}
          recent={r.buyers?.recent}
        />
        <RoleCard
          title="Suppliers"
          rows={[
            ["Registered", r.suppliers?.registered],
            ["Verified", r.suppliers?.verified],
            ["Catalogue in stock", r.suppliers?.catalogue_available],
            ["Input orders (new)", r.suppliers?.orders_new],
            ["Projects active", r.suppliers?.programs_active],
            ["Projects draft", r.suppliers?.programs_draft],
            ["Enrolled farmers", r.suppliers?.enrolled_farmers],
          ]}
          recent={r.suppliers?.recent}
        />
      </div>

      <Card title="Latest cultivation records" action={<Link className="text-xs text-brand-600 hover:underline" href="/records">Open ledger</Link>} padded={false}>
        {o.recentRecords.length === 0 ? (
          <p className="p-5 text-sm text-muted">No records yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {o.recentRecords.map((rec) => (
              <li key={rec.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <div>
                  <Link href={`/records?q=${rec.trace_id}`} className="font-mono text-sm font-semibold text-brand-700 hover:underline">
                    {rec.trace_id}
                  </Link>
                  <span className="ml-2 text-sm">{rec.activity_type}</span>
                  <p className="text-xs text-muted">
                    {rec.crop_name ?? "Crop"} · {rec.farmer_name ?? "Farmer"} · {humanize(rec.stage)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {rec.is_correction ? <Badge tone="amber">Correction</Badge> : null}
                  <span className="text-xs text-muted">{timeAgo(rec.recorded_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RoleCard({ title, rows, recent }: { title: string; rows: [string, unknown][]; recent?: any[] }) {
  return (
    <Card title={title}>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between">
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold text-brand-800">
              {typeof value === "string" ? value : formatNumber(Number(value ?? 0))}
            </dd>
          </div>
        ))}
      </dl>
      {recent?.length ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="label">Latest activity</p>
          <ul className="space-y-1.5">
            {recent.slice(0, 4).map((item: any) => (
              <li key={`${item.id}-${item.at}`} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate">
                  {item.title} <span className="text-muted">· {item.actor ?? "—"}</span>
                </span>
                <StatusBadge status={item.status} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
