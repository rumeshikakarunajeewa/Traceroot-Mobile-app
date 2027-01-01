import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, LinkButton, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { formatDate, formatNumber, humanize } from "@/lib/format";
import { oneOf, page as pageOf, str, type SearchParams } from "@/lib/params";
import { hasRole, requireAdmin } from "@/server/auth";
import {
  CRM_LEAD_FOLLOW_UP_FILTERS,
  CRM_LEAD_PRIORITIES,
  CRM_LEAD_STATUSES,
  CRM_LEAD_TYPES,
  getCrmLeadSummary,
  listCrmLeads,
  type CrmLead,
} from "@/server/repos/crm-leads";

export const metadata: Metadata = { title: "CRM Leads" };

const todayInColombo = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

function filters(sp: SearchParams) {
  return {
    q: str(sp, "q").slice(0, 100),
    status: oneOf(sp, "status", ["", ...CRM_LEAD_STATUSES] as const, ""),
    priority: oneOf(sp, "priority", ["", ...CRM_LEAD_PRIORITIES] as const, ""),
    leadType: oneOf(sp, "leadType", ["", ...CRM_LEAD_TYPES] as const, ""),
    followUp: oneOf(sp, "followUp", CRM_LEAD_FOLLOW_UP_FILTERS, "all"),
    page: pageOf(sp),
  };
}

export default async function CrmLeadsPage(props: PageProps<"/crm/leads">) {
  const admin = await requireAdmin();
  const canManage = hasRole(admin, "admin");
  const sp = await props.searchParams;
  const selected = filters(sp);
  const today = todayInColombo();
  const error = str(sp, "error");
  const [result, summary] = await Promise.all([
    listCrmLeads({ ...selected, today }),
    getCrmLeadSummary(today),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Manage prospective farmers, buyers, suppliers, and agricultural organizations."
        actions={
          <>
            <LinkButton href="/crm" size="sm" variant="secondary">
              CRM overview
            </LinkButton>
            {canManage ? (
              <LinkButton href="/crm/leads/new" size="sm">
                Add lead
              </LinkButton>
            ) : null}
          </>
        }
      />

      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="All leads" value={formatNumber(summary.total)} />
        <StatCard label="New" value={formatNumber(summary.new)} />
        <StatCard label="Qualified" value={formatNumber(summary.qualified)} />
        <StatCard
          label="Follow-ups overdue"
          value={formatNumber(summary.overdueFollowUps)}
          hint={`${formatNumber(summary.followUpsToday)} due today`}
          tone={summary.overdueFollowUps > 0 ? "warn" : "good"}
        />
      </div>

      <Filters
        sp={sp}
        searchPlaceholder="Search name, contact, organization, or district…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [
              { value: "", label: "All statuses" },
              ...CRM_LEAD_STATUSES.map((status) => ({ value: status, label: humanize(status) })),
            ],
          },
          {
            name: "priority",
            label: "Priority",
            options: [
              { value: "", label: "All priorities" },
              ...CRM_LEAD_PRIORITIES.map((priority) => ({ value: priority, label: humanize(priority) })),
            ],
          },
          {
            name: "leadType",
            label: "Lead type",
            options: [
              { value: "", label: "All types" },
              ...CRM_LEAD_TYPES.map((leadType) => ({ value: leadType, label: humanize(leadType) })),
            ],
          },
          {
            name: "followUp",
            label: "Follow-up",
            options: CRM_LEAD_FOLLOW_UP_FILTERS.map((followUp) => ({
              value: followUp,
              label: followUp === "all" ? "All follow-ups" : humanize(followUp),
            })),
          },
        ]}
      />

      <DataTable<CrmLead>
        rows={result.rows}
        rowKey={(lead) => lead.id}
        empty="No leads match these filters."
        emptyDescription={canManage ? "Add a lead to begin tracking a new marketplace relationship." : undefined}
        columns={[
          {
            header: "Lead",
            cell: (lead) => (
              <div>
                <Link href={`/crm/leads/${lead.id}`} className="font-semibold text-brand-700 hover:underline">
                  {lead.contact_name}
                </Link>
                <p className="mt-0.5 text-xs text-muted">{humanize(lead.lead_type)}</p>
              </div>
            ),
          },
          {
            header: "Contact",
            cell: (lead) => (
              <div className="text-xs">
                {lead.contact_email ? <p>{lead.contact_email}</p> : null}
                {lead.contact_phone ? <p>{lead.contact_phone}</p> : null}
                {!lead.contact_email && !lead.contact_phone ? "—" : null}
              </div>
            ),
          },
          {
            header: "Organization",
            cell: (lead) => (
              <span>
                {lead.organization_name ?? "—"}
                {lead.district ? <span className="block text-xs text-muted">{lead.district}</span> : null}
              </span>
            ),
          },
          { header: "Status", cell: (lead) => <StatusBadge status={lead.status} /> },
          {
            header: "Priority",
            cell: (lead) => (
              <Badge tone={lead.priority === "high" ? "red" : lead.priority === "normal" ? "blue" : "gray"}>
                {humanize(lead.priority)}
              </Badge>
            ),
          },
          {
            header: "Follow-up",
            cell: (lead) => {
              const overdue =
                lead.follow_up_date &&
                lead.follow_up_date < today &&
                lead.status !== "converted" &&
                lead.status !== "disqualified";
              return (
                <span className={overdue ? "font-medium text-amber-700" : ""}>
                  {formatDate(lead.follow_up_date)}
                </span>
              );
            },
          },
          { header: "Created", cell: (lead) => formatDate(lead.created_at) },
        ]}
      />
      <Pagination sp={sp} page={result.page} total={result.total} basePath="/crm/leads" />
    </div>
  );
}
