import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Gavel, Handshake, QrCode, ShoppingCart, Users } from "lucide-react";
import { CRMMemberGrowthChart } from "@/components/CRMMemberGrowthChart";
import { CRMRelationshipChart } from "@/components/CRMRelationshipChart";
import { Card, EmptyState, LinkButton, PageHeader, StatCard, StatusBadge, buttonClass } from "@/components/ui";
import { formatDateTime, formatNumber } from "@/lib/format";
import {
  getCrmOverview,
  type CrmRegistrationRange,
  type CrmRelationshipActivity,
} from "@/server/repos/crm";
import { oneOf, str, type SearchParams } from "@/lib/params";

export const metadata: Metadata = { title: "CRM Overview" };

const REGISTRATION_RANGES: { value: CrmRegistrationRange; label: string }[] = [
  { value: "3m", label: "Last 3 months" },
  { value: "6m", label: "Last 6 months" },
  { value: "12m", label: "Last 12 months" },
];

const ACTIVITY_KIND_LABELS: Record<CrmRelationshipActivity["kind"], string> = {
  farmer_buyer_agreement: "Farmer–buyer agreement",
  buyer_order: "Buyer order",
  supplier_order: "Supplier order",
  buyback_application: "Buy-back application",
  buyback_agreement: "Buy-back agreement",
};

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function isDateInputValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getActivityDateRange(searchParams: SearchParams) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  const todayStart = new Date(`${today}T00:00:00+05:30`);
  const defaultFrom = new Date(todayStart.getTime() - 29 * MILLISECONDS_PER_DAY)
    .toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  const requestedFrom = str(searchParams, "activityFrom");
  const requestedTo = str(searchParams, "activityTo");
  let from = isDateInputValue(requestedFrom) && requestedFrom <= today ? requestedFrom : defaultFrom;
  let to = isDateInputValue(requestedTo) && requestedTo <= today ? requestedTo : today;

  if (from > to) [from, to] = [to, from];

  return {
    from,
    to,
    today,
    fromIso: new Date(`${from}T00:00:00+05:30`).toISOString(),
    toExclusiveIso: new Date(new Date(`${to}T00:00:00+05:30`).getTime() + MILLISECONDS_PER_DAY).toISOString(),
  };
}

function activityHref(activity: CrmRelationshipActivity) {
  const reference = encodeURIComponent(activity.reference);
  switch (activity.kind) {
    case "farmer_buyer_agreement":
      return `/agreements?q=${reference}`;
    case "buyer_order":
      return `/orders?q=${reference}`;
    case "supplier_order":
      return `/supplier-orders?q=${reference}`;
    case "buyback_application":
      return `/buybacks?tab=applications&q=${reference}`;
    case "buyback_agreement":
      return `/buybacks?tab=agreements&q=${reference}`;
  }
}

function ActivityParty({
  id,
  name,
  role,
}: {
  id: string | null;
  name: string | null;
  role: CrmRelationshipActivity["partyOneRole"];
}) {
  const label = name ?? role;
  return id ? (
    <Link href={`/users/${encodeURIComponent(id)}`} className="hover:underline">
      {label}
    </Link>
  ) : (
    label
  );
}

