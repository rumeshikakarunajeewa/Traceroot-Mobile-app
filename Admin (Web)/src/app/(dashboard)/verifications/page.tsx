import type { Metadata } from "next";
import Link from "next/link";
import { Check, FileText, HelpCircle, X } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Filters, Pagination } from "@/components/DataTable";
import { Badge, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listVerifications } from "@/server/repos/verifications";
import { signedUrls } from "@/server/storage";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { reviewVerificationAction } from "./actions";

export const metadata: Metadata = { title: "Verifications" };

export default async function VerificationsPage(props: PageProps<"/verifications">) {
  const sp = await props.searchParams;
  const status = oneOf(sp, "status", ["pending", "more_info_needed", "approved", "rejected", "all"] as const, "pending");
  const role = oneOf(sp, "role", ["", "farmer", "buyer", "supplier"] as const, "");
  const page = pageOf(sp);
  const [{ rows, total }, admin] = await Promise.all([
    listVerifications({ status: status === "all" ? "" : status, role, q: str(sp, "q"), page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";
  const docs = await Promise.all(rows.map((r) => signedUrls(r.document_urls ?? [], "verification-documents")));

  return (
    <div>
      <PageHeader
        title="Verification requests"
        description="Members submit NIC, business registration, land deeds or organic certificates. Approving one marks the account as verified in the app."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search applicant name, email or document number…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "pending", label: "Pending" },
              { value: "more_info_needed", label: "More info needed" },
              { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" },
              { value: "all", label: "All" },
            ],
          },
          {
            name: "role",
            label: "Role",
            options: [
              { value: "", label: "All roles" },
              { value: "farmer", label: "Farmers" },
              { value: "buyer", label: "Buyers" },
              { value: "supplier", label: "Suppliers" },
            ],
          },
        ]}
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-line bg-white">
          <EmptyState title="No verification requests here." description="Change the filters to see other requests." />
        </div>
      ) : (
        <ul className="space-y-4">
          {rows.map((r, i) => {
            const open = r.status === "pending" || r.status === "more_info_needed";
            return (
              <li key={r.id} className="rounded-xl border border-line bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/users/${r.user_id}`} className="text-base font-semibold text-brand-700 hover:underline">
                        {r.user_name ?? "Applicant"}
                      </Link>
                      <StatusBadge status={r.role} />
                      <StatusBadge status={r.status} />
                      {r.is_verified ? <Badge tone="green">Already verified</Badge> : null}
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      {humanize(r.document_type)}
                      {r.document_number ? ` · ${r.document_number}` : ""} · {r.email ?? "no email"} · {r.district ?? "—"}
                    </p>
                    <p className="mt-1 text-xs text-muted" title={formatDateTime(r.submitted_at)}>
                      Submitted {timeAgo(r.submitted_at)}
                      {r.reviewed_at ? ` · reviewed ${formatDateTime(r.reviewed_at)}${r.reviewer_name ? ` by ${r.reviewer_name}` : ""}` : ""}
                    </p>
                    {r.reviewer_notes ? (
                      <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-sm">Reviewer notes: {r.reviewer_notes}</p>
                    ) : null}
                  </div>
                  {open && canEdit ? (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionForm
                        action={reviewVerificationAction}
                        fields={{ requestId: r.id, decision: "approved" }}
                        label="Approve"
                        variant="primary"
                        confirm="Approve these documents and verify the member?"
                        icon={<Check className="size-3.5" />}
                      />
                      <ActionForm
                        action={reviewVerificationAction}
                        fields={{ requestId: r.id, decision: "more_info_needed" }}
                        label="Ask for more info"
                        reason="What is missing?"
                        icon={<HelpCircle className="size-3.5" />}
                      />
                      <ActionForm
                        action={reviewVerificationAction}
                        fields={{ requestId: r.id, decision: "rejected" }}
                        label="Reject"
                        variant="danger"
                        reason="Reason for rejection (sent to the member)"
                        icon={<X className="size-3.5" />}
                      />
                    </div>
                  ) : null}
                </div>
                <div className="mt-4">
                  <p className="label">Documents ({r.document_urls?.length ?? 0})</p>
                  {docs[i].length === 0 ? (
                    <p className="text-sm text-muted">No files attached.</p>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {docs[i].map((url, j) =>
                        url ? (
                          <a
                            key={j}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group block w-40 overflow-hidden rounded-lg border border-line"
                          >
                            {/\.pdf(\?|$)/i.test(url) ? (
                              <span className="flex h-28 items-center justify-center bg-cream text-brand-700">
                                <FileText className="size-8" />
                              </span>
                            ) : (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={url} alt={`Document ${j + 1}`} className="h-28 w-full object-cover group-hover:opacity-90" />
                            )}
                            <span className="block px-2 py-1 text-xs text-brand-700">Open document {j + 1}</span>
                          </a>
                        ) : (
                          <span key={j} className="rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted">
                            File {j + 1} unavailable
                          </span>
                        ),
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination sp={sp} page={page} total={total} basePath="/verifications" />
    </div>
  );
}
