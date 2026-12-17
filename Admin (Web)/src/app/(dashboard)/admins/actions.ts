"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";
import { hashPassword, validatePasswordStrength } from "@/server/auth";
import type { Tx } from "@/server/db";

/* Super-admin-only management of web admin accounts. Every change is audit-logged. */

const Role = z.enum(["super_admin", "admin", "viewer"]);
const Id = z.string().uuid();

async function audit(tx: Tx, actorProfileId: string, action: string, targetId: string, details: Record<string, unknown>) {
  await tx`
    INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
    VALUES (${actorProfileId}, ${action}, 'admin_web.admin_users', ${targetId}, ${tx.json(details as never)})
  `;
}

/** Refuse a change that would leave no active super admin. */
async function assertAnotherSuperAdmin(tx: Tx, excludingId: string) {
  const [row] = await tx<{ n: string }[]>`
    SELECT COUNT(*) AS n FROM admin_web.admin_users
    WHERE role = 'super_admin' AND is_active AND id <> ${excludingId}
  `;
  if (Number(row.n) === 0) throw new Error("At least one active super admin must remain.");
}

async function loadTarget(tx: Tx, id: string) {
  const [row] = await tx<{ id: string; email: string; role: string; is_active: boolean }[]>`
    SELECT id, email, role, is_active FROM admin_web.admin_users WHERE id = ${id} FOR UPDATE
  `;
  if (!row) throw new Error("Admin account not found.");
  return row;
}

const CreateInput = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(254),
  fullName: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  role: Role,
  actorProfileId: Id,
  password: z.string(),
});

export async function createAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = CreateInput.safeParse({
    email: formText(formData, "email"),
    fullName: formText(formData, "fullName"),
    role: formText(formData, "role"),
    actorProfileId: formText(formData, "actorProfileId"),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const weak = validatePasswordStrength(parsed.data.password);
  if (weak) return { ok: false, error: weak };
  const hash = await hashPassword(parsed.data.password);
  const { email, fullName, role, actorProfileId } = parsed.data;

  return runAdminAction(async (tx, me) => {
    const [exists] = await tx`SELECT 1 FROM admin_web.admin_users WHERE lower(email) = ${email}`;
    if (exists) throw new Error("An admin account with that email already exists.");
    const [row] = await tx<{ id: string }[]>`
      INSERT INTO admin_web.admin_users (email, full_name, password_hash, role, actor_profile_id, created_by)
      VALUES (${email}, ${fullName}, ${hash}, ${role}, ${actorProfileId}, ${me.id})
      RETURNING id
    `;
    await audit(tx, me.actorProfileId, "WEB_ADMIN_CREATED", row.id, { email, role });
    return `Account created for ${email}. Share the password with them securely; they should change it on first use.`;
  }, "super_admin");
}

export async function setAdminActiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = Id.safeParse(formText(formData, "adminId"));
  if (!id.success) return { ok: false, error: "Invalid account." };
  const active = formText(formData, "active") === "true";
  const reason = formText(formData, "reason");
  return runAdminAction(async (tx, me) => {
    if (id.data === me.id) throw new Error("You cannot disable your own account.");
    const target = await loadTarget(tx, id.data);
    if (!active && target.role === "super_admin") await assertAnotherSuperAdmin(tx, target.id);
    await tx`
      UPDATE admin_web.admin_users
      SET is_active = ${active}, failed_logins = 0, locked_until = NULL, updated_at = NOW()
      WHERE id = ${target.id}
    `;
    if (!active) {
      await tx`UPDATE admin_web.admin_sessions SET revoked_at = NOW() WHERE admin_id = ${target.id} AND revoked_at IS NULL`;
    }
    await audit(tx, me.actorProfileId, active ? "WEB_ADMIN_ENABLED" : "WEB_ADMIN_DISABLED", target.id, {
      email: target.email,
      reason: reason || null,
    });
    return active ? `${target.email} can sign in again.` : `${target.email} was disabled and signed out everywhere.`;
  }, "super_admin");
}

export async function changeAdminRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = Id.safeParse(formText(formData, "adminId"));
  const role = Role.safeParse(formText(formData, "role"));
  if (!id.success || !role.success) return { ok: false, error: "Invalid request." };
  return runAdminAction(async (tx, me) => {
    if (id.data === me.id) throw new Error("You cannot change your own role.");
    const target = await loadTarget(tx, id.data);
    if (target.role === role.data) return "Role unchanged.";
    if (target.role === "super_admin") await assertAnotherSuperAdmin(tx, target.id);
    await tx`UPDATE admin_web.admin_users SET role = ${role.data}, updated_at = NOW() WHERE id = ${target.id}`;
    await audit(tx, me.actorProfileId, "WEB_ADMIN_ROLE_CHANGED", target.id, {
      email: target.email,
      from: target.role,
      to: role.data,
    });
    return `${target.email} is now ${role.data.replace("_", " ")}.`;
  }, "super_admin");
}

export async function resetAdminPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = Id.safeParse(formText(formData, "adminId"));
  if (!id.success) return { ok: false, error: "Invalid account." };
  const password = String(formData.get("password") ?? "");
  const weak = validatePasswordStrength(password);
  if (weak) return { ok: false, error: weak };
  const hash = await hashPassword(password);
  return runAdminAction(async (tx, me) => {
    const target = await loadTarget(tx, id.data);
    await tx`
      UPDATE admin_web.admin_users
      SET password_hash = ${hash}, failed_logins = 0, locked_until = NULL, updated_at = NOW()
      WHERE id = ${target.id}
    `;
    // Sign the account out everywhere, except the session making this change.
    await tx`
      UPDATE admin_web.admin_sessions SET revoked_at = NOW()
      WHERE admin_id = ${target.id} AND revoked_at IS NULL AND id <> ${me.sessionId}
    `;
    await audit(tx, me.actorProfileId, "WEB_ADMIN_PASSWORD_RESET", target.id, { email: target.email });
    return `Password reset for ${target.email}. Their other sessions were signed out.`;
  }, "super_admin");
}

export async function revokeAdminSessionsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = Id.safeParse(formText(formData, "adminId"));
  if (!id.success) return { ok: false, error: "Invalid account." };
  return runAdminAction(async (tx, me) => {
    const target = await loadTarget(tx, id.data);
    const revoked = await tx`
      UPDATE admin_web.admin_sessions SET revoked_at = NOW()
      WHERE admin_id = ${target.id} AND revoked_at IS NULL AND id <> ${me.sessionId}
    `;
    await tx`UPDATE admin_web.admin_users SET failed_logins = 0, locked_until = NULL WHERE id = ${target.id}`;
    await audit(tx, me.actorProfileId, "WEB_ADMIN_SESSIONS_REVOKED", target.id, { email: target.email, sessions: revoked.count });
    return `Signed out ${revoked.count} session(s) and cleared any lockout.`;
  }, "super_admin");
}
