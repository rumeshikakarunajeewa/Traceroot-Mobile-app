import { supabase } from '../lib/supabase';

/**
 * QR traceability codes need admin approval (supabase/migrations/057).
 * A farmer requests a code for a farming journey; the QR card and the public
 * /trace page only work while the latest request is 'approved'.
 */

export type TraceQrStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'revoked';

export interface TraceQrRequest {
  id: string;
  requestCode: string;
  harvestId: string;
  status: Exclude<TraceQrStatus, 'none'>;
  adminNotes?: string;
  createdAt: string;
  reviewedAt?: string;
}

function mapRow(row: any): TraceQrRequest {
  return {
    id: row.id,
    requestCode: row.request_code,
    harvestId: row.harvest_id,
    status: row.status,
    adminNotes: row.admin_notes || undefined,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at || undefined,
  };
}

export const traceQrService = {
  /** The farmer's latest QR request for this journey, or null. */
  async getLatestRequest(harvestId: string): Promise<TraceQrRequest | null> {
    const { data, error } = await supabase
      .from('trace_qr_requests')
      .select('id, request_code, harvest_id, status, admin_notes, created_at, reviewed_at')
      .eq('harvest_id', harvestId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapRow(data) : null;
  },

  /** Ask an admin to approve a QR code. Returns the open request if one exists. */
  async requestApproval(harvestId: string, traceUrl: string): Promise<TraceQrRequest> {
    const { data, error } = await supabase.rpc('request_trace_qr', {
      p_harvest_id: harvestId,
      p_trace_url: traceUrl,
    });
    if (error) throw new Error(error.message);
    return mapRow(data);
  },

  /** Public check used by the trace page and the QR scanner. */
  async getStatus(harvestId: string): Promise<TraceQrStatus> {
    const { data, error } = await supabase.rpc('trace_qr_status', { p_harvest_id: harvestId });
    if (error) throw new Error(error.message);
    return (data as TraceQrStatus) ?? 'none';
  },
};