export default async function CrmPage(props: PageProps<"/crm">) {
  const searchParams = await props.searchParams;
  const registrationRange = oneOf(
    searchParams,
    "registrationRange",
    ["3m", "6m", "12m"] as const,
    "6m",
  );
  const activityDates = getActivityDateRange(searchParams);
  const crm = await getCrmOverview(registrationRange, {
    from: activityDates.fromIso,
    toExclusive: activityDates.toExclusiveIso,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM overview"
        description="Registered contacts and real activity across TraceRoot marketplace relationships."
        actions={
          <>
            <LinkButton href="/crm/leads" size="sm">
              Leads
            </LinkButton>
            <LinkButton href="/users" size="sm">
              Members
            </LinkButton>
            <LinkButton href="/agreements" size="sm">
              Agreements
            </LinkButton>
            <LinkButton href="/orders" size="sm">
              Buyer orders
            </LinkButton>
            <LinkButton href="/supplier-orders" size="sm">
              Supplier orders
            </LinkButton>
            <LinkButton href="/buybacks" size="sm">
              Buy-back projects
            </LinkButton>
            <LinkButton href="/verifications?status=pending" size="sm">
              Verifications
            </LinkButton>
            <LinkButton href="/reports" size="sm">
              Reports
            </LinkButton>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Registered contacts"
          value={formatNumber(crm.contacts.total)}
          hint={`${formatNumber(crm.contacts.farmers)} farmers · ${formatNumber(crm.contacts.buyers)} buyers · ${formatNumber(crm.contacts.suppliers)} suppliers`}
          href="/users"
          icon={<Users className="size-4" />}
        />
        <StatCard
          label="Open farmer–buyer agreements"
          value={formatNumber(crm.openAgreements)}
          hint="Pending, accepted, or delivered"
          href="/agreements"
          icon={<Handshake className="size-4" />}
        />
        <StatCard
          label="Agreements requested · 30 days"
          value={formatNumber(crm.agreementsLast30Days)}
          hint="Marketplace agreements created"
          href="/agreements"
          icon={<Handshake className="size-4" />}
        />
        <StatCard
          label="Buyer orders · 30 days"
          value={formatNumber(crm.ordersLast30Days)}
          hint="Marketplace orders created"
          href="/orders"
          icon={<ShoppingCart className="size-4" />}
        />
        <StatCard
          label="Supplier orders · 30 days"
          value={formatNumber(crm.supplierOrdersLast30Days)}
          hint="Farm input orders created"
          href="/supplier-orders"
          icon={<ShoppingCart className="size-4" />}
        />
      </div>

      <section aria-labelledby="admin-queues-heading" className="space-y-3">
        <h2 id="admin-queues-heading" className="text-sm font-semibold text-brand-800">
          Existing admin queues
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Pending supplier verifications"
            value={formatNumber(crm.queues.pendingSupplierVerifications)}
            href="/verifications?status=pending"
            icon={<BadgeCheck className="size-4" />}
            tone={crm.queues.pendingSupplierVerifications > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Pending QR approvals"
            value={formatNumber(crm.queues.pendingQrApprovals)}
            href="/qr-codes?status=pending"
            icon={<QrCode className="size-4" />}
            tone={crm.queues.pendingQrApprovals > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Buy-back cancellations"
            value={formatNumber(crm.queues.pendingBuybackCancellations)}
            href="/cancellations?tab=buyback&status=pending"
            tone={crm.queues.pendingBuybackCancellations > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Agreement cancellations"
            value={formatNumber(crm.queues.pendingAgreementCancellations)}
            href="/cancellations?tab=agreements&status=pending"
            tone={crm.queues.pendingAgreementCancellations > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Open disputes"
            value={formatNumber(crm.queues.openDisputes)}
            href="/disputes?status=active"
            icon={<Gavel className="size-4" />}
            tone={crm.queues.openDisputes > 0 ? "warn" : "good"}
          />
        </div>
      </section>

      <section aria-labelledby="buyback-activity-heading" className="space-y-3">
        <h2 id="buyback-activity-heading" className="text-sm font-semibold text-brand-800">
          Buy-back activity
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Active buy-back projects"
            value={formatNumber(crm.buybacks.activePrograms)}
            href="/buybacks?tab=programs&status=active"
          />
          <StatCard
            label="Pending farmer applications"
            value={formatNumber(crm.buybacks.pendingApplications)}
            hint="Awaiting review"
            href="/buybacks?tab=applications&status=pending"
            tone={crm.buybacks.pendingApplications > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Open buy-back agreements"
            value={formatNumber(crm.buybacks.openAgreements)}
            hint="Pending or active"
            href="/buybacks?tab=agreements"
          />
        </div>
      </section>

      <Card
        title="Member registrations"
        action={
          <form method="get" className="flex items-center gap-2">
            <label className="sr-only" htmlFor="registrationRange">
              Registration date range
            </label>
            <select
              id="registrationRange"
              name="registrationRange"
              defaultValue={registrationRange}
              className={`${buttonClass("secondary", "sm")} bg-white`}
            >
              {REGISTRATION_RANGES.map((range) => (
                <option key={range.value} value={range.value}>
                  {range.label}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonClass("primary", "sm")}>
              Apply
            </button>
          </form>
        }
      >
        <CRMMemberGrowthChart data={crm.memberGrowth} />
      </Card>

      <Card
        title="Relationship activity · last 6 months"
        action={
          <Link href="/reports" className="text-xs font-semibold text-brand-600 hover:underline">
            View reports
          </Link>
        }
      >
        <CRMRelationshipChart data={crm.monthlyActivity} />
      </Card>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-white p-4 shadow-sm">
        <input type="hidden" name="registrationRange" value={registrationRange} />
        <label className="grid gap-1 text-xs font-medium text-brand-800">
          Activity from
          <input
            type="date"
            name="activityFrom"
            defaultValue={activityDates.from}
            max={activityDates.today}
            className="input"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-brand-800">
          Activity to
          <input
            type="date"
            name="activityTo"
            defaultValue={activityDates.to}
            max={activityDates.today}
            className="input"
          />
        </label>
        <button type="submit" className={buttonClass("primary", "sm")}>
          Apply dates
        </button>
      </form>

      <Card
        title="Relationship activity"
        action={
          <Link href="/reports" className="text-xs font-semibold text-brand-600 hover:underline">
            View reports
          </Link>
        }
        padded={false}
      >
        {crm.relationshipActivity.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No relationship activity in this date range." />
          </div>
        ) : (
          <>
            <p className="px-5 pt-3 text-xs text-muted">
              Latest {crm.relationshipActivity.length} matching record{crm.relationshipActivity.length === 1 ? "" : "s"}{" "}
              created from {activityDates.from} to {activityDates.to}.
            </p>
            <ul className="divide-y divide-line">
              {crm.relationshipActivity.map((activity) => (
                <li
                  key={`${activity.kind}:${activity.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Link href={activityHref(activity)} className="font-semibold text-brand-700 hover:underline">
                      {activity.title}
                    </Link>
                    <p className="mt-0.5 break-all font-mono text-xs text-muted">
                      {ACTIVITY_KIND_LABELS[activity.kind]} · {activity.reference}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      <ActivityParty
                        id={activity.partyOneId}
                        name={activity.partyOneName}
                        role={activity.partyOneRole}
                      />
                      {" · "}
                      <ActivityParty
                        id={activity.partyTwoId}
                        name={activity.partyTwoName}
                        role={activity.partyTwoRole}
                      />
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    <StatusBadge status={activity.status} />
                    <time className="text-xs text-muted" dateTime={activity.created_at.toISOString()}>
                      {formatDateTime(activity.created_at)}
                    </time>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
