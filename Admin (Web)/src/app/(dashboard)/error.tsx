"use client";

import { AlertTriangle } from "lucide-react";
import { buttonClass } from "@/components/ui";

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
      <AlertTriangle className="mx-auto size-8 text-red-600" />
      <h2 className="mt-3 text-lg font-semibold text-brand-800">This page could not load</h2>
      <p className="mt-1 text-sm text-muted">
        {error.message?.includes("DATABASE_URL")
          ? "The database connection is not configured. Set DATABASE_URL in .env.local."
          : "The database did not respond as expected. Check that migrations 055–059 are applied, then retry."}
      </p>
      {error.digest ? <p className="mt-2 font-mono text-xs text-muted">Ref: {error.digest}</p> : null}
      <button type="button" onClick={() => retry()} className={`${buttonClass("primary")} mt-5`}>
        Retry
      </button>
    </div>
  );
}
