"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  CRM_LEAD_PRIORITIES,
  CRM_LEAD_STATUSES,
  CRM_LEAD_TYPES,
} from "@/server/repos/crm-leads";
import { formText, runAdminAction, type ActionState } from "@/server/action";
import type { AdminUser } from "@/server/auth";
import type { Tx } from "@/server/db";

type LeadFormState = ActionState & { leadId?: string };

const uuid = z.string().uuid();
const nullableText = (max: number) => z.string().trim().max(max).transform((value) => value || null);
const contactEmail = z
  .string()
  .trim()
  .max(254)
  .refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Enter a valid email address.")
  .transform((value) => (value ? value.toLowerCase() : null));
const contactPhone = z
  .string()
  .trim()
  .max(40)
  .refine(
    (value) => !value || (/^[+0-9().\s-]+$/.test(value) && /\d/.test(value)),
    "Enter a valid phone number.",
  )
  .transform((value) => value || null);

function validDate(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const followUpDate = z
  .string()
  .trim()
  .max(10)
  .refine(validDate, "Enter a valid follow-up date.")
  .transform((value) => value || null);

const leadFields = z.object({
  leadType: z.enum(CRM_LEAD_TYPES),
  contactName: z.string().trim().min(2, "Enter a contact name.").max(120),
  contactEmail,
  contactPhone,
  organizationName: nullableText(160),
  district: nullableText(120),
  source: nullableText(120),
  details: nullableText(4000),
  followUpDate,
});

function requireContact<T extends { contactEmail: string | null; contactPhone: string | null }>(
  data: T,
  context: z.RefinementCtx,
) {
  if (!data.contactEmail && !data.contactPhone) {
    context.addIssue({
      code: "custom",
      path: ["contactEmail"],
      message: "Add an email address or phone number.",
    });
  }
}

const createLeadInput = leadFields
  .extend({ priority: z.enum(CRM_LEAD_PRIORITIES) })
  .superRefine(requireContact);
const updateLeadInput = leadFields
  .extend({
    leadId: uuid,
    status: z.enum(CRM_LEAD_STATUSES),
    priority: z.enum(CRM_LEAD_PRIORITIES),
  })
  .superRefine(requireContact);
const noteInput = z.string().trim().min(1, "Write a note before saving.").max(4000);

function readLeadFields(formData: FormData) {
  return {
    leadType: formText(formData, "leadType"),
    contactName: formText(formData, "contactName"),
    contactEmail: formText(formData, "contactEmail"),
    contactPhone: formText(formData, "contactPhone"),
    organizationName: formText(formData, "organizationName"),
    district: formText(formData, "district"),
    source: formText(formData, "source"),
    details: formText(formData, "details"),
    followUpDate: formText(formData, "followUpDate"),
  };
}

async function auditLeadAction(
  tx: Tx,
  admin: AdminUser,
  action: string,
  targetEntity: string,
  targetId: string,
  details: Record<string, unknown>,
) {
  await tx`
    INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
    VALUES (
      ${admin.actorProfileId},
      ${action},
      ${targetEntity},
      ${targetId},
      ${tx.json(details as never)}
    )
  `;
}

export async function createLeadAction(
  _previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const parsed = createLeadInput.safeParse({
    ...readLeadFields(formData),
    priority: formText(formData, "priority"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the lead details." };
  }

  let leadId: string | null = null;
  const result = await runAdminAction(async (tx, admin) => {
    const [lead] = await tx<{ id: string }[]>`
      INSERT INTO admin_web.crm_leads (
        lead_type, contact_name, contact_email, contact_phone, organization_name,
        district, source, details, status, priority, follow_up_date, created_by, updated_by
      )
      VALUES (
        ${parsed.data.leadType}, ${parsed.data.contactName}, ${parsed.data.contactEmail},
        ${parsed.data.contactPhone}, ${parsed.data.organizationName}, ${parsed.data.district},
        ${parsed.data.source}, ${parsed.data.details}, 'new', ${parsed.data.priority},
        ${parsed.data.followUpDate}::date, ${admin.id}, ${admin.id}
      )
      RETURNING id
    `;
    if (!lead) throw new Error("The lead could not be created.");
    leadId = lead.id;
    await auditLeadAction(tx, admin, "CRM_LEAD_CREATED", "admin_web.crm_leads", lead.id, {
      lead_type: parsed.data.leadType,
      priority: parsed.data.priority,
    });
    return "Lead created.";
  });

  if (!result.ok) return result;
  if (!leadId) return { ok: false, error: "The lead was not saved. Try again." };
  return { ...result, leadId };
}

export async function updateLeadAction(formData: FormData): Promise<void> {
  const leadId = uuid.safeParse(formText(formData, "leadId"));
  if (!leadId.success) redirect("/crm/leads?error=Invalid%20lead.");

  const parsed = updateLeadInput.safeParse({
    ...readLeadFields(formData),
    leadId: leadId.data,
    status: formText(formData, "status"),
    priority: formText(formData, "priority"),
  });
  if (!parsed.success) {
    const message = encodeURIComponent(parsed.error.issues[0]?.message ?? "Check the lead details.");
    redirect(`/crm/leads/${leadId.data}?error=${message}`);
  }

  const result = await runAdminAction(async (tx, admin) => {
    const [lead] = await tx<{ id: string }[]>`
      UPDATE admin_web.crm_leads
      SET lead_type = ${parsed.data.leadType},
          contact_name = ${parsed.data.contactName},
          contact_email = ${parsed.data.contactEmail},
          contact_phone = ${parsed.data.contactPhone},
          organization_name = ${parsed.data.organizationName},
          district = ${parsed.data.district},
          source = ${parsed.data.source},
          details = ${parsed.data.details},
          status = ${parsed.data.status},
          priority = ${parsed.data.priority},
          follow_up_date = ${parsed.data.followUpDate}::date,
          updated_by = ${admin.id},
          updated_at = NOW()
      WHERE id = ${parsed.data.leadId}::uuid
      RETURNING id
    `;
    if (!lead) throw new Error("Lead not found.");
    await auditLeadAction(tx, admin, "CRM_LEAD_UPDATED", "admin_web.crm_leads", lead.id, {
      status: parsed.data.status,
      priority: parsed.data.priority,
    });
    return "Lead updated.";
  });

  if (!result.ok) {
    redirect(`/crm/leads/${leadId.data}?error=${encodeURIComponent(result.error ?? "The lead could not be updated.")}`);
  }
  redirect(`/crm/leads/${leadId.data}?saved=1`);
}

export async function addLeadNoteAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const leadId = uuid.safeParse(formText(formData, "leadId"));
  if (!leadId.success) return { ok: false, error: "Invalid lead." };
  const note = noteInput.safeParse(formText(formData, "reason"));
  if (!note.success) return { ok: false, error: note.error.issues[0]?.message ?? "Check the note." };

  return runAdminAction(async (tx, admin) => {
    const [lead] = await tx<{ id: string }[]>`
      SELECT id FROM admin_web.crm_leads WHERE id = ${leadId.data}::uuid FOR UPDATE
    `;
    if (!lead) throw new Error("Lead not found.");
    const [createdNote] = await tx<{ id: string }[]>`
      INSERT INTO admin_web.crm_lead_notes (lead_id, note, created_by)
      VALUES (${lead.id}, ${note.data}, ${admin.id})
      RETURNING id
    `;
    if (!createdNote) throw new Error("The note could not be saved.");
    await tx`
      UPDATE admin_web.crm_leads
      SET updated_by = ${admin.id}, updated_at = NOW()
      WHERE id = ${lead.id}
    `;
    await auditLeadAction(
      tx,
      admin,
      "CRM_LEAD_NOTE_ADDED",
      "admin_web.crm_lead_notes",
      createdNote.id,
      { lead_id: lead.id },
    );
    return "Note added.";
  });
}
