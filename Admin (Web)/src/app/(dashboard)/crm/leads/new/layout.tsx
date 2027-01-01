import type { ReactNode } from "react";
import { requireAdmin } from "@/server/auth";

export default async function NewLeadLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAdmin("admin");
  return children;
}
