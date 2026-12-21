"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

export async function setCatalogueAvailableAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.string().uuid().safeParse(formText(formData, "itemId"));
  if (!id.success) return { ok: false, error: "Invalid item." };
  const available = formText(formData, "available") === "true";
  const reason = formText(formData, "reason");
  if (!available && reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_set_catalogue_available(${id.data}::uuid, ${available}, ${reason || null})`;
    return available ? "Item is visible to farmers again." : "Item hidden. The supplier was notified.";
  });
}
