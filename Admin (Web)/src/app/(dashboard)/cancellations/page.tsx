import type { Metadata } from "next";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import {
  listAgreementCancellations,
  listBuybackCancellations,
  type AgreementCancellationRow,
  type BuybackCancellationRow,
} from "@/server/repos/cancellations";
import { formatDateTime, formatNumber, humanize, timeAgo } from "@/lib/format";
import { oneOf, page as pageOf } from "@/lib/params";
import { reviewAgreementCancellationAction, reviewBuybackCancellationAction } from "./actions";

export const metadata: Metadata = { title: "Cancellation requests" };

type Review = typeof reviewBuybackCancellationAction;

function Decision({ action, id, canEdit, approveHint }: { action: Review; id: string; canEdit: boolean; approveHint: string }) {
  if (!canEdit) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      <ActionForm
        action={action}
        fields={{ requestId: id, decision: "approve" }}
        label="Approve"
        variant="primary"
        icon={<Check className="size-3.5" />}
        reason={approveHint}
        reasonOptional
      />
      <ActionForm
        action={action}
        fields={{ requestId: id, decision: "reject" }}
        label="Reject"
        variant="danger"
        icon={<X className="size-3.5" />}
        reason="Why reject this request? (sent to the requester)"
      />
    </div>
  );
}

function Reviewed({ name, at, notes }: { name: string | null; at: Date | null; notes: string | null }) {
  return (
    <div className="text-xs text-muted">
      {name ?? "Admin"} · {formatDateTime(at)}
      {notes ? <p className="mt-0.5 max-w-xs text-stone-700">“{notes}”</p> : null}
    </div>
  );
}

export default async function CancellationsPage(props: PageProps<"/cancellations">) {
  const sp = await props.searchParams;
  const tab = oneOf(sp, "tab", ["buyback", "agreements"] as const, "buyback");
  const statusParam = oneOf(sp, "status", ["all", "pending", "approved", "rejected", "withdrawn"] as const, "pending");
  const status = statusParam === "all" ? "" : statusParam;
  const page = pageOf(sp);
  const [buyback, agreements, admin] = await Promise.all([
    listBuybackCancellations({ status: tab === "buyback" ? status : "pending", page: tab === "buyback" ? page : 1 }),
    listAgreementCancellations({ status: tab === "agreements" ? status : "pending", page: tab === "agreements" ? page : 1 }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Cancellation requests"
        description="Once a buy-back project or a farmer–buyer agreement is under way, cancelling it needs an admin decision."
      />
      <Tabs
        active={tab}
        tabs={[
          { key: "buyback", label: "Buy-back projects", href: "/cancellations?tab=buyback", count: buyback.pending },
          { key: "agreements", label: "Farmer–buyer agreements", href: "/cancellations?tab=agreements", count: agreements.pending },
        ]}
      />
      <Filters
        sp={{ ...sp, status: statusParam }}
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "pending", label: "Pending" },
              { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" },
              { value: "withdrawn", label: "Withdrawn" },
              { value: "all", label: "All" },
            ],
          },
        ]}
        extra={<input type="hidden" name="tab" value={tab} />}
      />

      {tab === "buyback" ? (
        <>
          <DataTable<BuybackCancellationRow>
            rows={buyback.rows}
            rowKey={(r) => r.id}
            empty="No buy-back cancellation requests here."
            columns={[
              {
                header: "Request",
                cell: (r) => (
                  <div>
                    <p className="font-mono text-xs font-semibold">{r.request_code}</p>
                    <Badge tone={r.target_type === "program" ? "purple" : "blue"}>
                      {r.target_type === "program" ? "Whole project" : r.target_type === "application" ? (r.requester_role === "supplier" ? "Supplier rejection" : "Farmer application") : "Agreement"}
                    </Badge>
                  </div>
                ),
              },
              {
                header: "Project",
                cell: (r) => (
                  <div>
                    <p className="font-semibold">{r.crop_name ?? "—"}</p>
                    <p className="text-xs text-muted">
                      {r.farmer_name && `Farmer ${r.farmer_name} · `}{r.program_code} · {r.supplier_name ?? "Supplier"}
                    </p>
                    {r.target_type === "program" && r.status === "pending" ? (
                      <p className="text-xs text-amber-700">{r.active_agreements} open agreement(s)</p>
                    ) : null}
                  </div>
                ),
              },
              {
                header: "Requested by",
                cell: (r) => (
                  <div>
                    <Link href={`/users/${r.requested_by}`} className="hover:underline">
                      {r.requester_name ?? "User"}
                    </Link>
                    <p className="text-xs text-muted">
                      {humanize(r.requester_role)} · {timeAgo(r.created_at)}
                    </p>
                  </div>
                ),
              },
              { header: "Reason", cell: (r) => <p className="max-w-sm text-sm">{r.reason}</p> },
              { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: "Decision",
                cell: (r) =>
                  r.status === "pending" ? (
                    r.target_type === "agreement" ? (
                      <span className="text-xs text-muted">Legacy request</span>
                    ) : (
                      <Decision
                        action={reviewBuybackCancellationAction}
                        id={r.id}
                        canEdit={canEdit}
                        approveHint={
                          r.target_type === "program"
                            ? "Approving closes the whole project. Add a note (optional)."
                            : r.requester_role === "supplier"
                              ? "Approving rejects the accepted application and releases the farmer’s slot."
                              : "Approving withdraws this farmer from the project. Add a note (optional)."
                        }
                      />
                    )
                  ) : (
                    <Reviewed name={r.reviewer_name} at={r.reviewed_at} notes={r.admin_notes} />
                  ),
              },
            ]}
          />
          <Pagination sp={sp} page={page} total={buyback.total} basePath="/cancellations" />
        </>
      ) : (
        <>
          <DataTable<AgreementCancellationRow>
            rows={agreements.rows}
            rowKey={(r) => r.id}
            empty="No agreement cancellation requests here."
            columns={[
              {
                header: "Agreement",
                cell: (r) => (
                  <div>
                    <p className="font-semibold">{r.crop_required}</p>
                    <p className="text-xs text-muted">
                      {formatNumber(r.quantity)} {r.unit} · {r.farmer_name ?? "Farmer"} → {r.buyer_name ?? "Buyer"}
                    </p>
                    <StatusBadge status={r.contract_status} />
                  </div>
                ),
              },
              {
                header: "Requested by",
                cell: (r) => (
                  <div>
                    <Link href={`/users/${r.requested_by}`} className="hover:underline">
                      {r.requester_name ?? "User"}
                    </Link>
                    <p className="text-xs text-muted">
                      {humanize(r.requester_role ?? "user")} · {timeAgo(r.created_at)}
                    </p>
                  </div>
                ),
              },
              { header: "Reason", cell: (r) => <p className="max-w-sm text-sm">{r.reason}</p> },
              { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              {
                header: "Decision",
                cell: (r) =>
                  r.status === "pending" ? (
                    <Decision
                      action={reviewAgreementCancellationAction}
                      id={r.id}
                      canEdit={canEdit}
                      approveHint="Approving cancels the agreement and returns reserved stock. Add a note (optional)."
                    />
                  ) : (
                    <Reviewed name={r.reviewer_name} at={r.reviewed_at} notes={r.admin_notes} />
                  ),
              },
            ]}
          />
          <Pagination sp={sp} page={page} total={agreements.total} basePath="/cancellations" />
        </>
      )}
    </div>
  );
}
