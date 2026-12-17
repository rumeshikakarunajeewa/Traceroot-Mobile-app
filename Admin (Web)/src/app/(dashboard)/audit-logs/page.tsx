import type { Metadata } from "next";
import Link from "next/link";
import { Download, Globe, Smartphone } from "lucide-react";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, LinkButton, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { listAuditLogs, type AuditRow } from "@/server/repos/reports";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";

export const metadata: Metadata = { title: "Audit log" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function Details({ value }: { value: AuditRow["details"] }) {
  if (!value || Object.keys(value).length === 0) return <span className="text-muted">—</span>;
  const entries = Object.entries(value).slice(0, 4);
  return (
    <dl className="max-w-sm space-y-0.5 text-xs">
      {entries.map(([k, v]) => (
        <div key={k} className="flex gap-1.5">
          <dt className="shrink-0 text-muted">{humanize(k)}:</dt>
          <dd className="truncate" title={typeof v === "string" ? v : JSON.stringify(v)}>
            {typeof v === "string" ? v : JSON.stringify(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default async function AuditLogsPage(props: PageProps<"/audit-logs">) {
  await requireAdmin();
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const source = oneOf(sp, "source", ["", "web", "mobile", "system"] as const, "");
  const fromDay = str(sp, "from");
  const toDay = str(sp, "to");
  const { rows, total, entities } = await listAuditLogs({
    q: str(sp, "q"),
    source,
    entity: str(sp, "entity"),
    from: DAY.test(fromDay) ? new Date(`${fromDay}T00:00:00+05:30`).toISOString() : null,
    to: DAY.test(toDay) ? new Date(new Date(`${toDay}T00:00:00+05:30`).getTime() + 86_400_000).toISOString() : null,
    page,
  });

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Every admin decision, from the mobile admin screens and this web console. Entries cannot be edited."
        actions={
          <LinkButton href={`/api/export/audit-logs?format=csv${DAY.test(fromDay) ? `&from=${fromDay}` : ""}${DAY.test(toDay) ? `&to=${toDay}` : ""}`} size="sm" prefetch={false}>
            <Download className="size-3.5" /> Export CSV
          </LinkButton>
        }
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search action, admin, target or details…"
        selects={[
          {
            name: "source",
            label: "Source",
            options: [
              { value: "", label: "All" },
              { value: "web", label: "Web console" },
              { value: "mobile", label: "Mobile app" },
              { value: "system", label: "System" },
            ],
          },
          {
            name: "entity",
            label: "Target",
            options: [{ value: "", label: "All" }, ...entities.map((e) => ({ value: e, label: humanize(e) }))],
          },
        ]}
        extra={
          <>
            <label>
              <span className="label">From</span>
              <input type="date" name="from" defaultValue={fromDay} className="input" />
            </label>
            <label>
              <span className="label">To</span>
              <input type="date" name="to" defaultValue={toDay} className="input" />
            </label>
          </>
        }
      />
      <DataTable<AuditRow>
        rows={rows}
        rowKey={(r) => r.id}
        empty="No audit entries match."
        columns={[
          {
            header: "When",
            cell: (r) => (
              <span className="text-xs" title={formatDateTime(r.created_at)}>
                {formatDateTime(r.created_at)}
                <span className="block text-muted">{timeAgo(r.created_at)}</span>
              </span>
            ),
          },
          {
            header: "Admin",
            cell: (r) => (
              <div className="text-sm">
                <p className="font-semibold">{r.web_admin_name ?? r.profile_name ?? "Admin"}</p>
                {r.web_admin_email ? <p className="text-xs text-muted">{r.web_admin_email}</p> : null}
              </div>
            ),
          },
          {
            header: "Source",
            cell: (r) =>
              r.source === "web" ? (
                <Badge tone="blue">
                  <Globe className="mr-1 inline size-3" />
                  Web
                </Badge>
              ) : r.source === "mobile" ? (
                <Badge tone="purple">
                  <Smartphone className="mr-1 inline size-3" />
                  Mobile
                </Badge>
              ) : (
                <Badge>System</Badge>
              ),
          },
          { header: "Action", cell: (r) => <span className="font-mono text-xs font-semibold">{r.action}</span> },
          {
            header: "Target",
            cell: (r) => (
              <div className="text-xs">
                <p>{humanize(r.target_entity)}</p>
                {r.target_id ? (
                  r.target_entity === "profiles" ? (
                    <Link href={`/users/${r.target_id}`} className="font-mono text-muted hover:underline">
                      {r.target_id.slice(0, 8)}
                    </Link>
                  ) : r.target_entity === "harvests" ? (
                    <Link href={`/harvests/${r.target_id}`} className="font-mono text-muted hover:underline">
                      {r.target_id.slice(0, 8)}
                    </Link>
                  ) : (
                    <span className="font-mono text-muted" title={r.target_id}>
                      {r.target_id.length > 12 ? r.target_id.slice(0, 8) + "…" : r.target_id}
                    </span>
                  )
                ) : null}
              </div>
            ),
          },
          { header: "Details", cell: (r) => <Details value={r.details} /> },
        ]}
      />
      <Pagination sp={sp} page={page} total={total} basePath="/audit-logs" />
    </div>
  );
}
