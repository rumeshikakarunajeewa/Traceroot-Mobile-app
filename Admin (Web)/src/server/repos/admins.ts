import "server-only";
import { db } from "../db";

/* Web admin accounts (admin_web schema). Super admins only. */

export interface AdminAccountRow {
  id: string;
  email: string;
  full_name: string;
  role: "super_admin" | "admin" | "viewer";
  is_active: boolean;
  failed_logins: number;
  locked_until: Date | null;
  locked: boolean;
  last_login_at: Date | null;
  created_at: Date;
  created_by_name: string | null;
  actor_profile_id: string;
  actor_name: string | null;
  actor_email: string | null;
  active_sessions: string;
}

export async function listAdminAccounts() {
  const sql = db();
  const [accounts, actors] = await Promise.all([
    sql<AdminAccountRow[]>`
      SELECT a.id, a.email, a.full_name, a.role, a.is_active, a.failed_logins, a.locked_until,
             COALESCE(a.locked_until > NOW(), FALSE) AS locked, a.last_login_at,
             a.created_at, c.full_name AS created_by_name, a.actor_profile_id,
             p.full_name AS actor_name, p.email AS actor_email,
             (SELECT COUNT(*) FROM admin_web.admin_sessions s
               WHERE s.admin_id = a.id AND s.revoked_at IS NULL AND s.expires_at > NOW()) AS active_sessions
      FROM admin_web.admin_users a
      LEFT JOIN admin_web.admin_users c ON c.id = a.created_by
      LEFT JOIN public.profiles p ON p.id = a.actor_profile_id
      ORDER BY a.is_active DESC, a.role = 'super_admin' DESC, a.created_at ASC
    `,
    sql<{ id: string; full_name: string; email: string }[]>`
      SELECT id, full_name, email FROM public.profiles WHERE role = 'admin' ORDER BY created_at ASC
    `,
  ]);
  return { accounts, actors };
}
