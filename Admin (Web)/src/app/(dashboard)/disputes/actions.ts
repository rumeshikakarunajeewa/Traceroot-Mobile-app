"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const Input = z.object({
  disputeId: z.string().uuid(),
  status: z.enum(["under_investigation", "resolved", "dismissed"]),
});

export async function updateDisputeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = Input.safeParse({ disputeId: formText(formData, "disputeId"), status: formText(formData, "status") });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const notes = formText(formData, "reason");
  if (parsed.data.status !== "under_investigation" && notes.length < 3) {
    return { ok: false, error: "Write resolution notes (3+ characters). Both parties will see them." };
  }
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_update_dispute(${parsed.data.disputeId}::uuid, ${parsed.data.status}, ${notes || null})`;
    return parsed.data.status === "under_investigation"
      ? "Marked as under investigation. Both parties were notified."
      : `Dispute ${parsed.data.status}. Both parties were notified.`;
  });
}
