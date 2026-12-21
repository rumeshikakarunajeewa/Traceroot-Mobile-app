import type { Metadata } from "next";
import { LogOut, Power, PowerOff } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { DataTable } from "@/components/DataTable";
import { Badge, Card, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { listAdminAccounts, type AdminAccountRow } from "@/server/repos/admins";
import { formatDateTime, timeAgo } from "@/lib/format";
import { revokeAdminSessionsAction, setAdminActiveAction } from "./actions";
import { CreateAdminForm, ResetPasswordForm, RoleForm } from "./AdminForms";

export const metadata: Metadata = { title: "Admin accounts" };

export default async function AdminsPage() {
  const me = await requireAdmin("super_admin");
  const { accounts, actors } = await listAdminAccounts();

  return (
    <div>
      <PageHeader
        title="Admin accounts"
        description="People who can sign in to this console. Each account acts in the database through an admin profile, and every action is logged under the person's own name."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <DataTable<AdminAccountRow>
          rows={accounts}
          rowKey={(a) => a.id}
          empty="No admin accounts yet."
          columns={[
            {
              header: "Admin",
              cell: (a) => (
                <div>
                  <p className="font-semibold">
                    {a.full_name}
                    {a.id === me.id ? <span className="ml-1.5 text-xs font-normal text-muted">(you)</span> : null}
                  </p>
                  <p className="text-xs text-muted">{a.email}</p>
                  <p className="text-[11px] text-muted">Acts as {a.actor_email ?? a.actor_profile_id.slice(0, 8)}</p>
                </div>
              ),
            },
            {
              header: "Role",
              cell: (a) =>
                a.id === me.id ? <Badge tone="purple">Super admin</Badge> : <RoleForm adminId={a.id} role={a.role} />,
            },
            {
              header: "Status",
              cell: (a) => (
                <div className="flex flex-col items-start gap-1">
                  {a.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Disabled</Badge>}
                  {a.locked ? <Badge tone="red">Locked</Badge> : null}
                  {a.failed_logins > 0 ? <span className="text-[11px] text-amber-700">{a.failed_logins} failed sign-ins</span> : null}
                </div>
              ),
            },
            {
              header: "Last sign-in",
              cell: (a) =>
                a.last_login_at ? (
                  <span className="text-xs" title={formatDateTime(a.last_login_at)}>
                    {timeAgo(a.last_login_at)}
                    <span className="block text-muted">{a.active_sessions} active session(s)</span>
                  </span>
                ) : (
                  <span className="text-xs text-muted">Never</span>
                ),
            },
            {
              header: "Created",
              cell: (a) => (
                <span className="text-xs">
                  {formatDateTime(a.created_at)}
                  {a.created_by_name ? <span className="block text-muted">by {a.created_by_name}</span> : null}
                </span>
              ),
            },
            {
              header: "Actions",
              cell: (a) => (
                <div className="flex flex-col items-start gap-1.5">
                  <ResetPasswordForm adminId={a.id} />
                  {Number(a.active_sessions) > 0 || (a.locked) ? (
                    <ActionForm
                      action={revokeAdminSessionsAction}
                      fields={{ adminId: a.id }}
                      label={a.id === me.id ? "Sign out other sessions" : "Sign out & unlock"}
                      icon={<LogOut className="size-3.5" />}
                      confirm="Sign this account out of every other browser?"
                    />
                  ) : null}
                  {a.id !== me.id ? (
                    a.is_active ? (
                      <ActionForm
                        action={setAdminActiveAction}
                        fields={{ adminId: a.id, active: "false" }}
                        label="Disable"
                        variant="danger"
                        icon={<PowerOff className="size-3.5" />}
                        reason="Why disable this account? (kept in the audit log)"
                        reasonOptional
                      />
                    ) : (
                      <ActionForm
                        action={setAdminActiveAction}
                        fields={{ adminId: a.id, active: "true" }}
                        label="Enable"
                        icon={<Power className="size-3.5" />}
                        confirm="Allow this account to sign in again?"
                      />
                    )
                  ) : null}
                </div>
              ),
            },
          ]}
        />
        <Card title="New admin account">
          {actors.length === 0 ? (
            <p className="text-sm text-muted">
              No profile with role <code>admin</code> exists. Apply migration 040 or promote a profile first.
            </p>
          ) : (
            <CreateAdminForm actors={actors} defaultActor={me.actorProfileId} />
          )}
        </Card>
      </div>
    </div>
  );
}
