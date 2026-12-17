"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { setTrustScoreAction } from "../actions";

export function TrustScoreForm({ userId, current }: { userId: string; current: number }) {
  const [state, action, pending] = useActionState(setTrustScoreAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="userId" value={userId} />
      <label className="block">
        <span className="label">New score (0–100)</span>
        <input name="score" type="number" min={0} max={100} required defaultValue={current} className="input" />
      </label>
      <label className="block">
        <span className="label">Reason</span>
        <textarea name="reason" required minLength={3} maxLength={500} rows={2} className="input" />
      </label>
      <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : null} Update score
      </button>
      {state.error ? <p className="text-xs text-red-700">{state.error}</p> : null}
      {state.ok ? <p className="text-xs text-brand-700">{state.message}</p> : null}
    </form>
  );
}
