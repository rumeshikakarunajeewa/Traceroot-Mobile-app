"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const uuid = z.string().uuid();

export async function setVerifiedAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const userId = uuid.safeParse(formText(formData, "userId"));
  if (!userId.success) return { ok: false, error: "Invalid member." };
  const verified = formText(formData, "verified") === "true";
  const reason = formText(formData, "reason") || null;
  return runAdminAction(async (tx) => {
    const [supplier] = await tx`SELECT id FROM public.profiles WHERE id = ${userId.data}::uuid AND role = 'supplier' FOR UPDATE`;
    if (!supplier) throw new Error("Only suppliers can be verified.");
    await tx`SELECT public.admin_set_user_verified(${userId.data}::uuid, ${verified}, ${reason})`;
    return verified ? "Member verified." : "Verification removed.";
  });
}

export async function setTrustScoreAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      userId: uuid,
      score: z.coerce.number().int().min(0).max(100),
      reason: z.string().trim().min(3, "Give a reason (3+ characters).").max(500),
    })
    .safeParse({
      userId: formText(formData, "userId"),
      score: formText(formData, "score"),
      reason: formText(formData, "reason"),
    });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const { userId, score, reason } = parsed.data;
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_set_trust_score(${userId}::uuid, ${score}, ${reason})`;
    return `Trust score set to ${score}.`;
  });
}
