import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck, ShieldOff } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { TrustScoreForm } from "./TrustScoreForm";
import { Badge, Card, DetailList, PageHeader, StatusBadge } from "@/components/ui";
import { getMember } from "@/server/repos/users";
import { getCurrentAdmin } from "@/server/auth";
import { formatDateTime, formatLKR, humanize, timeAgo } from "@/lib/format";
import { setVerifiedAction } from "../actions";

export const metadata: Metadata = { title: "Member" };

const HIDDEN_KEYS = new Set(["id", "role_locked", "updated_at"]);

function renderValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (typeof value === "object") return <code className="text-xs">{JSON.stringify(value)}</code>;
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return formatDateTime(s);
  return s;
}

export default async function MemberPage(props: PageProps<"/users/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [m, admin] = await Promise.all([getMember(id), getCurrentAdmin()]);
  if (!m) notFound();
  const canEdit = admin?.role !== "viewer";
  const p = m.profile;

  return (
    <div className="space-y-6">
      <Link href="/users" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
        <ArrowLeft className="size-4" /> Members
      </Link>
      <PageHeader
        title={String(p.full_name || "Unnamed member")}
        description={`${humanize(String(p.role))} · joined ${formatDateTime(p.created_at as string)}`}
        actions={
          canEdit && p.role === "supplier" ? (
            p.is_verified ? (
              <ActionForm
                action={setVerifiedAction}
                fields={{ userId: id, verified: "false" }}
                label="Remove verification"
                reason="Why remove the verified badge?"
                variant="danger"
                icon={<ShieldOff className="size-3.5" />}
              />
            ) : (
              <ActionForm
                action={setVerifiedAction}
                fields={{ userId: id, verified: "true" }}
                label="Verify member"
                variant="primary"
                confirm="Mark this member as verified?"
                icon={<ShieldCheck className="size-3.5" />}
              />
            )
          ) : null
        }
      />

      <div className="flex flex-wrap gap-2">
        <StatusBadge status={String(p.role)} />
        {p.role === "supplier" && (p.is_verified ? <Badge tone="green">Verified</Badge> : <Badge tone="gray">Unverified</Badge>)}
        <Badge tone="blue">Trust {m.extra.trustScore}</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Profile" className="lg:col-span-2">
          <DetailList
            items={Object.entries(p)
              .filter(([k]) => !HIDDEN_KEYS.has(k))
              .map(([k, v]) => ({ label: humanize(k), value: renderValue(v) }))}
          />
          {m.roleProfile ? (
            <>
              <h3 className="mb-3 mt-6 border-t border-line pt-4 text-sm font-semibold text-brand-800">
                {humanize(String(p.role))} details
              </h3>
              <DetailList
                items={Object.entries(m.roleProfile)
                  .filter(([k]) => !HIDDEN_KEYS.has(k))
                  .map(([k, v]) => ({ label: humanize(k), value: renderValue(v) }))}
              />
            </>
          ) : null}
        </Card>
        <div className="space-y-6">
          <Card title="Account">
            <DetailList
              items={[
                { label: "Email", value: m.auth?.email ?? String(p.email ?? "—") },
                { label: "Sign-in methods", value: (m.auth?.providers ?? []).join(", ") || "—" },
                { label: "Email confirmed", value: formatDateTime(m.auth?.email_confirmed_at) },
                { label: "Last sign-in", value: formatDateTime(m.auth?.last_sign_in_at) },
              ]}
            />
          </Card>
          {p.role === "supplier" && <Card title="Verification">
            {m.verification ? (
              <DetailList
                items={[
                  { label: "Status", value: <StatusBadge status={m.verification.status} /> },
                  { label: "Document", value: humanize(m.verification.document_type) },
                  { label: "Number", value: m.verification.document_number ?? "—" },
                  { label: "Submitted", value: formatDateTime(m.verification.submitted_at) },
                  { label: "Reviewer notes", value: m.verification.reviewer_notes ?? "—" },
                ]}
              />
            ) : (
              <p className="text-sm text-muted">No verification request submitted.</p>
            )}
            <Link href={`/verifications?q=${encodeURIComponent(String(p.email ?? p.full_name ?? ""))}`} className="mt-3 inline-block text-xs text-brand-600 hover:underline">
              Open verification queue
            </Link>
          </Card>}
          {canEdit && p.role !== "admin" ? (
            <Card title="Trust score">
              <TrustScoreForm userId={id} current={m.extra.trustScore} />
            </Card>
          ) : null}
        </div>
      </div>

      <Card title="Activity totals">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(m.stats).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-cream p-3">
              <p className="text-xs text-muted">{humanize(k)}</p>
              <p className="text-lg font-bold text-brand-800">
                {/value|amount|revenue|spent/i.test(k) ? formatLKR(Number(v)) : Number(v).toLocaleString()}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="History" padded={false}>
        {m.history.length === 0 ? (
          <p className="p-5 text-sm text-muted">No activity yet.</p>
        ) : (
          <ol className="divide-y divide-line">
            {m.history.map((e, i) => (
              <li key={`${e.kind}-${e.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <div>
                  <p className="text-sm">
                    <Badge tone="gray">{humanize(e.kind)}</Badge>{" "}
                    {e.href ? (
                      <Link href={e.href} className="ml-1 font-medium text-brand-700 hover:underline">
                        {e.title}
                      </Link>
                    ) : (
                      <span className="ml-1 font-medium">{e.title}</span>
                    )}
                  </p>
                  {e.detail ? <p className="mt-0.5 text-xs text-muted">{e.detail}</p> : null}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted">
                  {e.amount != null ? <span>{formatLKR(e.amount)}</span> : null}
                  {e.status ? <StatusBadge status={e.status} /> : null}
                  <span title={formatDateTime(e.at)}>{timeAgo(e.at)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
