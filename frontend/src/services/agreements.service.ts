// src/services/agreements.service.ts
// Farmer ↔ buyer supply agreements, stored in the `contracts` table
// (see supabase/migrations/049_farmer_buyer_agreements.sql).
//
//   pending ──farmer──▶ accepted ──farmer──▶ delivered ──buyer──▶ completed
//
// Buyer and farmer cancellations require admin approval.
// Status rules, stock reservation and notifications are enforced by database
// triggers; this service only sends the requested change.

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { getCropImageUrl } from '../utils/cropImages';

export type AgreementStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export type AgreementRole = 'farmer' | 'buyer';

export const PAYMENT_TERMS = ['cash_on_delivery', 'bank_transfer', 'advance_50'] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];

export const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = {
  cash_on_delivery: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  advance_50: '50% advance',
};

export interface AgreementParty {
  id: string;
  name: string;
  avatarUrl?: string;
  district?: string;
  phone?: string;
}

export interface Agreement {
  id: string;
  listingId: string;
  harvestId?: string;
  status: AgreementStatus;
  cropName: string;
  listingTitle: string;
  imageUrl: string;
  quantity: number;
  unit: string;
  startDate: string;
  endDate: string;
  deliveryDate: string;
  deliveryLocation?: string;
  paymentTerms?: PaymentTerms;
  buyerNote?: string;
  farmerNote?: string;
  buyer: AgreementParty;
  farmer: AgreementParty;
  cancellationPending: boolean;
  cancellation?: { status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; reason: string; admin_notes?: string };
  cancelledBy?: string;
  createdAt: string;
  acceptedAt?: string;
  deliveredAt?: string;
  completedAt?: string;
  cancelledAt?: string;
}

export interface AgreementRequestInput {
  listingId: string;
  quantity: number;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  /** YYYY-MM-DD */
  deliveryDate: string;
  deliveryLocation?: string;
  paymentTerms?: PaymentTerms;
  note?: string;
}

type Result<T = undefined> = { success: true; data: T } | { success: false; error: string };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AGREEMENT_STATUSES: AgreementStatus[] = [
  'pending',
  'accepted',
  'rejected',
  'delivered',
  'completed',
  'cancelled',
];

const PARTY_FIELDS = 'id, full_name, avatar_url, district, phone, farm_name';

const AGREEMENT_SELECT = `
  id,
  listing_id,
  agreement_cancellation_pending,
  harvest_id,
  buyer_id,
  farmer_id,
  crop_required,
  quantity,
  unit,
  agreement_start_date,
  agreement_end_date,
  delivery_date,
  delivery_location,
  payment_terms,
  buyer_note,
  farmer_note,
  status,
  cancelled_by,
  created_at,
  accepted_at,
  delivered_at,
  completed_at,
  cancelled_at,
  buyer:profiles!contracts_buyer_id_fkey(${PARTY_FIELDS}),
  farmer:profiles!contracts_farmer_id_fkey(${PARTY_FIELDS}),
  listing:harvest_listings!contracts_listing_id_fkey(
    id,
    title,
    images,
    harvests(cover_image_url)
  )
`;

function one<T>(value: T | T[] | null | undefined): T | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

function mapParty(row: any, fallbackId: string, fallbackName: string, useFarmName: boolean): AgreementParty {
  const name =
    (useFarmName && row?.farm_name?.trim()) || row?.full_name?.trim() || fallbackName;
  return {
    id: row?.id ?? fallbackId,
    name,
    avatarUrl: row?.avatar_url || undefined,
    district: row?.district?.trim() || undefined,
    phone: row?.phone?.trim() || undefined,
  };
}

function mapRow(row: any): Agreement {
  const listing = one(row.listing) as any;
  const harvest = one(listing?.harvests) as any;
  const listingImage =
    Array.isArray(listing?.images) && typeof listing.images[0] === 'string'
      ? listing.images[0]
      : undefined;
  const cropName = row.crop_required || listing?.title || 'Produce';
  const quantity = Number(row.quantity) || 0;
  const status = (AGREEMENT_STATUSES as string[]).includes(row.status)
    ? (row.status as AgreementStatus)
    : 'pending';
  const paymentTerms = (PAYMENT_TERMS as readonly string[]).includes(row.payment_terms)
    ? (row.payment_terms as PaymentTerms)
    : undefined;
  const deliveryDate = row.delivery_date;

  return {
    id: row.id,
    listingId: row.listing_id,
    harvestId: row.harvest_id || undefined,
    status,
    cropName,
    listingTitle: listing?.title || cropName,
    imageUrl: getCropImageUrl(cropName, listingImage || harvest?.cover_image_url),
    quantity,
    unit: row.unit || 'kg',
    startDate: row.agreement_start_date || row.created_at?.slice(0, 10) || deliveryDate,
    endDate: row.agreement_end_date || deliveryDate,
    deliveryDate,
    deliveryLocation: row.delivery_location || undefined,
    paymentTerms,
    buyerNote: row.buyer_note || undefined,
    farmerNote: row.farmer_note || undefined,
    buyer: mapParty(one(row.buyer), row.buyer_id, 'Buyer', false),
    farmer: mapParty(one(row.farmer), row.farmer_id, 'Farmer', true),
    cancellationPending: !!row.agreement_cancellation_pending,
    cancellation: row.cancellations?.[0],
    cancelledBy: row.cancelled_by || undefined,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at || undefined,
    deliveredAt: row.delivered_at || undefined,
    completedAt: row.completed_at || undefined,
    cancelledAt: row.cancelled_at || undefined,
  };
}

