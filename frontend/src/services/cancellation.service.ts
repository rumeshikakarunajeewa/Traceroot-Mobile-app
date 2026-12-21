// src/services/cancellation.service.ts
// Admin approval for project cancellations.

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';

export type CancellationTargetType = 'program' | 'application';
export type CancellationStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface CancellationRequest {
  id: string;
  requestCode: string;
  targetType: CancellationTargetType;
  programId?: string;
  applicationId?: string;
  requestedBy: string;
  requesterRole: 'farmer' | 'supplier';
  reason: string;
  status: CancellationStatus;
  adminNotes?: string;
  createdAt: string;
  reviewedAt?: string;
}

/** A request with the details the admin needs to decide (from `admin_cancellation_requests`). */
export interface AdminCancellationRequest {
  id: string;
  requestCode: string;
  targetType: CancellationTargetType | 'agreement';
  farmerName?: string;
  buyerName?: string;
  quantity?: number;
  deliveryDate?: string;
  programId?: string;
  applicationId?: string;
  status: CancellationStatus;
  reason: string;
  adminNotes?: string;
  createdAt: string;
  reviewedAt?: string;
  requesterRole: 'farmer' | 'supplier' | 'buyer';
  requesterName: string;
  reviewerName?: string;
  targetCode: string;
  targetStatus: string;
  cropName: string;
  supplierName?: string;
  unit?: string;
  price?: number;
}

const optNum = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

/** Turn "function not found" into an actionable message. */
function friendlyError(error: { message?: string; code?: string } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  if (error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? '')) {
    return 'Cancellation requests are not enabled on the server yet. Apply Supabase migrations 047 and 048, then retry.';
  }
  if (
    error.code === '23514' ||
    /cancellation_requests.*(check constraint|target_type)|check constraint.*target_type/i.test(error.message ?? '')
  ) {
    return 'The database is missing the farmer application cancellation update. Apply Supabase migrations 047 and 048, then retry.';
  }
  return error.message || fallback;
}

function mapRequest(row: any): CancellationRequest {
  return {
    id: row.id,
    requestCode: row.request_code,
    targetType: row.target_type,
    programId: row.program_id || undefined,
    applicationId: row.application_id || undefined,
    requestedBy: row.requested_by,
    requesterRole: row.requester_role,
    reason: row.reason,
    status: row.status,
    adminNotes: row.admin_notes || undefined,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at || undefined,
  };
}

class CancellationService {
  async requestCancellation(
    targetType: CancellationTargetType,
    targetId: string,
    reason: string,
    supplierRejection = false
  ): Promise<{ success: boolean; request?: CancellationRequest; error?: string }> {
    try {
      const { data, error } = supplierRejection
        ? await supabase.rpc('request_supplier_rejection', { p_target_id: targetId, p_reason: reason.trim() })
        : await supabase.rpc('request_buyback_cancellation', {
        p_target_type: targetType,
        p_target_id: targetId,
        p_reason: reason.trim(),
      });
      if (error) {
        return {
          success: false,
          error: friendlyError(error, 'Could not send the cancellation request. Please try again.'),
        };
      }
      if (!data) {
        return { success: false, error: 'The server did not confirm the cancellation request. Please try again.' };
      }
      return { success: true, request: mapRequest(data) };
    } catch (error) {
      console.warn('[CancellationService] Request submission failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.',
      };
    }
  }

  /** Withdraw your own pending request. */
  async withdrawRequest(requestId: string): Promise<{ success: boolean; error?: string }> {
    const { error } = await supabase.rpc('withdraw_cancellation_request', { p_request_id: requestId });
    if (error) return { success: false, error: friendlyError(error, 'Could not withdraw the request.') };
    return { success: true };
  }

  /**
   * Latest cancellation request per target.
   * Returns an empty map if the table is not available yet.
   */
  async getLatestRequests(
    targetType: CancellationTargetType,
    targetIds: string[]
  ): Promise<Record<string, CancellationRequest>> {
    const ids = targetIds.filter((id) => id && !id.startsWith('local-'));
    if (ids.length === 0) return {};
    const column = targetType === 'application' ? 'application_id' : 'program_id';
    const { data, error } = await supabase
      .from('cancellation_requests')
      .select('*')
      .eq('target_type', targetType).in(column, ids)
      .order('created_at', { ascending: false });
    if (error) {
      console.warn('[cancellationService] getLatestRequests failed:', error.message);
      return {};
    }
    const latest: Record<string, CancellationRequest> = {};
    (data ?? []).forEach((row: any) => {
      const key = row[column];
      if (key && !latest[key]) latest[key] = mapRequest(row);
    });
    return latest;
  }

  async hasProgramStarted(programId: string): Promise<boolean> {
    if (!programId || programId.startsWith('local-')) return false;
    const { data, error } = await supabase.rpc('buyback_program_has_started', { p_program_id: programId });
    if (!error) return Boolean(data);
    const { count } = await supabase
      .from('buyback_project_applications')
      .select('id', { count: 'exact', head: true })
      .eq('program_id', programId).neq('status', 'rejected');
    return (count ?? 0) > 0;
  }

