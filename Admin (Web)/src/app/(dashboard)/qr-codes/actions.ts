"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const schema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["approve", "reject", "revoke"]),
  reason: z.string().max(500),
});

export async function reviewQrAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({
    requestId: formText(formData, "requestId"),
    decision: formText(formData, "decision"),
    reason: formText(formData, "reason"),
  });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { requestId, decision, reason } = parsed.data;
  if (decision !== "approve" && reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };

  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_review_trace_qr(${requestId}::uuid, ${decision}, ${reason || null})`;
    return decision === "approve"
      ? "QR code approved. The farmer can now share it."
      : decision === "reject"
        ? "QR request rejected."
        : "QR code revoked. The trace page is now blocked.";
  });
}
