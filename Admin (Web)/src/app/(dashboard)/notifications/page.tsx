import type { Metadata } from "next";
import { DataTable, Pagination } from "@/components/DataTable";
import { Badge, Card, PageHeader } from "@/components/ui";
import { getCurrentAdmin } from "@/server/auth";
import { audienceSizes, listBroadcasts, type BroadcastRow } from "@/server/repos/governance";
import { formatDateTime, humanize } from "@/lib/format";
import { page as pageOf } from "@/lib/params";
import { BroadcastForm } from "./BroadcastForm";

export const metadata: Metadata = { title: "Broadcasts" };

export default async function NotificationsPage(props: PageProps<"/notifications">) {
  const sp = await props.searchParams;
  const page = pageOf(sp);
  const [{ rows, total }, sizes, admin] = await Promise.all([listBroadcasts(page), audienceSizes(), getCurrentAdmin()]);
  const canEdit = admin?.role !== "viewer";

  return (
    <div>
      <PageHeader
        title="Broadcast notifications"
        description="Send an in-app notification to every farmer, buyer or supplier. It appears in their notifications inbox in the mobile app."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Card title="Compose">
          {canEdit ? (
            <BroadcastForm sizes={sizes} />
          ) : (
            <p className="text-sm text-muted">Viewer accounts cannot send broadcasts.</p>
          )}
        </Card>
        <div>
          <h2 className="mb-3 text-sm font-semibold text-brand-800">Sent</h2>
          <DataTable<BroadcastRow>
            rows={rows}
            rowKey={(b) => b.id}
            empty="No broadcasts sent yet."
            columns={[
              {
                header: "Message",
                cell: (b) => (
                  <div className="max-w-md">
                    <p className="font-semibold">{b.title}</p>
                    <p className="line-clamp-2 text-xs text-muted">{b.body}</p>
                  </div>
                ),
              },
              {
                header: "Audience",
                cell: (b) => (
                  <div className="flex flex-col items-start gap-1">
                    <Badge tone="blue">{b.target_role ? humanize(b.target_role) + "s" : "Everyone"}</Badge>
                    {b.verified_only ? <Badge tone="green">Verified only</Badge> : null}
                  </div>
                ),
              },
              {
                header: "Read",
                cell: (b) => (
                  <span className="text-sm">
                    {Number(b.read_count).toLocaleString()} / {b.recipients.toLocaleString()}
                  </span>
                ),
              },
              {
                header: "Sent",
                cell: (b) => (
                  <span className="text-xs">
                    {formatDateTime(b.created_at)}
                    <span className="block text-muted">{b.sender ?? "Admin"}</span>
                  </span>
                ),
              },
            ]}
          />
          <Pagination sp={sp} page={page} total={total} basePath="/notifications" />
        </div>
      </div>
    </div>
  );
}
