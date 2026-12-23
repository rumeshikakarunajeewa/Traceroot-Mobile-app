import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Paperclip, Search, XCircle } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Filters, Pagination } from "@/components/DataTable";
import { Badge, Card, EmptyState, PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { signedUrls } from "@/server/storage";
import { DISPUTE_CATEGORIES, listDisputes, type DisputeRow } from "@/server/repos/governance";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";
import { oneOf, page as pageOf, str, withParams } from "@/lib/params";
import { updateDisputeAction } from "./actions";

export const metadata: Metadata = { title: "Disputes" };

const STATUSES = ["active", "open", "under_investigation", "resolved", "dismissed", "all"] as const;

function Party({ label, id, name, role }: { label: string; id: string; name: string | null; role: string | null }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <Link href={`/users/${id}`} className="font-semibold hover:underline">
        {name ?? "User"}
      </Link>
      {role ? <span className="ml-1.5 text-xs text-muted">({role})</span> : null}
    </div>
  );
}

async function DisputeCard({ d, canEdit }: { d: DisputeRow; canEdit: boolean }) {
  const evidence = (await signedUrls(d.evidence_urls ?? [], "cultivation-photos")).filter(Boolean) as string[];
  const open = d.status === "open" || d.status === "under_investigation";
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold">{d.dispute_code}</span>
            <StatusBadge status={d.status} />
            <Badge tone={d.category === "record_tampering" ? "red" : "blue"}>{humanize(d.category)}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted">
            Filed {timeAgo(d.created_at)} · {formatDateTime(d.created_at)}
          </p>
        </div>
        <div className="text-right text-xs text-muted">
          {d.order_id ? (
            <Link href={`/orders?q=${encodeURIComponent(d.order_id)}`} className="block hover:underline">
              Order {d.order_id}
            </Link>
          ) : null}
          {d.contract_id ? <span className="block">Agreement: {d.contract_crop ?? d.contract_id.slice(0, 8)}</span> : null}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Party label="Reported by" id={d.reporter_id} name={d.reporter_name} role={d.reporter_role} />
        <Party label="Against" id={d.respondent_id} name={d.respondent_name} role={d.respondent_role} />
      </div>

      <p className="mt-4 whitespace-pre-line rounded-lg bg-cream p-3 text-sm">{d.description}</p>

      {evidence.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {evidence.map((url, i) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs hover:bg-brand-50"
            >
              <Paperclip className="size-3" /> Evidence {i + 1}
            </a>
          ))}
        </div>
      ) : null}

      {d.resolution_notes ? (
        <div className="mt-3 border-l-2 border-brand-300 pl-3 text-sm">
          <p className="text-xs text-muted">
            {open ? "Admin notes" : `Closed by ${d.resolver_name ?? "admin"} · ${formatDateTime(d.resolved_at)}`}
          </p>
          <p>{d.resolution_notes}</p>
        </div>
      ) : null}

      {canEdit && open ? (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          {d.status === "open" ? (
            <ActionForm
              action={updateDisputeAction}
              fields={{ disputeId: d.id, status: "under_investigation" }}
              label="Start investigation"
              icon={<Search className="size-3.5" />}
              reason="Note for the parties (optional)"
              reasonOptional
            />
          ) : null}
          <ActionForm
            action={updateDisputeAction}
            fields={{ disputeId: d.id, status: "resolved" }}
            label="Resolve"
            variant="primary"
            icon={<CheckCircle2 className="size-3.5" />}
            reason="Resolution: what was decided?"
          />
          <ActionForm
            action={updateDisputeAction}
            fields={{ disputeId: d.id, status: "dismissed" }}
            label="Dismiss"
            variant="danger"
            icon={<XCircle className="size-3.5" />}
            reason="Why is this dispute being dismissed?"
          />
        </div>
      ) : null}
    </Card>
  );
}

export default async function DisputesPage(props: PageProps<"/disputes">) {
  const sp = await props.searchParams;
  const status = oneOf(sp, "status", STATUSES, "active");
  const category = oneOf(sp, "category", ["", ...DISPUTE_CATEGORIES] as const, "");
  const page = pageOf(sp);
  const [{ rows, total, byStatus }, admin] = await Promise.all([
    listDisputes({ q: str(sp, "q"), status: status === "all" ? "" : status, category, page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";
  const count = (s: string) => byStatus[s] ?? 0;

  return (
    <div>
      <PageHeader
        title="Disputes"
        description="Complaints between farmers, buyers and suppliers: quality, delivery, payment or tampered records."
      />
      <Tabs
        active={status}
        tabs={STATUSES.map((s) => ({
          key: s,
          label: s === "active" ? "Needs action" : humanize(s),
          href: `/disputes${withParams({}, { status: s })}`,
          count:
            s === "active"
              ? count("open") + count("under_investigation")
              : s === "all"
                ? Object.values(byStatus).reduce((a, b) => a + b, 0)
                : count(s),
        }))}
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search code, party, order or description…"
        selects={[
          {
            name: "category",
            label: "Category",
            options: [{ value: "", label: "All" }, ...DISPUTE_CATEGORIES.map((c) => ({ value: c, label: humanize(c) }))],
          },
        ]}
        extra={<input type="hidden" name="status" value={status} />}
      />
      {rows.length === 0 ? (
        <EmptyState title="No disputes here" description="Nothing matches these filters." />
      ) : (
        <div className="space-y-4">
          {rows.map((d) => (
            <DisputeCard key={d.id} d={d} canEdit={canEdit} />
          ))}
        </div>
      )}
      <Pagination sp={sp} page={page} total={total} basePath="/disputes" />
    </div>
  );
}
