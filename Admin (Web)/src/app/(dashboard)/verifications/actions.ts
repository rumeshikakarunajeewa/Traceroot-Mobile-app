"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const schema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "more_info_needed"]),
  reason: z.string().max(500),
});

export async function reviewVerificationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({
    requestId: formText(formData, "requestId"),
    decision: formText(formData, "decision"),
    reason: formText(formData, "reason"),
  });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { requestId, decision, reason } = parsed.data;
  if (decision !== "approved" && reason.length < 3) {
    return { ok: false, error: "Explain what is wrong or missing (3+ characters)." };
  }
  return runAdminAction(async (tx) => {
    const [request] = await tx`
      SELECT vr.id FROM public.verification_requests vr JOIN public.profiles p ON p.id = vr.user_id
      WHERE vr.id = ${requestId}::uuid AND vr.role = 'supplier' AND p.role = 'supplier' FOR UPDATE OF vr
    `;
    if (!request) throw new Error("Only supplier requests can be reviewed.");
    await tx`SELECT public.admin_review_verification(${requestId}::uuid, ${decision}, ${reason || null})`;
    return decision === "approved"
      ? "Approved — the member is now verified."
      : decision === "rejected"
        ? "Request rejected."
        : "Asked the member for more information.";
  });
}
