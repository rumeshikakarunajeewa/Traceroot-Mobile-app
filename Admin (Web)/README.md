# TraceRoot Admin (Web)

The web console TraceRoot admins use to oversee the platform: member verification, the traceability ledger, farmer QR code approval, marketplace and order moderation, buy-back projects, agreements, cancellations, disputes, broadcasts, reports and the audit log.

It is a Next.js 16 app (App Router) that serves both the UI and the backend (Server Actions and Route Handlers). It connects directly to the **same Supabase Postgres database** as the mobile app, so admins act on live data.

## How it works

- **Separate admin accounts.** Web admins sign in with an email and password stored in `admin_web.admin_users` (bcrypt, 12 rounds), not with Supabase Auth.
  - Sessions are a signed JWT in an httpOnly cookie (`tr_admin_session`) backed by `admin_web.admin_sessions`, so they can be revoked.
  - After 5 failed sign-ins an account is locked for 15 minutes.
- **Roles.**
  - `super_admin`: everything, including managing admin accounts.
  - `admin`: review, moderate and broadcast.
  - `viewer`: read-only, plus exports. Every Server Action checks the role on the server.
- **Acting in the database.** Each web admin is linked to an *actor* profile, a `profiles` row with role `admin` (by default `admin@traceroot.com` from migration 040). Writes run in a transaction that sets `request.jwt.claims` to that profile, so the existing `auth.uid()` / `is_admin()` RPCs and triggers work unchanged.
- **Audit attribution.** The transaction also sets `app.web_admin_id`, and a trigger stamps it onto every `admin_audit_logs` row, so the audit log shows which person did what (`source = web`).
- **Isolation.** The `admin_web` schema is revoked from the `anon` and `authenticated` API roles, so the mobile app's Supabase key cannot read admin accounts.

## Setup

### 1. Apply the database migrations

From the repository root, push the new migrations in `supabase/migrations/` to the Supabase project the mobile app uses:

| Migration | Adds |
| --- | --- |
| `055_admin_web_accounts.sql` | `admin_web` schema, admin accounts and sessions |
| `056_admin_audit_web_attribution.sql` | `web_admin_id` and `source` on `admin_audit_logs` |
| `057_trace_qr_approval.sql` | QR approval requests and RPCs (the mobile app needs this too) |
| `058_admin_moderation_rpcs.sql` | Moderation RPCs: listings, orders, catalogue, buy-backs, disputes, verification, trust score |
| `059_admin_broadcast_notifications.sql` | `system` notification type and broadcast RPC |
| `060_admin_review_application_cancellations.sql` | Lets admins review farmer buy-back *application* cancellations again |

```bash
supabase db push        # or paste each file into the SQL editor, in order
```

### 2. Configure the environment

```bash
cd "Admin (Web)"
cp .env.example .env.local
```

*(On Windows PowerShell, you can run `Copy-Item .env.example .env.local`.)*

Fill in `.env.local` (it is git-ignored, so never commit it):

