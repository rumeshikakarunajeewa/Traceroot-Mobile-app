import "server-only";
import postgres from "postgres";

/**
 * Direct PostgreSQL access to the TraceRoot Supabase database.
 *
 * The connection uses the database's own (privileged) role, so plain reads
 * are not limited by the mobile app's Row Level Security. Every page and
 * Server Action reaches this module only after `requireAdmin()` has checked
 * the web admin session.
 *
 * Calls that depend on `auth.uid()` / `public.is_admin()` (all admin RPCs and
 * the triggers they fire) must run inside `withAdmin()`, which makes the
 * transaction act as the web admin's actor profile.
 */

type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const globalForDb = globalThis as unknown as { __tracerootSql?: Sql };

function createClient(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  return postgres(url, {
    // Supabase's transaction pooler does not support named prepared statements.
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : "require",
    transform: { undefined: null },
    connection: { application_name: "traceroot-admin-web" },
  });
}

export function db(): Sql {
  if (!globalForDb.__tracerootSql) {
    globalForDb.__tracerootSql = createClient();
  }
  return globalForDb.__tracerootSql;
}

export interface ActorContext {
  /** admin_web.admin_users.id */
  id: string;
  /** public.profiles.id with role 'admin' that the database sees as auth.uid() */
  actorProfileId: string;
}

/**
 * Run `fn` in one transaction that the database treats as the admin's actor
 * profile: `auth.uid()` returns `actorProfileId`, `public.is_admin()` is true,
 * and audit rows are stamped with the web admin id (migration 056).
 */
export async function withAdmin<T>(actor: ActorContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const claims = JSON.stringify({ sub: actor.actorProfileId, role: "authenticated" });
  const result = await db().begin(async (tx) => {
    await tx`
      SELECT
        set_config('request.jwt.claims', ${claims}, true),
        set_config('request.jwt.claim.sub', ${actor.actorProfileId}, true),
        set_config('request.jwt.claim.role', 'authenticated', true),
        set_config('app.web_admin_id', ${actor.id}, true)
    `;
    return fn(tx);
  });
  return result as T;
}

/** postgres.js returns numeric/bigint as strings; turn them into numbers. */
export function num(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** ISO string for a Date | string | null coming from Postgres. */
export function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** User-facing message from a Postgres / driver error. */
export function dbErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: string; code?: string };
    if (e.code === "42501") return e.message?.replace(/^.*?: /, "") || "Permission denied.";
    if (e.code === "23505") return "That record already exists.";
    if (e.message) return e.message;
  }
  return "Something went wrong. Try again.";
}
