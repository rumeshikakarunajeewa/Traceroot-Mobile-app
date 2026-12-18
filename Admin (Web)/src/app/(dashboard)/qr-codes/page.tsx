import type { Metadata } from "next";
import Link from "next/link";
import { Check, Undo2, X } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Filters, Pagination } from "@/components/DataTable";
import { Badge, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { listQrRequests, qrDataUrl, traceUrlFor } from "@/server/repos/qr";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";
import { oneOf, page as pageOf, str } from "@/lib/params";
import { reviewQrAction } from "./actions";

export const metadata: Metadata = { title: "QR approvals" };

export default async function QrCodesPage(props: PageProps<"/qr-codes">) {
  const sp = await props.searchParams;
  const status = oneOf(sp, "status", ["pending", "approved", "rejected", "revoked", "all"] as const, "pending");
  const page = pageOf(sp);
  const [{ rows, total }, admin] = await Promise.all([
    listQrRequests({ status: status === "all" ? "" : status, q: str(sp, "q"), page }),
    getCurrentAdmin(),
  ]);
  const canEdit = admin?.role !== "viewer";
  const images = await Promise.all(rows.map((r) => qrDataUrl(traceUrlFor(r))));

  return (
    <div>
      <PageHeader
        title="QR traceability approvals"
        description="Farmers request a QR code for a farming journey. The QR card and the public /trace page only work after an admin approves it. Check that the journey has genuine, photo-backed records first."
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search QR code, crop or farmer…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "pending", label: "Pending" },
              { value: "approved", label: "Approved" },
              { value: "rejected", label: "Rejected" },
              { value: "revoked", label: "Revoked" },
              { value: "all", label: "All" },
            ],
          },
        ]}
      />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-line bg-white">
          <EmptyState title="No QR requests here." description="New requests appear when a farmer taps “Generate QR Traceability Card”." />
        </div>
      ) : (
        <ul className="space-y-4">
          {rows.map((r, i) => {
            const records = Number(r.records);
            const valid = Number(r.valid_hashes);
            const photos = Number(r.photos);
            const warnings = [
              records === 0 && "No cultivation records yet",
              valid < records && `${records - valid} record(s) with an invalid hash`,
              records > 0 && photos === 0 && "No photo evidence",
              !r.farmer_verified && "Farmer is not verified",
            ].filter(Boolean) as string[];
            const url = traceUrlFor(r);
            return (
              <li key={r.id} className="flex flex-wrap gap-6 rounded-xl border border-line bg-white p-5 shadow-sm">
                <div className="flex flex-col items-center gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={images[i]} alt={`QR code for ${r.crop_name ?? "journey"}`} className="size-36 rounded-lg border border-line" />
                  <span className="font-mono text-xs text-muted">{r.request_code}</span>
                </div>
                <div className="min-w-64 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/harvests/${r.harvest_id}`} className="text-base font-semibold text-brand-700 hover:underline">
                      {r.crop_emoji ? `${r.crop_emoji} ` : ""}
                      {r.crop_name ?? "Journey"}
                    </Link>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    <Link href={`/users/${r.farmer_id}`} className="hover:underline">
                      {r.farmer_name ?? "Farmer"}
                    </Link>{" "}
                    · {humanize(r.harvest_status)} · stage {humanize(r.current_stage)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <Badge tone="blue">{records} records</Badge>
                    <Badge tone={photos > 0 ? "green" : "gray"}>{photos} photos</Badge>
                    <Badge tone={valid === records ? "green" : "red"}>
                      {valid}/{records} valid hashes
                    </Badge>
                    {Number(r.corrections) > 0 ? <Badge tone="amber">{r.corrections} corrections</Badge> : null}
                    {r.farmer_verified ? <Badge tone="green">Verified farmer</Badge> : <Badge tone="gray">Unverified farmer</Badge>}
                  </div>
                  {warnings.length && r.status === "pending" ? (
                    <ul className="mt-3 list-inside list-disc text-xs text-amber-800">
                      {warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="mt-3 break-all text-xs text-muted">
                    Encodes <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{url}</a>
                  </p>
                  <p className="mt-1 text-xs text-muted" title={formatDateTime(r.created_at)}>
                    Requested {timeAgo(r.created_at)}
                    {r.reviewed_at ? ` · reviewed ${formatDateTime(r.reviewed_at)}${r.reviewer_name ? ` by ${r.reviewer_name}` : ""}` : ""}
                  </p>
                  {r.admin_notes ? <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-sm">Admin notes: {r.admin_notes}</p> : null}
                </div>
                {canEdit ? (
                  <div className="flex flex-col items-start gap-2">
                    {r.status === "pending" ? (
                      <>
                        <ActionForm
                          action={reviewQrAction}
                          fields={{ requestId: r.id, decision: "approve" }}
                          label="Approve QR"
                          variant="primary"
                          confirm={warnings.length ? `Approve despite: ${warnings.join("; ")}?` : "Approve this QR code?"}
                          icon={<Check className="size-3.5" />}
                        />
                        <ActionForm
                          action={reviewQrAction}
                          fields={{ requestId: r.id, decision: "reject" }}
                          label="Reject"
                          variant="danger"
                          reason="Reason (sent to the farmer)"
                          icon={<X className="size-3.5" />}
                        />
                      </>
                    ) : null}
                    {r.status === "approved" ? (
                      <ActionForm
                        action={reviewQrAction}
                        fields={{ requestId: r.id, decision: "revoke" }}
                        label="Revoke"
                        variant="danger"
                        reason="Why revoke this QR code?"
                        icon={<Undo2 className="size-3.5" />}
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Pagination sp={sp} page={page} total={total} basePath="/qr-codes" />
    </div>
  );
}