- `DATABASE_URL`: the Supabase Postgres connection string. Use the **transaction pooler** (port 6543) when hosting on serverless platforms.
- `ADMIN_JWT_SECRET`: at least 32 random characters, for example `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: used only on the server, to sign short-lived links to private files (verification documents, cultivation photos).
- `PUBLIC_TRACE_BASE_URL`: optional public base URL encoded in farmer QR codes (defaults to `https://traceroot.app`). It should match the mobile app's `EXPO_PUBLIC_APP_URL`.
- `DB_POOL_MAX`: optional Postgres pool size (defaults to `5`).
- `ADMIN_SESSION_HOURS`: optional admin session lifetime in hours (defaults to `12`).
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`: optional environment overrides used only when running `npm run create-admin` (prefer passing `--password` on the command line instead of keeping an admin password saved in `.env.local`).

### 3. Install and create the first super admin

```bash
npm install
npm run create-admin -- --email you@example.com --name "Your Name" --role super_admin --password "YourStrongPassword123"
```

The script has no default password and asks for nothing interactively. You must provide a password with `--password` or `ADMIN_PASSWORD` (10–128 characters, containing at least one letter and one number). `--email` defaults to `admin@traceroot.com` (or `ADMIN_EMAIL`), `--name` defaults to `TraceRoot Admin`, and `--role` defaults to `super_admin`. Other flags:

- `--actor-email`: picks a specific `role = 'admin'` profile in `public.profiles` to act as.
- `--reset`: updates an existing account's password and role atomically and revokes all of its active sessions.

After that, create further admins from **Admin accounts** in the console.

### 4. Run

```bash
npm run dev        # http://localhost:3000
npm run build && npm start
```

Checks:

```bash
npm run typecheck  # next typegen + tsc --noEmit
npm run lint       # eslint
```

## Deploying (Vercel)

1. Import the repository and set the **Root Directory** to `Admin (Web)`.
2. Add the environment variables from `.env.example` in the project settings. Use the pooler `DATABASE_URL`.
3. Deploy. The app runs on Node.js (Node 20.9 or newer). The session secret and service-role key exist only on the server.

## Main areas

| Route | Purpose |
| --- | --- |
| `/overview` | KPIs, 7-day activity chart, role pipelines, queues that need action |
| `/users`, `/verifications` | Members, trust scores, verification document review |
| `/records`, `/harvests` | Traceability ledger with hash-chain check, farming journeys |
| `/qr-codes` | Approve, reject or revoke farmer QR traceability codes |
| `/marketplace`, `/orders`, `/supplier-orders`, `/catalogue` | Pause listings, cancel orders, hide catalogue items |
| `/buybacks`, `/agreements`, `/cancellations`, `/disputes` | Buy-back projects, farmer–buyer agreements, cancellation decisions, disputes |
| `/notifications` | Broadcast in-app notifications to farmers, buyers or suppliers |
| `/reports`, `/audit-logs` | Date-range reports, CSV and PDF exports, the audit log |
| `/admins` | Admin accounts (super admins only) |

Every export (`/api/export/<dataset>?format=csv|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD`) requires a signed-in admin and is itself recorded in the audit log.

## Development Workflow

Follow this workflow when making changes to the TraceRoot Admin Web application.

### 1. Install dependencies

Run the following command from the `Admin (Web)` directory:

```bash
npm install
```

### 2. Configure environment variables

Create `.env.local` from `.env.example` and provide the required environment variables.

Before running the application, confirm that the database connection string and server-side secrets are configured correctly.

Never commit `.env.local` or expose server-side credentials in client-side code.

### 3. Start the development server

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

Keep the terminal running while developing and testing the application.

### 4. Validate changes

Run the available project checks before committing:

```bash
npm run typecheck
npm run lint
npm run build
```

Resolve any errors before considering the change ready for review.

## Testing and Quality Assurance

Testing helps ensure that changes do not break existing administrative workflows or affect the mobile application.

### Authentication testing

- Verify that an administrator can sign in with valid credentials.
- Verify that incorrect credentials do not grant access.
- Verify that inactive or locked accounts cannot sign in.
- Verify that signing out invalidates the current session.
- Verify that expired or revoked sessions cannot access protected routes.

### Role-based access testing

Confirm that each role has the intended permissions.

| Role | Expected access |
| --- | --- |
| `super_admin` | Administrative operations, including admin account management |
| `admin` | Authorized review, moderation and broadcast operations |
| `viewer` | Read-only access and permitted exports |

Do not rely only on hiding buttons or navigation links. Restricted operations must also be checked on the server.

### Data integrity testing

- Verify that administrative changes affect the intended records.
- Confirm that failed operations do not leave inconsistent data.
- Check that relevant administrative changes appear in the audit log.
- Verify that existing mobile application workflows continue to work.
- Confirm that viewer accounts cannot perform write operations.

## Security Guidelines

The Admin Web application handles privileged access to the TraceRoot platform. Follow these precautions during development and deployment.

### Credential protection

- Keep `.env.local` out of version control.
- Never commit database passwords, JWT secrets, service-role keys or administrator passwords.
- Use strong, unique passwords for administrative accounts.
- Store deployment secrets in the hosting provider's environment-variable settings.
- Rotate credentials if they are accidentally exposed.
- Never log passwords, password hashes, session tokens or complete database connection strings.

### Server-side authorization

- Enforce authentication and role checks on every protected server operation.
- Do not treat client-side navigation restrictions as authorization.
- Keep privileged credentials and database operations on the server.
- Use parameterized database queries.
- Do not expose the `admin_web` schema to public API roles.
- Preserve the existing database row-level security policies and authorization functions.

### Session management

- Use secure cookie settings appropriate for production.
- Revoke sessions when an administrator's password is reset or their account is disabled.
- Ensure expired and revoked sessions are rejected.
- Apply the application's account-lockout policy consistently.

## Database and Migration Safety

The Admin Web application shares its database with the TraceRoot mobile application. Database changes must therefore be handled carefully.

Before applying a migration:

1. Review the migration SQL and understand the affected tables, functions, triggers and permissions.
2. Confirm that the intended Supabase project is selected.
3. Check whether the migration is compatible with the existing mobile application.
4. Back up important data or confirm that a suitable recovery process exists.
5. Test the migration in a development or staging environment when available.
6. Apply the migration using the project's approved database workflow.
7. Verify the affected administrative and mobile workflows afterward.

**Important:** `supabase db push` can apply all pending migrations associated with the linked project. Review the pending changes and target project before running it.

Do not modify production data manually or change row-level security policies without understanding their impact.

## Troubleshooting

### Database connection fails

Check that:

- `DATABASE_URL` is present and correctly configured.
- The connection string belongs to the intended Supabase project.
- The database accepts connections from the current environment.
- The correct connection pooler or database endpoint is being used.

For serverless deployments, use the appropriate Supabase transaction-pooler connection string when required by the deployment configuration.

### Required database schema is missing

If the application reports that `admin_web.admin_users` does not exist:

- Confirm that the required migrations have been applied.
- Verify that the application connects to the correct database.
- Check that the migrations completed successfully before retrying.

Do not create replacement tables manually without reviewing the existing migrations.

### Administrator cannot sign in

Check that:

- The account email is correct.
- The account exists in `admin_web.admin_users`.
- The account is active.
- The password is correct.
- The account is not temporarily locked after repeated failed attempts.
- The session secret is configured correctly.

The documented policy locks an account after five failed sign-in attempts for 15 minutes. Confirm the actual application behavior before changing this policy.

### Typecheck or build fails

Run the checks individually to identify the failing stage:

```bash
npm run typecheck
npm run lint
npm run build
```

Review the error output and inspect the files involved. Fix the underlying issue rather than suppressing TypeScript or lint errors unnecessarily.

### Changes do not appear in the browser

- Confirm that the development server is running.
- Check the terminal for compilation errors.
- Refresh the page.
- Verify that the correct project directory is open.
- Restart the development server if configuration changes require it.

## Deployment Checklist

Before deploying a new version, verify the following items.

- [ ] Required environment variables are configured in the hosting environment.
- [ ] No secrets are committed to the repository.
- [ ] Typecheck, lint and production build complete successfully.
- [ ] Required database migrations are applied to the intended project.
- [ ] Administrator sign-in and sign-out work correctly.
- [ ] Role-based permissions are enforced on the server.
- [ ] Viewer accounts cannot perform unauthorized write operations.
- [ ] Session expiration and revocation behave as expected.
- [ ] Audit logging records the relevant administrative operations.
- [ ] CSV and PDF exports enforce authentication and authorization.
- [ ] Existing mobile application workflows remain functional.
- [ ] Production cookie and HTTPS settings are configured appropriately.

## Contribution Guidelines

When contributing to TraceRoot Admin Web:

1. Understand the existing implementation before changing code.
2. Keep changes focused on the intended feature or bug fix.
3. Reuse existing components, services and authorization patterns where appropriate.
4. Avoid duplicating business logic across pages and API handlers.
5. Preserve compatibility with the TraceRoot mobile application.
6. Run the available quality checks before submitting changes.
7. Review the Git diff to ensure unrelated files are not included.
8. Document new environment variables, routes, permissions and setup requirements.

Database migrations and changes to authentication or authorization should receive additional review because they can affect the entire platform.

## Project Maintenance

Keep the application maintainable as TraceRoot evolves.

- Document newly introduced environment variables in `.env.example`.
- Update this README when setup instructions or supported routes change.
- Keep dependencies and the lockfile consistent.
- Remove unused code only after confirming it is no longer required.
- Review audit events and access-control behavior when introducing new administrative operations.
- Keep development, staging and production configuration separate.

## Support and Issue Reporting

When reporting a problem, include:

- The affected route or administrative feature.
- The steps needed to reproduce the issue.
- The expected and actual behavior.
- Relevant error messages with sensitive information removed.
- Whether the problem affects the mobile application as well as the web console.

Never attach real passwords, session tokens, service-role keys or unredacted database connection strings to an issue or pull request.