// Create or reset a web admin account. See README for usage.
import bcrypt from "bcryptjs";
import postgres from "postgres";

type Args = Record<string, string | boolean>;
type SqlClient = ReturnType<typeof postgres>;

type AdminRole = "super_admin" | "admin" | "viewer";

type AdminActor = {
  id: string;
  email: string;
};

type ExistingAdmin = {
  id: string;
};

const ALLOWED_ROLES: readonly AdminRole[] = [
  "super_admin",
  "admin",
  "viewer",
];

const ALLOWED_FLAGS = new Set([
  "email",
  "name",
  "role",
  "password",
  "actor-email",
  "reset",
]);

const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;
const BCRYPT_SALT_ROUNDS = 12;
const DEFAULT_ADMIN_EMAIL = "admin@traceroot.com";
const DEFAULT_ADMIN_NAME = "TraceRoot Admin";

// Parse and validate command-line flags against an explicit allowlist.
function parseArgs(argv: string[]): Args {
  const args: Args = {};

  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];

    if (!key.startsWith("--")) {
      throw new Error(
        `Unexpected argument "${key}". Use --flag value format (for example: --email user@example.com).`,
      );
    }

    const name = key.slice(2);

    if (!name) {
      throw new Error("Invalid argument: option name cannot be empty.");
    }

    if (!ALLOWED_FLAGS.has(name)) {
      throw new Error(
        `Unknown argument: --${name}. Allowed options: --email, --name, --role, --password, --actor-email, --reset.`,
      );
    }

    if (Object.prototype.hasOwnProperty.call(args, name)) {
      throw new Error(`Duplicate argument: --${name}`);
    }

    const next = argv[i + 1];

    if (next === undefined || next.startsWith("--")) {
      args[name] = true;
    } else {
      args[name] = next;
      i++;
    }
  }

  return args;
}

// Return a trimmed string argument or a fallback value.
function getStringArgument(
  args: Args,
  name: string,
  fallback: string,
): string {
  const value = args[name];

  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== "string") {
    throw new Error(`Argument --${name} requires a value.`);
  }

  return value.trim();
}

// Check whether an email has a basic valid format.
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Normalize an email consistently before database lookups.
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Check whether the requested role is supported.
function isValidRole(role: string): role is AdminRole {
  return ALLOWED_ROLES.includes(role as AdminRole);
}

// Validate the admin password before opening a database connection.
function validatePassword(
  password: string | undefined,
): asserts password is string {
  if (!password) {
    throw new Error(
      "Provide an admin password with --password or ADMIN_PASSWORD.",
    );
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    );
  }

  if (!/[A-Za-z]/.test(password)) {
    throw new Error("Password must contain at least one letter.");
  }

  if (!/[0-9]/.test(password)) {
    throw new Error("Password must contain at least one number.");
  }
}

