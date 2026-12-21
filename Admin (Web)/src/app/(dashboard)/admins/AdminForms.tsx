"use client";

import { useActionState, useState } from "react";
import { KeyRound, Loader2, UserPlus } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { changeAdminRoleAction, createAdminAction, resetAdminPasswordAction } from "./actions";

type State = { ok?: boolean; error?: string; message?: string };

function Feedback({ state }: { state: State }) {
  if (state.error) return <p className="text-xs text-red-700">{state.error}</p>;
  if (state.ok) return <p className="text-xs text-brand-700">{state.message}</p>;
  return null;
}

const ROLE_HELP = {
  super_admin: "Everything, including managing admin accounts",
  admin: "Review, moderate and broadcast",
  viewer: "Read-only access and exports",
};

export function CreateAdminForm({ actors, defaultActor }: { actors: { id: string; full_name: string; email: string }[]; defaultActor: string }) {
  const [formKey, setFormKey] = useState(0);
  const [state, action, pending] = useActionState(async (prev: State, fd: FormData) => {
    const result = await createAdminAction(prev, fd);
    if (result.ok) setFormKey((k) => k + 1);
    return result;
  }, {});
  return (
    <form key={formKey} action={action} className="space-y-3">
      <label className="block">
        <span className="label">Full name</span>
        <input name="fullName" required minLength={2} maxLength={80} className="input" autoComplete="off" />
      </label>
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" required className="input" autoComplete="off" />
      </label>
      <label className="block">
        <span className="label">Role</span>
        <select name="role" defaultValue="admin" className="input">
          {Object.entries(ROLE_HELP).map(([value, help]) => (
            <option key={value} value={value}>
              {value.replace("_", " ")}: {help}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Temporary password</span>
        <input
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={128}
          className="input"
          autoComplete="new-password"
        />
        <span className="mt-1 block text-xs text-muted">10+ characters with letters and numbers.</span>
      </label>
      {actors.length > 1 ? (
        <label className="block">
          <span className="label">Acts in the database as</span>
          <select name="actorProfileId" defaultValue={defaultActor} className="input">
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name} ({a.email})
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="actorProfileId" value={defaultActor} />
      )}
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Create account
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function RoleForm({ adminId, role }: { adminId: string; role: string }) {
  const [state, action, pending] = useActionState(changeAdminRoleAction, {});
  return (
    <form action={action} className="flex items-center gap-1.5">
      <input type="hidden" name="adminId" value={adminId} />
      <select
        name="role"
        defaultValue={role}
        aria-label="Role"
        className="rounded-md border border-line bg-white px-2 py-1 text-xs"
        onChange={(e) => {
          if (window.confirm(`Change role to ${e.target.value.replace("_", " ")}?`)) e.currentTarget.form?.requestSubmit();
          else e.target.value = role;
        }}
        disabled={pending}
      >
        <option value="super_admin">Super admin</option>
        <option value="admin">Admin</option>
        <option value="viewer">Viewer</option>
      </select>
      {pending ? <Loader2 className="size-3.5 animate-spin text-muted" /> : null}
      <Feedback state={state} />
    </form>
  );
}

export function ResetPasswordForm({ adminId }: { adminId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: State, fd: FormData) => {
    const result = await resetAdminPasswordAction(prev, fd);
    if (result.ok) setOpen(false);
    return result;
  }, {});
  if (!open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
          <KeyRound className="size-3.5" /> Reset password
        </button>
        <Feedback state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="adminId" value={adminId} />
      <input
        name="password"
        type="password"
        required
        minLength={10}
        maxLength={128}
        placeholder="New password"
        autoComplete="new-password"
        className="w-40 rounded-md border border-line px-2 py-1 text-xs"
      />
      <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : null} Save
      </button>
      <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "sm")}>
        Cancel
      </button>
      <Feedback state={state} />
    </form>
  );
}
