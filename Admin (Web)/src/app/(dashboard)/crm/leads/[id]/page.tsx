import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Card, EmptyState, PageHeader, StatusBadge, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { str } from "@/lib/params";
import { hasRole, requireAdmin } from "@/server/auth";
import {
  CRM_LEAD_PRIORITIES,
  CRM_LEAD_STATUSES,
  CRM_LEAD_TYPES,
  getCrmLead,
} from "@/server/repos/crm-leads";
import { addLeadNoteAction, updateLeadAction } from "../actions";

export const metadata: Metadata = { title: "Lead details" };

export default async function CrmLeadDetailsPage(props: PageProps<"/crm/leads/[id]">) {
  const [{ id }, searchParams, admin] = await Promise.all([
    props.params,
    props.searchParams,
    requireAdmin(),
  ]);
  const result = await getCrmLead(id);
  if (!result) notFound();

  const { lead, notes } = result;
  const canManage = hasRole(admin, "admin");
  const error = str(searchParams, "error");
  const saved = str(searchParams, "saved") === "1";

  return (
    <div className="space-y-6">
      <PageHeader
        title={lead.contact_name}
        description={`${humanize(lead.lead_type)} lead${lead.organization_name ? ` · ${lead.organization_name}` : ""}`}
        actions={
          <Link href="/crm/leads" className={buttonClass("secondary", "sm")}>
            Back to leads
          </Link>
        }
      />

      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">
          Lead details saved.
        </p>
      ) : null}

      <Card title="Lead details">
        {canManage ? (
          <form action={updateLeadAction} id="lead-form" className="space-y-5">
            <input type="hidden" name="leadId" value={lead.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="label">Lead type</span>
                <select name="leadType" className="input" defaultValue={lead.lead_type}>
                  {CRM_LEAD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {humanize(type)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Contact name</span>
                <input name="contactName" className="input" maxLength={120} defaultValue={lead.contact_name} required />
              </label>
              <label>
                <span className="label">Email</span>
                <input
                  name="contactEmail"
                  type="email"
                  className="input"
                  maxLength={254}
                  defaultValue={lead.contact_email ?? ""}
                />
              </label>
              <label>
                <span className="label">Phone</span>
                <input
                  name="contactPhone"
                  type="tel"
                  className="input"
                  maxLength={40}
                  defaultValue={lead.contact_phone ?? ""}
                />
              </label>
              <label>
                <span className="label">Farm or organization</span>
                <input
                  name="organizationName"
                  className="input"
                  maxLength={160}
                  defaultValue={lead.organization_name ?? ""}
                />
              </label>
              <label>
                <span className="label">District</span>
                <input name="district" className="input" maxLength={120} defaultValue={lead.district ?? ""} />
              </label>
              <label>
                <span className="label">Lead source</span>
                <input name="source" className="input" maxLength={120} defaultValue={lead.source ?? ""} />
              </label>
              <label>
                <span className="label">Status</span>
                <select name="status" className="input" defaultValue={lead.status}>
                  {CRM_LEAD_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {humanize(status)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Priority</span>
                <select name="priority" className="input" defaultValue={lead.priority}>
                  {CRM_LEAD_PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {humanize(priority)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Follow-up date</span>
                <input
                  name="followUpDate"
                  type="date"
                  className="input"
                  defaultValue={lead.follow_up_date ?? ""}
                />
              </label>
            </div>
            <label className="block">
              <span className="label">Lead details</span>
              <textarea
                name="details"
                className="input min-h-24"
                maxLength={4000}
                rows={4}
                defaultValue={lead.details ?? ""}
              />
            </label>
            <button type="submit" className={buttonClass("primary")}>
              Save lead
            </button>
          </form>
        ) : (
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <Detail label="Contact name" value={lead.contact_name} />
            <Detail label="Lead type" value={humanize(lead.lead_type)} />
            <Detail label="Email" value={lead.contact_email} />
            <Detail label="Phone" value={lead.contact_phone} />
            <Detail label="Farm or organization" value={lead.organization_name} />
            <Detail label="District" value={lead.district} />
            <Detail label="Lead source" value={lead.source} />
            <Detail label="Follow-up date" value={formatDate(lead.follow_up_date)} />
            <div>
              <dt className="label">Status</dt>
              <dd className="mt-1"><StatusBadge status={lead.status} /></dd>
            </div>
            <div>
              <dt className="label">Priority</dt>
              <dd className="mt-1"><StatusBadge status={lead.priority} /></dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="label">Lead details</dt>
              <dd className="mt-1 whitespace-pre-wrap">{lead.details ?? "—"}</dd>
            </div>
          </dl>
        )}
        <p className="mt-5 border-t border-line pt-3 text-xs text-muted">
          Created {formatDateTime(lead.created_at)} · Updated {formatDateTime(lead.updated_at)}
        </p>
      </Card>

      <Card title="Notes history">
        {canManage ? (
          <div className="mb-5">
            <ActionForm
              action={addLeadNoteAction}
              fields={{ leadId: lead.id }}
              label="Add note"
              variant="primary"
              reason="Add a note to this lead"
              reasonMaxLength={4000}
            />
          </div>
        ) : null}
        {notes.length === 0 ? (
          <EmptyState title="No notes have been added." />
        ) : (
          <ol className="space-y-4">
            {notes.map((note) => (
              <li key={note.id} className="border-l-2 border-brand-200 pl-4">
                <p className="whitespace-pre-wrap text-sm">{note.note}</p>
                <p className="mt-1 text-xs text-muted">
                  {note.author_name ?? "Admin"} · {formatDateTime(note.created_at)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="mt-1 break-words">{value ?? "—"}</dd>
    </div>
  );
}
