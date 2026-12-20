"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

const Broadcast = z.object({
  role: z.enum(["all", "farmer", "buyer", "supplier"]),
  title: z.string().min(3, "Title must be at least 3 characters.").max(80, "Title must be at most 80 characters."),
  body: z.string().min(3, "Message must be at least 3 characters.").max(1000, "Message must be at most 1000 characters."),
});

export async function sendBroadcastAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = Broadcast.safeParse({
    role: formText(formData, "role"),
    title: formText(formData, "title"),
    body: formText(formData, "body"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const verifiedOnly = parsed.data.role === "supplier" && formData.get("verifiedOnly") === "on";
  const { role, title, body } = parsed.data;
  return runAdminAction(async (tx) => {
    const [row] = await tx<{ result: { recipients: number } }[]>`
      SELECT public.admin_broadcast_notification(${role}, ${title}, ${body}, ${verifiedOnly}) AS result
    `;
    const n = row?.result?.recipients ?? 0;
    return `Sent to ${n.toLocaleString()} ${n === 1 ? "person" : "people"}.`;
  });
}
