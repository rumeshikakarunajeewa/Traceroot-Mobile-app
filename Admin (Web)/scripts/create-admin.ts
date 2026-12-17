/**
 * Create (or reset) a TraceRoot web admin account.
 *
 *   npm run create-admin -- --email you@example.com --name "Your Name" [--role super_admin]
 *                           [--password "..."] [--actor-email admin@traceroot.com] [--reset]
 *
 * The password may also come from the ADMIN_PASSWORD environment variable
 * (preferred, so it does not end up in shell history).
 *
 * The account acts in the database through an "actor" profile: a
 * public.profiles row with role 'admin'. By default this is the
 * admin@traceroot.com account promoted by supabase/migrations/040.
 * Run migrations 055-059 before using this script.
 */
import postgres from "postgres";
import bcrypt from "bcryptjs";

type Args = Record<string, string | boolean>;

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    const name = key.slice(2);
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

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = String(args.email ?? "").trim().toLowerCase();
  const name = String(args.name ?? "").trim();
  const role = String(args.role ?? "super_admin");
  const password = String(args.password ?? process.env.ADMIN_PASSWORD ?? "");
  const actorEmail = String(args["actor-email"] ?? "admin@traceroot.com").trim().toLowerCase();
  const reset = Boolean(args.reset);

  if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set (put it in .env.local).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Pass a valid --email.");
  if (name.length < 2) fail('Pass --name "Full Name" (2+ characters).');
  if (!["super_admin", "admin", "viewer"].includes(role)) fail("--role must be super_admin, admin or viewer.");
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    fail("Password must be at least 10 characters with letters and numbers (use --password or ADMIN_PASSWORD).");
  }

  const url = process.env.DATABASE_URL!;
  const sql = postgres(url, {
    prepare: false,
    max: 1,
    ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : "require",
  });

  try {
    const [schema] = await sql`SELECT to_regclass('admin_web.admin_users') AS t`;
    if (!schema?.t) fail("admin_web.admin_users does not exist. Apply supabase/migrations/055-059 first.");

    const [actor] = await sql<{ id: string; email: string }[]>`
      SELECT id, email FROM public.profiles
      WHERE role = 'admin'
      ORDER BY (lower(email) = ${actorEmail}) DESC, created_at ASC
      LIMIT 1
    `;
    if (!actor) {
      fail(
        "No profile with role 'admin' exists. Create the admin@traceroot.com account and run migration 040 first.",
      );
    }

    const hash = await bcrypt.hash(password, 12);
    const [existing] = await sql<{ id: string }[]>`
      SELECT id FROM admin_web.admin_users WHERE lower(email) = ${email}
    `;

    if (existing && !reset) {
      fail(`An admin with ${email} already exists. Add --reset to update the password and role.`);
    }

    if (existing) {
      await sql`
        UPDATE admin_web.admin_users
        SET full_name = ${name}, password_hash = ${hash}, role = ${role},
            actor_profile_id = ${actor.id}, is_active = TRUE, failed_logins = 0, locked_until = NULL
        WHERE id = ${existing.id}
      `;
      await sql`UPDATE admin_web.admin_sessions SET revoked_at = NOW() WHERE admin_id = ${existing.id} AND revoked_at IS NULL`;
      console.log(`\n✔ Updated ${email} (${role}). Existing sessions were signed out.`);
    } else {
      await sql`
        INSERT INTO admin_web.admin_users (email, full_name, password_hash, role, actor_profile_id)
        VALUES (${email}, ${name}, ${hash}, ${role}, ${actor.id})
      `;
      console.log(`\n✔ Created ${role} ${email}.`);
    }
    console.log(`  Database actor profile: ${actor.email} (${actor.id})\n`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
