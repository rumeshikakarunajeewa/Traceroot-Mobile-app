"use client";

import { useActionState, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { buttonClass } from "./ui";

export interface ActionResult {
  ok?: boolean;
  error?: string;
  message?: string;
}

type Action = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

/**
 * A button that runs a Server Action. With `reason`, it opens an inline
 * panel asking for a note first (required unless `reasonOptional`).
 * Hidden `fields` are sent with the form.
 */
export function ActionForm({
  action,
  label,
  fields = {},
  variant = "secondary",
  size = "sm",
  reason,
  reasonOptional = false,
  confirm,
  disabled,
  icon,
}: {
  action: Action;
  label: string;
  fields?: Record<string, string>;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  reason?: string;
  reasonOptional?: boolean;
  confirm?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.ok) {
      setOpen(false);
      formRef.current?.reset();
    }
    return result;
  }, {});

  const hidden = Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);

  if (!reason) {
    return (
      <form
        ref={formRef}
        action={formAction}
        onSubmit={(e) => {
          if (confirm && !window.confirm(confirm)) e.preventDefault();
        }}
        className="inline-flex flex-col items-start gap-1"
      >
        {hidden}
        <button type="submit" disabled={pending || disabled} className={buttonClass(variant, size)}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : icon}
          {label}
        </button>
        <Feedback state={state} />
      </form>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      {!open ? (
        <button type="button" disabled={disabled} onClick={() => setOpen(true)} className={buttonClass(variant, size)}>
          {icon}
          {label}
        </button>
      ) : (
        <form
          ref={formRef}
          action={formAction}
          onSubmit={(e) => {
            if (confirm && !window.confirm(confirm)) e.preventDefault();
          }}
          className="w-72 space-y-2 rounded-lg border border-line bg-cream p-3 shadow-sm"
        >
          {hidden}
          <label className="block">
            <span className="label">{reason}</span>
            <textarea
              name="reason"
              required={!reasonOptional}
              maxLength={500}
              rows={3}
              className="input"
              autoFocus
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={buttonClass(variant, "sm")}>
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : icon}
              {label}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "sm")}>
              Cancel
            </button>
          </div>
          <Feedback state={state} />
        </form>
      )}
      {!open && state.ok ? <Feedback state={state} /> : null}
    </div>
  );
}

function Feedback({ state }: { state: ActionResult }) {
  if (state.error) {
    return (
      <p role="alert" className="max-w-72 text-xs text-red-700">
        {state.error}
      </p>
    );
  }
  if (state.ok && state.message) {
    return (
      <p className="flex items-center gap-1 text-xs text-brand-700">
        <CheckCircle2 className="size-3.5" /> {state.message}
      </p>
    );
  }
  return null;
}
