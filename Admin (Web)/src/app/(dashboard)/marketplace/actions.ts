"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

export async function setListingActiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.string().uuid().safeParse(formText(formData, "listingId"));
  if (!id.success) return { ok: false, error: "Invalid listing." };
  const active = formText(formData, "active") === "true";
  const reason = formText(formData, "reason");
  if (!active && reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_set_listing_active(${id.data}::uuid, ${active}, ${reason || null})`;
    return active ? "Listing is live again." : "Listing paused. The farmer was notified.";
  });
}
