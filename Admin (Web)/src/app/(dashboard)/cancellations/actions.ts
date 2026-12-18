"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const Input = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
});

function parse(formData: FormData) {
  const parsed = Input.safeParse({ requestId: formText(formData, "requestId"), decision: formText(formData, "decision") });
  const notes = formText(formData, "reason");
  if (!parsed.success) return { error: "Invalid request." } as const;
  if (parsed.data.decision === "reject" && notes.length < 3) return { error: "Give a reason for rejecting (3+ characters)." } as const;
  return { ...parsed.data, notes: notes || null };
}

export async function reviewBuybackCancellationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = parse(formData);
  if ("error" in input) return { ok: false, error: input.error };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_review_cancellation(${input.requestId}::uuid, ${input.decision}, ${input.notes})`;
    return input.decision === "approve" ? "Cancellation approved." : "Cancellation rejected.";
  });
}

export async function reviewAgreementCancellationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = parse(formData);
  if ("error" in input) return { ok: false, error: input.error };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_review_agreement_cancellation(${input.requestId}::uuid, ${input.decision}, ${input.notes})`;
    return input.decision === "approve"
      ? "Agreement cancelled. Reserved stock was returned to the listing."
      : "Cancellation rejected. The agreement stays in force.";
  });
}
