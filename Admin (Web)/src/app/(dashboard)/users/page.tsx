import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, Filters, Pagination } from "@/components/DataTable";
import { Badge, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { listMembers, type Member } from "@/server/repos/users";
import { formatDate, timeAgo } from "@/lib/format";
import { PAGE_SIZE, oneOf, page as pageOf, str } from "@/lib/params";

export const metadata: Metadata = { title: "Members" };

export default async function UsersPage(props: PageProps<"/users">) {
  const sp = await props.searchParams;
  const role = oneOf(sp, "role", ["", "farmer", "buyer", "supplier"] as const, "");
  const verified = role === "farmer" || role === "buyer" ? "" : oneOf(sp, "verified", ["", "yes", "no", "pending"] as const, "");
  const q = str(sp, "q");
  const page = pageOf(sp);

  const { members, counts } = await listMembers({ role, search: q, verified });
  const rows = members.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      <PageHeader
        title="Members"
        description="Every farmer, buyer and supplier registered in the mobile app."
      />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total" value={counts.total} />
        <StatCard label="Farmers" value={counts.farmers} href="/users?role=farmer" />
        <StatCard label="Buyers" value={counts.buyers} href="/users?role=buyer" />
        <StatCard label="Suppliers" value={counts.suppliers} href="/users?role=supplier" />
        <StatCard label="Verified suppliers" value={counts.verified} href="/users?role=supplier&verified=yes" />
        <StatCard label="Joined · 7 days" value={counts.joined7d} />
      </div>
      <Filters
        sp={sp}
        searchPlaceholder="Search name, email, phone, district, business…"
        selects={[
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
          ...(role === "farmer" || role === "buyer" ? [] : [{
            name: "verified",
            label: "Supplier verification",
            options: [
              { value: "", label: "Any" },
              { value: "yes", label: "Verified" },
              { value: "no", label: "Not verified" },
              { value: "pending", label: "Pending request" },
            ],
          }]),
        ]}
      />
      <DataTable<Member>
        rows={rows}
        rowKey={(m) => m.id}
        empty="No members match these filters."
        columns={[
          {
            header: "Member",
            cell: (m) => (
              <div>
                <Link href={`/users/${m.id}`} className="font-semibold text-brand-700 hover:underline">
                  {m.full_name || "Unnamed"}
                </Link>
                <p className="text-xs text-muted">{m.business_name ?? m.farm_name ?? m.email ?? "—"}</p>
              </div>
            ),
          },
          { header: "Role", cell: (m) => <StatusBadge status={m.role} /> },
          {
            header: "Contact",
            cell: (m) => (
              <div className="text-xs">
                <p>{m.email ?? "—"}</p>
                <p className="text-muted">{m.phone ?? ""}</p>
              </div>
            ),
          },
          { header: "Location", cell: (m) => <span className="text-xs">{[m.district, m.province].filter(Boolean).join(", ") || "—"}</span> },
          {
            header: "Status",
            cell: (m) => (
              <div className="flex flex-col items-start gap-1">
                {m.role === "supplier" && (m.is_verified ? <Badge tone="green">Verified</Badge> : <Badge tone="gray">Unverified</Badge>)}
                {m.role === "supplier" && m.has_pending_verification ? <Badge tone="amber">Request pending</Badge> : null}
              </div>
            ),
          },
          { header: "Joined", cell: (m) => <span className="text-xs">{formatDate(m.created_at)}</span> },
          {
            header: "Last active",
            cell: (m) => <span className="text-xs">{timeAgo(m.last_activity_at ?? m.last_sign_in_at)}</span>,
          }]),
        ]}
      />
      <Pagination sp={sp} page={page} total={members.length} basePath="/users" />
    </div>
  );
}
