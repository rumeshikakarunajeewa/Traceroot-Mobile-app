"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { login } from "@/server/auth";

export interface LoginState {
  error?: string;
  email?: string;
}

const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NEXT_LENGTH = 512;

const schema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(MAX_EMAIL_LENGTH),
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(MAX_PASSWORD_LENGTH),
  next: z.string().max(MAX_NEXT_LENGTH).optional(),
});

function safeNext(next: string | undefined): string {
  if (!next) return "/overview";
  const trimmed = next.trim();
  if (!trimmed || trimmed.length > MAX_NEXT_LENGTH) return "/overview";

  if (
    /[\r\n\t\0\\]/.test(trimmed) ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//")
  ) {
    return "/overview";
  }

  try {
    const parsedUrl = new URL(trimmed, "https://traceroot.local");
    if (parsedUrl.origin !== "https://traceroot.local") {
      return "/overview";
    }
    if (
      parsedUrl.pathname === "/login" ||
      parsedUrl.pathname.startsWith("/login/")
    ) {
      return "/overview";
    }
    return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;
  } catch {
    return "/overview";
  }
}

function safeFormEmail(raw: FormDataEntryValue | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_EMAIL_LENGTH);
  return trimmed || undefined;
}

function sanitizeLogError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Unknown error";
  return raw.replace(
    /postgres(?:ql)?:\/\/[^\s'"]+/gi,
    "postgres://[REDACTED]",
  );
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const rawEmail = formData.get("email");
  const rawNext = formData.get("next");

  const parsed = schema.safeParse({
    email: rawEmail,
    password: formData.get("password"),
    next: typeof rawNext === "string" ? rawNext : undefined,
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message,
      email: safeFormEmail(rawEmail),
    };
  }

  let result;
  try {
    result = await login(parsed.data.email, parsed.data.password);
  } catch (error) {
    console.error("[login] failed:", sanitizeLogError(error));
    return {
      error:
        "Sign-in is unavailable right now. Check the server configuration.",
      email: parsed.data.email,
    };
  }

  if (!result.ok) {
    return { error: result.error, email: parsed.data.email };
  }

  redirect(safeNext(parsed.data.next));
}