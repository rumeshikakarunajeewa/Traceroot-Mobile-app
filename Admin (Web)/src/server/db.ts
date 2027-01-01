import "server-only";
import postgres from "postgres";

type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const globalForDb = globalThis as unknown as { __tracerootSql?: Sql };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLACEHOLDER_DB_PATTERNS = [
  "your_db_password",
  "your_project_ref",
  "replace-with-",
];

function getDatabaseConfig(): { url: string; ssl: false | "require" } {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.",
    );
  }

  const lower = url.toLowerCase();
  if (PLACEHOLDER_DB_PATTERNS.some((pattern) => lower.includes(pattern))) {
    throw new Error("DATABASE_URL is still using placeholder values in .env.local.");
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      "DATABASE_URL is not a valid postgres:// or postgresql:// connection string.",
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      "DATABASE_URL must start with postgres:// or postgresql://.",
    );
  }

  if (!parsed.hostname) {
    throw new Error("DATABASE_URL is missing a database hostname.");
  }

  const isLocalHost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";

  return {
    url,
    ssl: isLocalHost ? false : "require",
  };
}

function poolMax(): number {
  const raw = process.env.DB_POOL_MAX?.trim();
  if (!raw) return 5;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : 5;
}

function createClient(): Sql {
  const config = getDatabaseConfig();
  return postgres(config.url, {
    // needed for the supabase pooler
    prepare: false,
    max: poolMax(),
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: config.ssl,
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
  if (!UUID_RE.test(actor.id) || !UUID_RE.test(actor.actorProfileId)) {
    throw new Error("Invalid admin actor context.");
  }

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

function sanitizeMessage(message: string): string {
  return message.replace(
    /postgres(?:ql)?:\/\/[^\s'"]+/gi,
    "postgres://[REDACTED]",
  );
}

export function dbErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: string; code?: string; name?: string };
    const code = e.code ? String(e.code) : "";

    if (code === "42501") {
      const cleaned = e.message?.replace(/^.*?: /, "").trim();
      return cleaned ? sanitizeMessage(cleaned) : "Permission denied.";
    }
    if (code === "P0001") {
      const cleaned = e.message?.replace(/^.*?: /, "").trim();
      return cleaned ? sanitizeMessage(cleaned) : "Action could not be completed.";
    }
    if (code === "23505") return "That record already exists.";
    if (code === "23503") return "This record is referenced by other data or no longer exists.";
    if (code === "23502") return "A required field is missing.";
    if (code === "23514") return "One or more values violate database rules.";
    if (code === "22P02") return "Invalid ID or input format.";
    if (
      code.startsWith("08") ||
      code === "ECONNREFUSED" ||
      code === "ETIMEDOUT" ||
      code === "ENOTFOUND"
    ) {
      return "Unable to reach the database. Try again shortly.";
    }

    // Do not leak raw Postgres SQL/schema errors for unhandled DB codes
    if (code || e.name === "PostgresError") {
      return "Database operation failed. Try again.";
    }

    if (e.message) {
      return sanitizeMessage(e.message);
    }
  }
  return "Something went wrong. Try again.";
}