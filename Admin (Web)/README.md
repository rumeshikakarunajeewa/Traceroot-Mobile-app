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

Fill in `.env.local` (it is git-ignored, so never commit it):

- `DATABASE_URL`: the Supabase connection string. Use the **transaction pooler** (port 6543) when hosting on serverless platforms.
- `ADMIN_JWT_SECRET`: at least 32 random characters, for example `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: used only on the server, to sign short-lived links to private files (verification documents, cultivation photos).
- `PUBLIC_TRACE_BASE_URL`: the base URL encoded in farmer QR codes. It must match the mobile app's `EXPO_PUBLIC_APP_URL`.

### 3. Install and create the first super admin

```bash
npm install
npm run create-admin -- --email you@example.com --name "Your Name" --role super_admin
```

The script asks for nothing interactively. It defaults to `admin@traceroot.com` and `Admin@1234`; pass `--email`, `--name`, `--password`, or set `ADMIN_EMAIL` / `ADMIN_PASSWORD` to override them. The password needs 10+ characters with letters and numbers. Other flags:

- `--actor-email`: picks a different admin profile to act as.
- `--reset`: updates an existing account's password and role and signs it out everywhere.

After that, create further admins from **Admin accounts** in the console.

### 4. Run

```bash
npm run dev        # http://localhost:3000
npm run build && npm start
```

Checks:

```bash
npm run typecheck  # next typegen + tsc
npm run lint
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
