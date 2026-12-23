import type { Metadata } from "next";
import Link from "next/link";
import { XCircle } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import {
  listApplications,
  listBuybackAgreements,
  listPrograms,
  type ApplicationRow,
  type BuybackAgreementRow,
  type ProgramRow,
} from "@/server/repos/agreements";
import { formatDate, formatLKR, formatNumber } from "@/lib/format";
import { oneOf, page as pageOf, str, type SearchParams } from "@/lib/params";
import { closeProgramAction } from "./actions";

export const metadata: Metadata = { title: "Buy-back projects" };

const TABS = ["programs", "applications", "agreements"] as const;
const STATUS_OPTIONS: Record<(typeof TABS)[number], string[]> = {
  programs: ["draft", "active", "closed"],
  applications: ["pending", "agreement_sent", "cancelled"],
  agreements: ["pending", "active", "fulfilled", "rejected", "cancelled"],
};

function Party({ id, name, fallback }: { id: string; name: string | null; fallback: string }) {
  return (
    <Link href={`/users/${id}`} className="hover:underline">
      {name ?? fallback}
    </Link>
  );
}

export default async function BuybacksPage(props: PageProps<"/buybacks">) {
  const sp = await props.searchParams;
  const tab = oneOf(sp, "tab", TABS, "programs");
  const status = oneOf(sp, "status", ["", ...STATUS_OPTIONS[tab]] as const, "");
  const opts = { q: str(sp, "q"), status, page: pageOf(sp) };
  const admin = await getCurrentAdmin();
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Buy-back projects"
        description="Supplier projects where farmers grow with supplied inputs and the supplier buys the crop back."
      />
      <Tabs
        active={tab}
        tabs={TABS.map((t) => ({ key: t, label: t[0].toUpperCase() + t.slice(1), href: `/buybacks?tab=${t}` }))}
      />
      <Filters
        sp={sp}
        searchPlaceholder="Search code, crop, farmer or supplier…"
        selects={[
          {
            name: "status",
            label: "Status",
            options: [{ value: "", label: "All" }, ...STATUS_OPTIONS[tab].map((s) => ({ value: s, label: s.replace("_", " ") }))],
          },
        ]}
        extra={<input type="hidden" name="tab" value={tab} />}
      />
      {tab === "programs" ? (
        <Programs sp={sp} opts={opts} canEdit={canEdit} />
      ) : tab === "applications" ? (
        <Applications sp={sp} opts={opts} />
      ) : (
        <Agreements sp={sp} opts={opts} />
      )}
    </div>
  );
}

type Opts = { q: string; status: string; page: number };

async function Programs({ sp, opts, canEdit }: { sp: SearchParams; opts: Opts; canEdit: boolean }) {
  const { rows, total } = await listPrograms(opts);
  return (
    <>
      <DataTable<ProgramRow>
        rows={rows}
        rowKey={(p) => p.id}
        empty="No buy-back projects match."
        columns={[
          {
            header: "Project",
            cell: (p) => (
              <div>
                <p className="font-semibold">{p.crop_name}</p>
                <p className="font-mono text-xs text-muted">{p.program_code}</p>
              </div>
            ),
          },
          { header: "Supplier", cell: (p) => <Party id={p.supplier_id} name={p.supplier_name} fallback="Supplier" /> },
          { header: "Buy-back price", cell: (p) => `${formatLKR(p.buyback_price)} / ${p.unit}` },
          { header: "Expected volume", cell: (p) => `${formatNumber(p.expected_volume_kg)} kg` },
          {
            header: "Farmers",
            cell: (p) => (
              <span>
                {p.enrolled_farmers}/{p.max_farmers}
                <span className="block text-xs text-muted">{p.applications} applications</span>
              </span>
            ),
          },
          {
            header: "Inputs",
            cell: (p) => <span className="text-xs">{(p.included_inputs ?? []).join(", ") || "—"}</span>,
          },
          { header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
          { header: "Created", cell: (p) => <span className="text-xs">{formatDate(p.created_at)}</span> },
          {
            header: "Actions",
            cell: (p) =>
              canEdit && p.status !== "closed" ? (
                <ActionForm
                  action={closeProgramAction}
                  fields={{ programId: p.id }}
                  label="Close"
                  variant="danger"
                  icon={<XCircle className="size-3.5" />}
                  reason={`Why close this project? ${p.open_agreements} open agreement(s) will be cancelled.`}
                />
              ) : null,
          },
        ]}
      />
      <Pagination sp={sp} page={opts.page} total={total} basePath="/buybacks" />
    </>
  );
}

async function Applications({ sp, opts }: { sp: SearchParams; opts: Opts }) {
  const { rows, total } = await listApplications(opts);
  return (
    <>
      <DataTable<ApplicationRow>
        rows={rows}
        rowKey={(a) => a.id}
        empty="No applications match."
        columns={[
          {
            header: "Project",
            cell: (a) => (
              <div>
                <p className="font-semibold">{a.crop_name ?? "—"}</p>
                <p className="font-mono text-xs text-muted">{a.program_code}</p>
              </div>
            ),
          },
          { header: "Farmer", cell: (a) => <Party id={a.farmer_id} name={a.farmer_name} fallback="Farmer" /> },
          { header: "Supplier", cell: (a) => <Party id={a.supplier_id} name={a.supplier_name} fallback="Supplier" /> },
          { header: "Requested", cell: (a) => `${formatNumber(a.requested_quantity)} ${a.unit ?? ""}` },
          {
            header: "Note",
            cell: (a) => <span className="line-clamp-2 max-w-xs text-xs text-muted">{a.notes ?? "—"}</span>,
          },
          { header: "Status", cell: (a) => <StatusBadge status={a.status} /> },
          { header: "Applied", cell: (a) => <span className="text-xs">{formatDate(a.created_at)}</span> },
        ]}
      />
      <Pagination sp={sp} page={opts.page} total={total} basePath="/buybacks" />
    </>
  );
}

async function Agreements({ sp, opts }: { sp: SearchParams; opts: Opts }) {
  const { rows, total } = await listBuybackAgreements(opts);
  return (
    <>
      <DataTable<BuybackAgreementRow>
        rows={rows}
        rowKey={(g) => g.id}
        empty="No buy-back agreements match."
        columns={[
          {
            header: "Agreement",
            cell: (g) => (
              <div>
                <p className="font-semibold">{g.crop_name}</p>
                <p className="font-mono text-xs text-muted">
                  {g.agreement_code}
                  {g.program_code ? ` · ${g.program_code}` : ""}
                </p>
              </div>
            ),
          },
          { header: "Farmer", cell: (g) => <Party id={g.farmer_id} name={g.farmer_name} fallback="Farmer" /> },
          { header: "Supplier", cell: (g) => <Party id={g.supplier_id} name={g.supplier_name} fallback="Supplier" /> },
          {
            header: "Terms",
            cell: (g) => (
              <span>
                {formatNumber(g.target_quantity)} {g.unit} × {formatLKR(g.agreed_price)}
                <span className="block text-xs text-muted">Total {formatLKR(g.total_commitment)}</span>
              </span>
            ),
          },
          {
            header: "Deadline",
            cell: (g) => (g.deadline ? <span className="text-xs">{formatDate(g.deadline)}</span> : <Badge>None</Badge>),
          },
          { header: "Status", cell: (g) => <StatusBadge status={g.status} /> },
          { header: "Created", cell: (g) => <span className="text-xs">{formatDate(g.created_at)}</span> },
        ]}
      />
      <Pagination sp={sp} page={opts.page} total={total} basePath="/buybacks" />
    </>
  );
}
