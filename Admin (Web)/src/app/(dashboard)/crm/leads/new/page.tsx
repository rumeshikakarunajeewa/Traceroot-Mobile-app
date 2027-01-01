"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { buttonClass, Card, PageHeader } from "@/components/ui";
import { createLeadAction } from "../actions";

const LEAD_TYPES = [
  { value: "farmer", label: "Farmer" },
  { value: "buyer", label: "Buyer" },
  { value: "supplier", label: "Supplier" },
  { value: "organization", label: "Organization" },
] as const;

const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
] as const;

export default function NewCrmLeadPage() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(createLeadAction, {});

  useEffect(() => {
    if (state.ok && state.leadId) router.replace(`/crm/leads/${state.leadId}`);
  }, [router, state.leadId, state.ok]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add lead"
        description="Record a prospective farmer, buyer, supplier, or agricultural organization."
        actions={
          <Link href="/crm/leads" className={buttonClass("secondary", "sm")}>
            <ArrowLeft className="size-4" /> Back to leads
          </Link>
        }
      />

      <Card>
        <form action={formAction} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className="label">Lead type</span>
              <select name="leadType" className="input" defaultValue="farmer" required>
                {LEAD_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Contact name</span>
              <input name="contactName" className="input" maxLength={120} autoComplete="name" required />
            </label>
            <label>
              <span className="label">Email</span>
              <input name="contactEmail" type="email" className="input" maxLength={254} autoComplete="email" />
            </label>
            <label>
              <span className="label">Phone</span>
              <input name="contactPhone" type="tel" className="input" maxLength={40} autoComplete="tel" />
            </label>
            <label>
              <span className="label">Farm or organization</span>
              <input name="organizationName" className="input" maxLength={160} autoComplete="organization" />
            </label>
            <label>
              <span className="label">District</span>
              <input name="district" className="input" maxLength={120} />
            </label>
            <label>
              <span className="label">Lead source</span>
              <input name="source" className="input" maxLength={120} />
            </label>
            <label>
              <span className="label">Priority</span>
              <select name="priority" className="input" defaultValue="normal" required>
                {PRIORITIES.map((priority) => (
                  <option key={priority.value} value={priority.value}>
                    {priority.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Follow-up date</span>
              <input name="followUpDate" type="date" className="input" />
            </label>
          </div>

          <label className="block">
            <span className="label">Lead details</span>
            <textarea name="details" className="input min-h-24" maxLength={4000} rows={4} />
          </label>

          {state.error ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={buttonClass("primary")}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {pending ? "Saving…" : "Save lead"}
            </button>
            <Link href="/crm/leads" className={buttonClass("ghost")}>
              Cancel
            </Link>
          </div>
          <p className="text-xs text-muted">Provide at least one contact method: email or phone.</p>
          <p className="text-xs text-muted">
            Lead records are separate from registered members; changing a lead to Converted does not create or link a member profile.
          </p>
        </form>
      </Card>
    </div>
  );
}
