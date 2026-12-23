"use server";

import { z } from "zod";
import { formText, runAdminAction, type ActionState } from "@/server/action";

export async function cancelOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.string().regex(/^[A-Za-z0-9-]{1,40}$/).safeParse(formText(formData, "orderId"));
  if (!id.success) return { ok: false, error: "Invalid order." };
  const reason = formText(formData, "reason");
  if (reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_cancel_order(${id.data}, ${reason})`;
    return "Order cancelled. Stock was returned to the listing where possible.";
  });
}

export async function cancelSupplierOrderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.string().uuid().safeParse(formText(formData, "orderId"));
  if (!id.success) return { ok: false, error: "Invalid order." };
  const reason = formText(formData, "reason");
  if (reason.length < 3) return { ok: false, error: "Give a reason (3+ characters)." };
  return runAdminAction(async (tx) => {
    await tx`SELECT public.admin_cancel_supplier_order(${id.data}::uuid, ${reason})`;
    return "Input order cancelled. Farmer and supplier were notified.";
  });
}