/** Trigger messages are already written for people; only tidy up generic errors. */
function friendlyError(error: { message?: string; code?: string } | null | undefined): string {
  const msg = error?.message || 'Something went wrong. Please try again.';
  if (error?.code === 'PGRST116') return 'This agreement could not be found. Pull to refresh.';
  if (
    error?.code === 'PGRST204' ||
    error?.code === '42703' ||
    /listing_id|delivery_location|payment_terms|agreement_start_date|agreement_end_date/i.test(msg) && /column|schema cache/i.test(msg)
  ) {
    return 'Agreement requests are not enabled on the server yet. Apply the latest Supabase agreement migrations, then retry.';
  }
  if (error?.code === '42501' && /row-level security/i.test(msg)) {
    return 'You do not have permission to change this agreement.';
  }
  if (/Failed to fetch|Network request failed/i.test(msg)) {
    return 'No connection. Check your internet and try again.';
  }
  return msg;
}

/** Local YYYY-MM-DD for a Date, without timezone shifts. */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatAgreementDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatAmount(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

class AgreementsService {
  private async listFor(column: 'farmer_id' | 'buyer_id', userId: string): Promise<Agreement[]> {
    if (!userId || !UUID_REGEX.test(userId)) return [];
    const { data, error } = await supabase
      .from('contracts')
      .select(AGREEMENT_SELECT + ',cancellations:agreement_cancellations(status,reason,admin_notes,created_at)')
      .order('created_at', { referencedTable: 'cancellations', ascending: false })
      .limit(1, { referencedTable: 'cancellations' })
      .eq(column, userId)
      .not('listing_id', 'is', null)
      .in('status', AGREEMENT_STATUSES)
      .order('created_at', { ascending: false });
    if (error) throw new Error(friendlyError(error));
    return (data ?? []).map(mapRow);
  }

  getFarmerAgreements(farmerId: string): Promise<Agreement[]> {
    return this.listFor('farmer_id', farmerId);
  }

  getBuyerAgreements(buyerId: string): Promise<Agreement[]> {
    return this.listFor('buyer_id', buyerId);
  }

  /** Buyer sends a request against a live listing. Farmer, crop and unit come from the listing. */
  async requestAgreement(buyerId: string, input: AgreementRequestInput): Promise<Result<Agreement>> {
    if (!UUID_REGEX.test(buyerId)) {
      return { success: false, error: 'Please sign in as a buyer to request an agreement.' };
    }
    try {
      const { data, error } = await supabase
        .from('contracts')
        .insert({
          buyer_id: buyerId,
          listing_id: input.listingId,
          // Filled from the listing by the database trigger; sent to satisfy NOT NULL.
          crop_required: 'pending',
          farming_type: 'any',
          unit: 'kg',
          quantity: input.quantity,
          price_agreed: null,
          agreement_start_date: input.startDate,
          agreement_end_date: input.endDate,
          delivery_date: input.deliveryDate,
          delivery_location: input.deliveryLocation?.trim() || null,
          payment_terms: input.paymentTerms ?? null,
          buyer_note: input.note?.trim() || null,
          status: 'pending',
        })
        .select(AGREEMENT_SELECT)
        .single();
      if (error) return { success: false, error: friendlyError(error) };
      if (!data) return { success: false, error: 'The server did not confirm the agreement request. Please try again.' };
      return { success: true, data: mapRow(data) };
    } catch (error) {
      console.warn('[AgreementsService] Agreement request failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.',
      };
    }
  }

  private async setStatus(
    id: string,
    status: AgreementStatus,
    extra: Record<string, unknown> = {}
  ): Promise<Result<Agreement>> {
    const { data, error } = await supabase
      .from('contracts')
      .update({ status, ...extra })
      .eq('id', id)
      .select(AGREEMENT_SELECT)
      .single();
    if (error) return { success: false, error: friendlyError(error) };
    return { success: true, data: mapRow(data) };
  }

  /** Farmer accepts; the database reserves the quantity from the listing's stock. */
  acceptAgreement(id: string, note?: string) {
    return this.setStatus(id, 'accepted', { farmer_note: note?.trim() || null });
  }

  rejectAgreement(id: string, reason: string) {
    return this.setStatus(id, 'rejected', { farmer_note: reason.trim() || null });
  }

  markDelivered(id: string) {
    return this.setStatus(id, 'delivered');
  }

  confirmCompleted(id: string) {
    return this.setStatus(id, 'completed');
  }

  async requestCancellation(id: string, reason: string) {
    const { error } = await supabase.rpc('request_agreement_cancellation', {
      p_contract_id: id, p_reason: reason.trim(),
    });
    if (error) throw new Error(error.message);
  }

  subscribeToAgreements(
    onChange: () => void,
    filter: { farmerId?: string; buyerId?: string }
  ): () => void {
    const column = filter.farmerId ? 'farmer_id' : 'buyer_id';
    const value = filter.farmerId ?? filter.buyerId;
    if (!value || !UUID_REGEX.test(value)) return () => {};

    const channel = supabase
      .channel(uniqueChannelName(`agreements-${column}-${value}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'contracts', filter: `${column}=eq.${value}` },
        () => onChange()
      );
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }
}

export const agreementsService = new AgreementsService();
