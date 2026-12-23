import "server-only";
import { refresh } from "next/cache";
import { requireAdminAction, PermissionError, type AdminRole, type AdminUser } from "./auth";
import { dbErrorMessage, withAdmin, type Tx } from "./db";

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

// Used by all server actions: checks role, runs the query as the admin, refreshes the page.
export async function runAdminAction(
  fn: (tx: Tx, admin: AdminUser) => Promise<string | void>,
  min: AdminRole = "admin",
): Promise<ActionState> {
  let admin: AdminUser;
  try {
    admin = await requireAdminAction(min);
  } catch (error) {
    return { ok: false, error: error instanceof PermissionError ? error.message : "Not allowed." };
  }

  try {
    const message = await withAdmin(admin, (tx) => fn(tx, admin));
    refresh();
    return { ok: true, message: message || "Saved." };
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) {
      console.error("[admin action] failed", error);
    }
    return { ok: false, error: dbErrorMessage(error) };
  }
}

export function formText(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}
