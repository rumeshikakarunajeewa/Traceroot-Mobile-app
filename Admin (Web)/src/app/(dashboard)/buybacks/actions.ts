"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

export async function closeProgramAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.string().uuid().safeParse(formText(formData, "programId"));
  if (!id.success) return { ok: false, error: "Invalid project." };
  const reason = formText(formData, "reason");
  if (reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_close_buyback_program(${id.data}::uuid, ${reason})`;
    return "Project closed. Open agreements were cancelled and everyone involved was notified.";
  });
}
