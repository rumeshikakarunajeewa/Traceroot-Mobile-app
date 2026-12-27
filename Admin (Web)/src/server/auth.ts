import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db, type ActorContext } from "./db";
import {
  SESSION_COOKIE,
  sessionHours,
  signSessionToken,
  verifySessionToken,
} from "./session-token";

export type AdminRole = "super_admin" | "admin" | "viewer";

export interface AdminUser extends ActorContext {
  email: string;
  fullName: string;
  role: AdminRole;
  sessionId: string;
}

const ROLE_RANK: Record<AdminRole, number> = { viewer: 0, admin: 1, super_admin: 2 };

export function hasRole(admin: Pick<AdminUser, "role">, min: AdminRole): boolean {
  return ROLE_RANK[admin.role] >= ROLE_RANK[min];
}

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 128;
// used when the email doesn't exist so the timing is the same
const DUMMY_HASH = "$2b$12$sQ0Bxeh7O7ygQujikxp.E.sHrJbb8UxduIQ.qBO7djo3lCnhdr88C";

export const BCRYPT_ROUNDS = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) return "Password must be at least 10 characters.";
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must contain letters and numbers.";
  }
  return null;
}

function isValidEmailInput(email: string): boolean {
  return (
    email.length > 0 &&
    email.length <= MAX_EMAIL_LENGTH &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function extractClientIp(requestHeaders: Headers): string | null {
  const forwarded = (requestHeaders.get("x-forwarded-for") ?? "")
    .split(",")[0]
    .trim();
  const realIp = (requestHeaders.get("x-real-ip") ?? "").trim();
  const candidate = forwarded || realIp;

  if (!candidate || candidate.length > 45) {
    return null;
  }

  return /^[0-9a-fA-F:.]+$/.test(candidate) ? candidate : null;
}

type LoginResult = { ok: true } | { ok: false; error: string };

export async function login(emailInput: string, password: string): Promise<LoginResult> {
  const email = emailInput.trim().toLowerCase();
  const generic = "Email or password is incorrect.";

  if (
    !isValidEmailInput(email) ||
    !password ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    await bcrypt.compare("invalid-password", DUMMY_HASH);
    return { ok: false, error: generic };
  }

  const sql = db();
  const [admin] = await sql<{
    id: string;
    password_hash: string;
    role: AdminRole;
    is_active: boolean;
    failed_logins: number;
    locked_until: Date | null;
  }[]>`
    SELECT id, password_hash, role, is_active, failed_logins, locked_until
    FROM admin_web.admin_users
    WHERE lower(email) = ${email}
  `;

  const matches = await bcrypt.compare(password, admin?.password_hash ?? DUMMY_HASH);

  if (!admin) return { ok: false, error: generic };

  if (admin.locked_until && admin.locked_until.getTime() > Date.now()) {
    return { ok: false, error: "Too many failed attempts. Try again in a few minutes." };
  }

  if (!matches) {
    const lockUntil = new Date(Date.now() + LOCK_MINUTES * 60_000);
    await sql`
      UPDATE admin_web.admin_users
      SET
        failed_logins = CASE
          WHEN failed_logins + 1 >= ${MAX_FAILED_LOGINS} THEN 0
          ELSE failed_logins + 1
        END,
        locked_until = CASE
          WHEN failed_logins + 1 >= ${MAX_FAILED_LOGINS} THEN ${lockUntil}
          ELSE null
        END
      WHERE id = ${admin.id}
    `;
    return { ok: false, error: generic };
  }

  if (!admin.is_active) {
    return { ok: false, error: "This admin account is disabled." };
  }

  const h = await headers();
  const ip = extractClientIp(h);
  const userAgent = h.get("user-agent")?.slice(0, 300) ?? null;
  const expiresAt = new Date(Date.now() + sessionHours() * 3_600_000);

  const [session] = await sql.begin(async (tx) => {
    const txSql = tx as unknown as typeof sql;
    const rows = await txSql<{ id: string }[]>`
      INSERT INTO admin_web.admin_sessions (admin_id, expires_at, ip_address, user_agent)
      VALUES (${admin.id}, ${expiresAt}, ${ip}, ${userAgent})
      RETURNING id
    `;
    await txSql`
      UPDATE admin_web.admin_users
      SET failed_logins = 0, locked_until = NULL, last_login_at = NOW()
      WHERE id = ${admin.id}
    `;
    return rows;
  });

  const token = await signSessionToken(
    { sid: session.id, sub: admin.id, role: admin.role },
    expiresAt,
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return { ok: true };
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  const claims = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (claims) {
    await db()`UPDATE admin_web.admin_sessions SET revoked_at = NOW() WHERE id = ${claims.sid} AND revoked_at IS NULL`;
  }
  jar.delete({ name: SESSION_COOKIE, path: "/" });
}

export const getCurrentAdmin = cache(async (): Promise<AdminUser | null> => {
  const jar = await cookies();
  const claims = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!claims) return null;

  const [row] = await db()<{
    id: string;
    email: string;
    full_name: string;
    role: AdminRole;
    actor_profile_id: string;
  }[]>`
    SELECT u.id, u.email, u.full_name, u.role, u.actor_profile_id
    FROM admin_web.admin_sessions s
    JOIN admin_web.admin_users u ON u.id = s.admin_id
    WHERE s.id = ${claims.sid}
      AND s.admin_id = ${claims.sub}
      AND s.revoked_at IS NULL
      AND s.expires_at > NOW()
      AND u.is_active
  `;
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    actorProfileId: row.actor_profile_id,
    sessionId: claims.sid,
  };
});

// pages: redirect to login
export async function requireAdmin(min: AdminRole = "viewer"): Promise<AdminUser> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (!hasRole(admin, min)) redirect("/overview?denied=1");
  return admin;
}

export class PermissionError extends Error {}

// actions / api routes: throw instead
export async function requireAdminAction(min: AdminRole = "admin"): Promise<AdminUser> {
  const admin = await getCurrentAdmin();
  if (!admin) throw new PermissionError("Your session has ended. Sign in again.");
  if (!hasRole(admin, min)) {
    throw new PermissionError(
      min === "super_admin"
        ? "Only a super admin can do this."
        : "Your role is read-only. Ask a super admin for edit access.",
    );
  }
  return admin;
}