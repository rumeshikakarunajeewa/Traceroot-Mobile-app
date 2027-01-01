import type { Metadata } from "next";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Card, PageHeader, StatCard, buttonClass } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { DATASETS } from "@/server/export";
import { getReportSummary } from "@/server/repos/reports";
import { formatLKR, formatNumber } from "@/lib/format";
import { str } from "@/lib/params";

export const metadata: Metadata = { title: "Reports & exports" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
const midnight = (day: string) => new Date(`${day}T00:00:00+05:30`);

function isCalendarDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

const PRESETS = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 90 days", days: 90 },
  { label: "Last 12 months", days: 365 },
];

export default async function ReportsPage(props: PageProps<"/reports">) {
  await requireAdmin();
  const sp = await props.searchParams;
  const today = ymd(new Date());
  let from = str(sp, "from");
  let to = str(sp, "to");
  if (!isCalendarDay(to) || to > today) to = today;
  if (!isCalendarDay(from) || from > today) {
    from = ymd(new Date(midnight(to).getTime() - 29 * 86_400_000));
  }
  if (from > to) [from, to] = [to, from];

  const fromIso = midnight(from).toISOString();
  const toIso = new Date(midnight(to).getTime() + 86_400_000).toISOString();
  const s = await getReportSummary(fromIso, toIso, today);
  const members = Object.values(s.newMembers).reduce((a, b) => a + b, 0);
  const range = `from=${from}&to=${to}`;

  return (
    <div>
      <PageHeader title="Reports & exports" description="Platform activity for a date range (Sri Lanka time), with CSV and PDF downloads." />

      <Card className="mb-6">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label>
            <span className="label">From</span>
            <input type="date" name="from" defaultValue={from} max={today} className="input" />
          </label>
          <label>
            <span className="label">To</span>
            <input type="date" name="to" defaultValue={to} max={today} className="input" />
          </label>
          <button type="submit" className={buttonClass("primary")}>
            Update
          </button>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <a
                key={p.days}
                href={`/reports?from=${ymd(new Date(midnight(today).getTime() - (p.days - 1) * 86_400_000))}&to=${today}`}
                className={buttonClass("ghost", "sm")}
              >
                {p.label}
              </a>
            ))}
          </div>
        </form>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="New members"
          value={formatNumber(members)}
          hint={`${s.newMembers.farmer ?? 0} farmers · ${s.newMembers.buyer ?? 0} buyers · ${s.newMembers.supplier ?? 0} suppliers`}
        />
        <StatCard
          label="Buyer orders"
          value={formatNumber(s.orders.count)}
          hint={`${formatLKR(s.orders.value)} · ${s.orders.delivered} delivered · ${s.orders.cancelled} cancelled`}
        />
        <StatCard label="Supplier orders" value={formatNumber(s.supplierOrders.count)} hint={formatLKR(s.supplierOrders.value)} />
        <StatCard
          label="Cultivation records"
          value={formatNumber(s.records.count)}
          hint={`${s.records.farmers} farmers · ${s.records.corrections} corrections`}
        />
        <StatCard
          label="Agreements"
          value={formatNumber(s.agreements.requested)}
          hint={`${s.agreements.accepted} accepted or further`}
        />
        <StatCard
          label="Verifications"
          value={formatNumber(s.verifications.submitted)}
          hint={`${s.verifications.approved} approved · ${s.verifications.rejected} rejected`}
        />
        <StatCard
          label="Disputes"
          value={formatNumber(s.disputes.filed)}
          tone={s.disputes.filed > s.disputes.closed ? "warn" : "default"}
          hint={`${s.disputes.closed} closed`}
        />
        <Card title="Top crops by order value">
          {s.topCrops.length ? (
            <ol className="space-y-1 text-sm">
              {s.topCrops.map((c) => (
                <li key={c.crop} className="flex justify-between gap-2">
                  <span>{c.crop}</span>
                  <span className="text-muted">{formatLKR(c.value)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No orders in this range.</p>
          )}
        </Card>
      </div>

      <section aria-labelledby="lead-reports-heading" className="mt-8 space-y-3">
        <h2 id="lead-reports-heading" className="text-sm font-semibold text-brand-800">
          CRM lead reports
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Leads created · selected range"
            value={formatNumber(s.leads.created)}
            hint={`${formatNumber(s.leads.highPriority)} high priority`}
          />
          <StatCard
            label="Current stages · leads created in selected range"
            value={
              <span className="text-sm">
                {s.leads.new} new · {s.leads.contacted} contacted
              </span>
            }
            hint={`${s.leads.qualified} qualified · ${s.leads.converted} converted · ${s.leads.disqualified} disqualified`}
          />
          <StatCard
            label="Follow-ups due today"
            value={formatNumber(s.leads.dueToday)}
            hint="Across active leads"
            tone={s.leads.dueToday > 0 ? "warn" : "good"}
          />
          <StatCard
            label="Overdue follow-ups"
            value={formatNumber(s.leads.overdue)}
            hint="Across active leads"
            tone={s.leads.overdue > 0 ? "warn" : "good"}
          />
        </div>
      </section>

      <h2 className="mb-3 mt-8 flex items-center gap-2 text-sm font-semibold text-brand-800">
        <Download className="size-4" /> Download data ({from} to {to})
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Object.entries(DATASETS).map(([key, d]) => (
          <div key={key} className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 shadow-sm">
            <div>
              <p className="font-semibold">{d.title}</p>
              <p className="mt-0.5 text-xs text-muted">{d.description}</p>
            </div>
            <div className="mt-3 flex gap-2">
              <a href={`/api/export/${key}?format=csv&${range}`} className={buttonClass("secondary", "sm")} download>
                <FileSpreadsheet className="size-3.5" /> CSV
              </a>
              <a href={`/api/export/${key}?format=pdf&${range}`} className={buttonClass("secondary", "sm")} download>
                <FileText className="size-3.5" /> PDF
              </a>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        CSV exports are capped at 50,000 rows and PDF at 2,000. Every export is recorded in the audit log.
      </p>
    </div>
  );
}
