"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { login } from "@/server/auth";

export interface LoginState {
  error?: string;
  email?: string;
}

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(200),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().optional(),
});

function safeNext(next: string | undefined): string {
  // Only allow same-site relative paths.
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) {
    return "/overview";
  }
  return next;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, email: String(formData.get("email") ?? "") };
  }

  let result;
  try {
    result = await login(parsed.data.email, parsed.data.password);
  } catch (error) {
    console.error("[login] failed", error);
    return { error: "Sign-in is unavailable right now. Check the server configuration.", email: parsed.data.email };
  }
  if (!result.ok) return { error: result.error, email: parsed.data.email };

  redirect(safeNext(parsed.data.next));
}
