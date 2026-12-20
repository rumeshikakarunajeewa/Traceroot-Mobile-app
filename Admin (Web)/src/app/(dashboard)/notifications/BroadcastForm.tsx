"use client";

import { useActionState, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { sendBroadcastAction } from "./actions";

type Sizes = Record<string, { total: number; verified: number }>;

const AUDIENCES = [
  { value: "all", label: "Everyone (farmers, buyers, suppliers)" },
  { value: "farmer", label: "Farmers" },
  { value: "buyer", label: "Buyers" },
  { value: "supplier", label: "Suppliers" },
];

export function BroadcastForm({ sizes }: { sizes: Sizes }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [role, setRole] = useState("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(
    async (prev: Awaited<ReturnType<typeof sendBroadcastAction>>, formData: FormData) => {
      const result = await sendBroadcastAction(prev, formData);
      if (result.ok) {
        setTitle("");
        setBody("");
      }
      return result;
    },
    {},
  );
  const size = sizes[role] ?? { total: 0, verified: 0 };
  const reach = verifiedOnly ? size.verified : size.total;

  return (
    <form
      ref={formRef}
      action={action}
      className="space-y-4"
      onSubmit={(e) => {
        if (!window.confirm(`Send this notification to ${reach.toLocaleString()} people? It cannot be recalled.`)) {
          e.preventDefault();
        }
      }}
    >
      <label className="block">
        <span className="label">Audience</span>
        <select name="role" value={role} onChange={(e) => { setRole(e.target.value); setVerifiedOnly(false); }} className="input">
          {AUDIENCES.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      {role === "supplier" && <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="verifiedOnly"
          checked={verifiedOnly}
          onChange={(e) => setVerifiedOnly(e.target.checked)}
          className="size-4 accent-brand-600"
        />
        Verified suppliers only
      </label>}
      <label className="block">
        <span className="label">Title</span>
        <input
          name="title"
          required
          minLength={3}
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="input"
          placeholder="e.g. Scheduled maintenance on Sunday"
        />
      </label>
      <label className="block">
        <span className="label flex justify-between">
          <span>Message</span>
          <span className="font-normal text-muted">{body.length}/1000</span>
        </span>
        <textarea
          name="body"
          required
          minLength={3}
          maxLength={1000}
          rows={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="input"
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Reaches <strong className="text-brand-800">{reach.toLocaleString()}</strong> {reach === 1 ? "account" : "accounts"}
        </p>
        <button type="submit" disabled={pending || reach === 0} className={buttonClass("primary")}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send broadcast
        </button>
      </div>
      {state.error ? <p className="text-sm text-red-700">{state.error}</p> : null}
      {state.ok ? <p className="text-sm text-brand-700">{state.message}</p> : null}
    </form>
  );
}
