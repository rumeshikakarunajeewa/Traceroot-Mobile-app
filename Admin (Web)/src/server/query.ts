import "server-only";
import { requireAdmin } from "./auth";
import { withAdmin, type Tx } from "./db";

export async function adminRead<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const admin = await requireAdmin();
  return withAdmin(admin, fn);
}

export function startOfTodayColombo(): string {
  const now = new Date();
  const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
  return new Date(`${ymd}T00:00:00+05:30`).toISOString();
}