// Validate DATABASE_URL and determine SSL settings safely from its hostname.
function getDatabaseConfig(): { url: string; ssl: false | "require" } {
  const url = process.env.DATABASE_URL?.trim();

  if (!url) {
    throw new Error("DATABASE_URL is not set (put it in .env.local).");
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

// Validate all account details before any database operation.
function validateAccountDetails(
  email: string,
  name: string,
  role: string,
  actorEmail: string,
): asserts role is AdminRole {
  if (!isValidEmail(email)) {
    throw new Error("Pass a valid --email.");
  }

  if (name.length < 2) {
    throw new Error('Pass --name "Full Name" (2+ characters).');
  }

  if (!isValidRole(role)) {
    throw new Error("--role must be super_admin, admin or viewer.");
  }

  if (!isValidEmail(actorEmail)) {
    throw new Error("Pass a valid --actor-email.");
  }
}

// Read and normalize the requested account details.
function getAccountDetails(args: Args) {
  const email = normalizeEmail(
    getStringArgument(
      args,
      "email",
      process.env.ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL,
    ),
  );

  const name = getStringArgument(args, "name", DEFAULT_ADMIN_NAME);
  const role = getStringArgument(args, "role", "super_admin");

  const passwordArg = args.password;

  if (passwordArg === true) {
    throw new Error("Argument --password requires a value.");
  }

  const password =
    typeof passwordArg === "string"
      ? passwordArg
      : process.env.ADMIN_PASSWORD;

  const actorEmailExplicit = args["actor-email"] !== undefined;
  const actorEmail = normalizeEmail(
    getStringArgument(args, "actor-email", DEFAULT_ADMIN_EMAIL),
  );

  const reset = args.reset === true;

  if (args.reset !== undefined && typeof args.reset !== "boolean") {
    throw new Error("--reset does not accept a value. Use --reset by itself.");
  }

  return {
    email,
    name,
    role,
    password,
    actorEmail,
    actorEmailExplicit,
    reset,
  };
}

// Check whether the database schema required by this script exists.
async function ensureAdminSchema(sql: SqlClient): Promise<void> {
  const [schema] = await sql`
    SELECT to_regclass('admin_web.admin_users') AS t
  `;

  if (!schema?.t) {
    throw new Error(
      "admin_web.admin_users does not exist. Apply supabase/migrations/055-059 first.",
    );
  }
}

// Find an existing public admin profile to associate with the web account.
async function findAdminActor(
  sql: SqlClient,
  actorEmail: string,
  actorEmailExplicit: boolean,
): Promise<AdminActor> {
  if (actorEmailExplicit) {
    const [actor] = await sql<AdminActor[]>`
      SELECT id, email
      FROM public.profiles
      WHERE role = 'admin'
        AND lower(email) = ${actorEmail}
      LIMIT 1
    `;

    if (!actor) {
      throw new Error(
        `No profile with role 'admin' and email ${actorEmail} exists.`,
      );
    }

    return actor;
  }

  const [actor] = await sql<AdminActor[]>`
    SELECT id, email
    FROM public.profiles
    WHERE role = 'admin'
    ORDER BY (lower(email) = ${actorEmail}) DESC, created_at ASC
    LIMIT 1
  `;

  if (!actor) {
    throw new Error(
      "No profile with role 'admin' exists. Create the admin@traceroot.com account and run migration 040 first.",
    );
  }

  return actor;
}

// Look up a web admin account by normalized email.
async function findExistingAdmin(
  sql: SqlClient,
  email: string,
): Promise<ExistingAdmin | undefined> {
  const [existing] = await sql<ExistingAdmin[]>`
    SELECT id
    FROM admin_web.admin_users
    WHERE lower(email) = ${email}
  `;

  return existing;
}

// Create a bcrypt password hash without storing the plain-text password.
async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

// Create a new web admin account.
async function createAdmin(
  sql: SqlClient,
  details: {
    email: string;
    name: string;
    role: AdminRole;
    passwordHash: string;
    actor: AdminActor;
  },
): Promise<void> {
  await sql`
    INSERT INTO admin_web.admin_users (
      email,
      full_name,
      password_hash,
      role,
      actor_profile_id
    )
    VALUES (
      ${details.email},
      ${details.name},
      ${details.passwordHash},
      ${details.role},
      ${details.actor.id}
    )
  `;

  console.log(`\n[OK] Created ${details.role} ${details.email}.`);
}

// Atomically reset an existing account and revoke all active sessions.
async function resetAdmin(
  sql: SqlClient,
  details: {
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    passwordHash: string;
    actor: AdminActor;
  },
): Promise<void> {
  await sql.begin(async (tx) => {
    const txSql = tx as unknown as SqlClient;

    await txSql`
      UPDATE admin_web.admin_users
      SET
        full_name = ${details.name},
        password_hash = ${details.passwordHash},
        role = ${details.role},
        actor_profile_id = ${details.actor.id},
        is_active = TRUE,
        failed_logins = 0,
        locked_until = NULL
      WHERE id = ${details.id}
    `;

    await txSql`
      UPDATE admin_web.admin_sessions
      SET revoked_at = NOW()
      WHERE admin_id = ${details.id}
        AND revoked_at IS NULL
    `;
  });

  console.log(
    `\n[OK] Updated ${details.email} (${details.role}). Existing sessions were signed out.`,
  );
}

// Display the actor profile associated with the web admin account.
function reportActor(actor: AdminActor): void {
  console.log(`  Database actor profile: ${actor.email} (${actor.id})\n`);
}

// Redact database URLs or password values before printing error messages.
function sanitizeErrorMessage(
  rawMessage: string,
  sensitiveValues: Array<string | undefined>,
): string {
  let sanitized = rawMessage.replace(
    /postgres(?:ql)?:\/\/[^\s'"]+/gi,
    "postgres://[REDACTED]",
  );

  for (const secret of sensitiveValues) {
    if (secret && secret.length > 0) {
      sanitized = sanitized.split(secret).join("[REDACTED]");
    }
  }

  return sanitized;
}

// Main account creation and reset workflow.
async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const account = getAccountDetails(args);

  validateAccountDetails(
    account.email,
    account.name,
    account.role,
    account.actorEmail,
  );

  validatePassword(account.password);

  const dbConfig = getDatabaseConfig();

  const sql = postgres(dbConfig.url, {
    prepare: false,
    max: 1,
    ssl: dbConfig.ssl,
  });

  try {
    await ensureAdminSchema(sql);

    const actor = await findAdminActor(
      sql,
      account.actorEmail,
      account.actorEmailExplicit,
    );

    const existing = await findExistingAdmin(sql, account.email);

    if (existing && !account.reset) {
      throw new Error(
        `An admin with ${account.email} already exists. Add --reset to update the password and role.`,
      );
    }

    const passwordHash = await hashPassword(account.password);

    if (existing) {
      await resetAdmin(sql, {
        id: existing.id,
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash,
        actor,
      });
    } else {
      await createAdmin(sql, {
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash,
        actor,
      });
    }

    reportActor(actor);
  } finally {
    // Close the database connection after success or failure.
    await sql.end({ timeout: 5 });
  }
}

// Report errors without exposing passwords or database connection strings.
main().catch((error: unknown) => {
  const rawMessage =
    error instanceof Error ? error.message : "An unexpected error occurred.";

  const safeMessage = sanitizeErrorMessage(rawMessage, [
    process.env.DATABASE_URL,
    process.env.ADMIN_PASSWORD,
  ]);

  console.error(`\n[ERROR] ${safeMessage}\n`);
  process.exitCode = 1;
});