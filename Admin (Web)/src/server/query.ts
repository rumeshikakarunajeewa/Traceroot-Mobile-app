import "server-only";
import { requireAdmin } from "./auth";
import { withAdmin, type Tx } from "./db";

/**
 * Run read queries as the signed-in admin's database actor. Needed for the
 * existing admin RPCs (admin_members, admin_overview_snapshot, ...), which
 * check public.is_admin().
 */
export async function adminRead<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const admin = await requireAdmin();
  return withAdmin(admin, fn);
}

/** Start of "today" in Sri Lanka time, as an ISO timestamp. */
export function startOfTodayColombo(): string {
  const now = new Date();
  const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  return new Date(`${ymd}T00:00:00+05:30`).toISOString();
}