  /** Realtime changes on cancellation requests visible to the current user. */
  subscribe(onChange: () => void, onStatus?: (connected: boolean) => void): () => void {
    const channel = supabase
      .channel(uniqueChannelName('cancellation-requests'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cancellation_requests' }, () => onChange())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agreement_cancellations' }, () => onChange());
    channel.subscribe((status) => onStatus?.(status === 'SUBSCRIBED'));
    return () => {
      supabase.removeChannel(channel);
    };
  }

  // ── Admin ──────────────────────────────────────────────────────

  async adminListRequests(status?: CancellationStatus): Promise<AdminCancellationRequest[]> {
    let query = supabase.from('agreement_cancellations').select(`
      id, contract_id, requested_by, status, reason, created_at, reviewed_at, admin_notes,
      reviewer:profiles!agreement_cancellations_reviewed_by_fkey(full_name),
      contract:contracts!agreement_cancellations_contract_id_fkey(
        farmer_id, status, crop_required, quantity, unit, delivery_date,
        buyer:profiles!contracts_buyer_id_fkey(full_name),
        farmer:profiles!contracts_farmer_id_fkey(full_name, farm_name)
      )
    `);
    if (status) query = query.eq('status', status);
    const [{ data, error }, agreements] = await Promise.all([
      supabase.rpc('admin_cancellation_requests', { p_status: status ?? null }),
      query,
    ]);
    if (agreements.error) throw new Error(agreements.error.message);
    if (error) throw new Error(friendlyError(error, 'Could not load cancellation requests.'));
    const projects: AdminCancellationRequest[] = (Array.isArray(data) ? data : [])
      .filter((r: any) => r.target_type === 'program' || r.target_type === 'application')
      .map((r: any) => ({
      id: r.id,
      requestCode: r.request_code,
      targetType: r.target_type,
      programId: r.program_id || undefined,
      applicationId: r.application_id || undefined,
      status: r.status,
      reason: r.reason,
      adminNotes: r.admin_notes || undefined,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at || undefined,
      requesterRole: r.requester_role,
      requesterName: r.requester_name || (r.requester_role === 'farmer' ? 'Farmer' : 'Supplier'),
      reviewerName: r.reviewer_name || undefined,
      targetCode: r.target_code || '—',
      targetStatus: r.target_status || '',
      cropName: r.crop_name || 'Crop',
      supplierName: r.supplier_name || 'Supplier',
      unit: r.unit || undefined,
      price: optNum(r.price),
    }));
    const requests: AdminCancellationRequest[] = (agreements.data ?? []).map((row: any) => {
      const fromFarmer = row.requested_by === row.contract.farmer_id;
      const buyerName = row.contract.buyer?.full_name || 'Buyer';
      const farmerName = row.contract.farmer?.full_name || row.contract.farmer?.farm_name || 'Farmer';
      return {
        id: row.id,
        requestCode: 'AC-' + row.id.slice(0, 8).toUpperCase(),
        targetType: 'agreement',
        targetCode: row.contract_id.slice(0, 8).toUpperCase(),
        targetStatus: row.contract.status,
        requesterRole: fromFarmer ? 'farmer' : 'buyer',
        requesterName: fromFarmer ? farmerName : buyerName,
        farmerName,
        buyerName,
        cropName: row.contract.crop_required,
        quantity: row.contract.quantity,
        unit: row.contract.unit,
        deliveryDate: row.contract.delivery_date,
        status: row.status,
        reason: row.reason,
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at,
        reviewerName: row.reviewer?.full_name,
        adminNotes: row.admin_notes,
      };
    });
    return [...projects, ...requests].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async adminReview(
    request: AdminCancellationRequest,
    decision: 'approve' | 'reject',
    notes?: string
  ): Promise<{ success: boolean; error?: string }> {
    const rpc = request.targetType === 'agreement' ? 'admin_review_agreement_cancellation' : 'admin_review_cancellation';
    const { error } = await supabase.rpc(rpc, {
      p_request_id: request.id,
      p_decision: decision,
      p_notes: notes?.trim() || null,
    });
    if (error) return { success: false, error: friendlyError(error, 'Could not record the decision.') };
    return { success: true };
  }

  /** Number of requests waiting for review (0 if unavailable). */
  async adminPendingCount(): Promise<number> {
    const [projects, agreements] = await Promise.all([
      supabase.from('cancellation_requests')
      .select('id', { count: 'exact', head: true })
      .in('target_type', ['program', 'application'])
      .eq('status', 'pending'),
      supabase.from('agreement_cancellations').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    return (projects.count ?? 0) + (agreements.count ?? 0);
  }
}

export const cancellationService = new CancellationService();
