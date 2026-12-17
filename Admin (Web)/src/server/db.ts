import "server-only";
import postgres from "postgres";

type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const globalForDb = globalThis as unknown as { __tracerootSql?: Sql };

function createClient(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  return postgres(url, {
    // needed for the supabase pooler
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
  id: string;
  // profile id used as auth.uid() in the db
  actorProfileId: string;
}

// Runs fn in a transaction where auth.uid() is the admin's profile, so the existing RPCs work.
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

export function num(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function dbErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: string; code?: string };
    if (e.code === "42501") return e.message?.replace(/^.*?: /, "") || "Permission denied.";
    if (e.code === "23505") return "That record already exists.";
    if (e.message) return e.message;
  }
  return "Something went wrong. Try again.";
}
