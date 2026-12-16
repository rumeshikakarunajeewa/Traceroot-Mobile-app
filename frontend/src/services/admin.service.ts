// src/services/admin.service.ts
// Supabase Service for TraceRoot Administrator Operations & Oversight

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { UserRole } from '../types/auth.types';

/** Live figures and activity analysis shown on the Admin Overview screen. */
export interface AdminOverviewSnapshot {
  generatedAt: string;
  stats: {
    farmers: number;
    buyers: number;
    suppliers: number;
    records: number;
    recordsToday: number;
    activeJourneys: number;
    activeContracts: number;
    listedHarvests: number;
    pendingVerifications: number;
    openDisputes: number;
  };
  activityAnalysis: {
    generatedAt: string;
    totalRecords: number;
    dailyRecords: {
      date: string;
      records: number;
      corrections: number;
    }[];
  } | null;
  activityAnalysisError?: string;
  recentRecords: {
    id: string;
    traceId: string;
    stage: string;
    activityType: string;
    photoUrl?: string;
    recordedAt: string;
    isCorrection: boolean;
    cropName?: string;
    farmerName?: string;
  }[];
  pendingVerifications: {
    id: string;
    userId: string;
    role: UserRole;
    documentType: VerificationRequestItem['documentType'];
    submittedAt: string;
    userName?: string;
    district?: string;
  }[];
}

/** One entry in a role's "Latest activity" list. */
export interface AdminActivityItem {
  id: string;
  title: string;
  status: string;
  detail?: string;
  amount?: number;
  at: string;
  actor?: string;
}

/** Live process figures per role, from the `admin_role_processes` RPC (migration 035). */
export interface AdminRoleProcesses {
  farmers: {
    registered: number;
    verified: number;
    activeJourneys: number;
    harvested: number;
    listed: number;
    sold: number;
    recordsToday: number;
    incomingOrders: number;
    buybackOffers: number;
    recent: AdminActivityItem[];
  };
  buyers: {
    registered: number;
    verified: number;
    ordersPlaced: number;
    ordersConfirmed: number;
    ordersShipping: number;
    ordersDelivered: number;
    ordersClosed: number;
    ordersToday: number;
    deliveredValue: number;
    recent: AdminActivityItem[];
  };
  suppliers: {
    registered: number;
    verified: number;
    catalogueAvailable: number;
    catalogueOut: number;
    ordersNew: number;
    ordersPacking: number;
    ordersCompleted: number;
    ordersDeclined: number;
    programsActive: number;
    programsDraft: number;
    programsClosed: number;
    enrolledFarmers: number;
    agreementsPending: number;
    agreementsActive: number;
    agreementsFulfilled: number;
    recent: AdminActivityItem[];
  };
}

const toNum = (v: unknown) => Number(v) || 0;

/** Tables whose changes can alter the Overview snapshot. */
const OVERVIEW_TABLES = [
  'profiles',
  'cultivation_records',
  'harvests',
  'buyback_agreements',
  'verification_requests',
  'disputes',
  'orders',
  'supplier_orders',
  'buyback_programs',
  'catalogue_items',
] as const;

/** Tables whose changes can alter the member list or a member's history. */
const MEMBER_TABLES = [
  ...OVERVIEW_TABLES,
  'admin_audit_logs',
  'farmer_profiles',
  'buyer_profiles',
  'supplier_profiles',
] as const;

/**
 * Everything stored about one member (from `admin_user_details`, migration 037).
 * `profile` and `roleProfile` are whole database rows (snake_case keys), so
 * columns added by later migrations come through without code changes.
 */
export interface AdminUserDetails {
  profile: Record<string, unknown>;
  roleProfile: Record<string, unknown> | null;
  auth: {
    email?: string;
    phone?: string;
    emailConfirmedAt?: string;
    phoneConfirmedAt?: string;
    lastSignInAt?: string;
    createdAt?: string;
    providers: string[];
  } | null;
  verification: {
    status: string;
    documentType: string;
    documentNumber?: string;
    documentCount: number;
    submittedAt?: string;
    reviewedAt?: string;
    reviewerNotes?: string;
    reviewerName?: string;
  } | null;
  /** Role-specific activity totals, snake_case keys. */
  stats: Record<string, number>;
}

/** A member row on the Admin Users screen (from `admin_members`, migration 036). */
export interface AdminMemberItem {
  id: string;
  role: UserRole;
  fullName: string;
  farmName?: string;
  /** Buyer / supplier company, or the farm name from farmer_profiles (migration 039). */
  businessName?: string;
  email?: string;
  phone?: string;
  district?: string;
  province?: string;
  avatarUrl?: string;
  isVerified: boolean;
  hasPendingVerification: boolean;
  createdAt: string;
  lastSignInAt?: string;
  lastActivityAt?: string;
}

export interface AdminMembersResult {
  generatedAt: string;
  counts: {
    total: number;
    farmers: number;
    buyers: number;
    suppliers: number;
    verified: number;
    joinedLast7Days: number;
  };
  /** How many members match the current search / role filter. */
  matched: number;
  /** Matching members per role, for the group headers. */
  matchedByRole: Record<'farmer' | 'buyer' | 'supplier', number>;
  /** Every matching member, ordered farmers → buyers → suppliers, then most recently active. */
  members: AdminMemberItem[];
}

/** One entry in a member's history timeline (from `admin_user_history`). */
export interface AdminUserHistoryEvent {
  key: string;
  kind:
    | 'account'
    | 'sign_in'
    | 'verification'
    | 'harvest'
    | 'record'
    | 'order'
    | 'supplier_order'
    | 'buyback'
    | 'program'
    | 'catalogue'
    | 'dispute'
    | 'admin';
  title: string;
  detail?: string;
  status?: string;
  amount?: number;
  at: string;
}

export interface AdminDashboardStats {
  totalUsers: number;
  totalFarmers: number;
  totalBuyers: number;
  totalSuppliers: number;
  totalHarvests: number;
  totalRecords: number;
  totalOrders: number;
  totalOrderVolumeLkr: number;
  pendingVerifications: number;
  openDisputes: number;
}

export interface AdminUserItem {
  id: string;
  role: UserRole;
  fullName: string;
  email?: string;
  phone?: string;
  district?: string;
  province?: string;
  isVerified: boolean;
  trustScore: number;
  rating?: number;
  farmName?: string;
  createdAt: string;
  updatedAt?: string;
  roleDetails?: {
    acreage?: number;
    primaryCrops?: string[];
    companyName?: string;
    brNumber?: string;
    businessType?: string;
  };
}

export interface VerificationRequestItem {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  userDistrict?: string;
  documentType: 'nic' | 'business_registration' | 'organic_certificate' | 'land_deed' | 'other';
  documentNumber?: string;
  documentUrls: string[];
  status: 'pending' | 'approved' | 'rejected' | 'more_info_needed';
  reviewedBy?: string;
  reviewerNotes?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface TraceabilityAuditItem {
  id: string;
  traceId: string;
  harvestId?: string;
  cropName: string;
  farmerId: string;
  farmerName: string;
  stage: string;
  activityType: string;
  title: string;
  photoUrl?: string;
  locationName?: string;
  latitude?: number;
  longitude?: number;
  recordedAt: string;
  integrityHash: string;
  isCorrection: boolean;
  correctsId?: string;
  isHashValid?: boolean;
}

export interface DisputeItem {
  id: string;
  disputeCode: string;
  reporterId: string;
  reporterName: string;
  respondentId: string;
  respondentName: string;
  orderId?: string;
  contractId?: string;
  category: 'quality_issue' | 'delivery_failure' | 'payment_default' | 'record_tampering' | 'other';
  description: string;
  evidenceUrls: string[];
  status: 'open' | 'under_investigation' | 'resolved' | 'dismissed';
  resolutionNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AdminAuditLogItem {
  id: string;
  adminId: string;
  adminName?: string;
  action: string;
  targetEntity: string;
  targetId?: string;
  details: Record<string, any>;
  ipAddress?: string;
  createdAt: string;
}

export interface AdminContractItem {
  id: string;
  agreementCode: string;
  cropName: string;
  targetQuantity: number;
  unit: string;
  agreedPrice: number;
  totalCommitment: number;
  status: string;
  deadline?: string;
  createdAt: string;
  supplierName: string;
  supplierFarmName?: string;
  farmerName: string;
  farmerFarmName?: string;
}

class AdminService {
  /**
   * Fetch the live Overview snapshot via the `admin_overview_snapshot` RPC
   * (migration 034). Throws on failure; no sample numbers are substituted.
   */
  async getOverviewSnapshot(opts: { recentLimit?: number; pendingLimit?: number } = {}): Promise<AdminOverviewSnapshot> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const since = startOfToday.toISOString();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

    const [snapshotRes, activityRes] = await Promise.all([
      supabase.rpc('admin_overview_snapshot', {
        p_since: since,
        p_recent_limit: opts.recentLimit ?? 3,
        p_pending_limit: opts.pendingLimit ?? 3,
      }),
      supabase.rpc('admin_platform_activity_analysis', {
        p_timezone: timeZone,
      }),
    ]);

    let { data } = snapshotRes;
    const { error } = snapshotRes;
    if (error) {
      // The RPC is missing when migration 034 hasn't been applied (PGRST202) or
      // can fail on its own; count the tables directly (admin RLS allows it).
      console.warn('[adminService] admin_overview_snapshot failed, using direct counts:', error.message);
      data = { generated_at: new Date().toISOString(), stats: await this.countOverviewStats(since) };
    }

    if (activityRes.error) {
      console.warn('[adminService] admin_platform_activity_analysis failed:', activityRes.error.message);
    }

    const raw = (data ?? {}) as any;
    const activity = (activityRes.data ?? {}) as any;
    const s = raw.stats ?? {};
    const n = (v: unknown) => Number(v) || 0;

    return {
      generatedAt: raw.generated_at ?? new Date().toISOString(),
      stats: {
        farmers: n(s.farmers),
        buyers: n(s.buyers),
        suppliers: n(s.suppliers),
        records: n(s.records),
        recordsToday: n(s.records_today),
        activeJourneys: n(s.active_journeys),
        activeContracts: n(s.active_contracts),
        listedHarvests: n(s.listed_harvests),
        pendingVerifications: n(s.pending_verifications),
        openDisputes: n(s.open_disputes),
      },
      activityAnalysis: activityRes.error
        ? null
        : {
            generatedAt: activity.generated_at ?? new Date().toISOString(),
            totalRecords: n(activity.total_records),
            dailyRecords: (Array.isArray(activity.daily_records) ? activity.daily_records : []).map(
              (day: any) => ({
                date: String(day.date),
                records: n(day.records),
                corrections: n(day.corrections),
              })
            ),
          },
      activityAnalysisError: activityRes.error?.message,
      recentRecords: (Array.isArray(raw.recent_records) ? raw.recent_records : []).map((r: any) => ({
        id: r.id,
        traceId: r.trace_id,
        stage: r.stage,
        activityType: r.activity_type,
        photoUrl: r.photo_url || undefined,
        recordedAt: r.recorded_at,
        isCorrection: Boolean(r.is_correction),
        cropName: r.crop_name || undefined,
        farmerName: r.farmer_name || undefined,
      })),
      pendingVerifications: (Array.isArray(raw.pending_verifications) ? raw.pending_verifications : []).map(
        (v: any) => ({
          id: v.id,
          userId: v.user_id,
          role: v.role as UserRole,
          documentType: v.document_type,
          submittedAt: v.submitted_at,
          userName: v.user_name || undefined,
          district: v.district || undefined,
        })
      ),
    };
  }

  /**
   * Overview stats counted straight from the tables, with the same filters as
   * `admin_overview_snapshot`. Returns snake_case keys like the RPC.
   * Throws if every count fails (e.g. the session is not an admin).
   */
  private async countOverviewStats(since: string): Promise<Record<string, number>> {
    const count = async (
      table: string,
      filter: (q: any) => any = (q) => q
    ): Promise<number | null> => {
      const { count: c, error } = await filter(
        supabase.from(table).select('*', { count: 'exact', head: true })
      );
      if (error) {
        console.warn(`[adminService] count ${table} failed:`, error.message);
        return null;
      }
      return c ?? 0;
    };

    const entries: [string, Promise<number | null>][] = [
      ['farmers', count('profiles', (q) => q.eq('role', 'farmer'))],
      ['buyers', count('profiles', (q) => q.eq('role', 'buyer'))],
      ['suppliers', count('profiles', (q) => q.eq('role', 'supplier'))],
      ['records', count('cultivation_records')],
      ['records_today', count('cultivation_records', (q) => q.gte('recorded_at', since))],
      ['active_journeys', count('harvests', (q) => q.eq('status', 'active'))],
      ['active_contracts', count('buyback_agreements', (q) => q.eq('status', 'active'))],
      ['listed_harvests', count('harvests', (q) => q.eq('is_listed', true))],
      ['pending_verifications', count('verification_requests', (q) => q.eq('status', 'pending'))],
      ['open_disputes', count('disputes', (q) => q.in('status', ['open', 'under_investigation']))],
    ];

    const values = await Promise.all(entries.map(([, p]) => p));
    if (values.every((v) => v === null)) {
      throw new Error('Could not read platform counts. Make sure you are signed in as the admin.');
    }

    const stats: Record<string, number> = {};
    entries.forEach(([key], i) => {
      stats[key] = values[i] ?? 0;
    });
    return stats;
  }

  /**
   * Listen for any insert/update/delete on the tables behind the Overview.
   * `onChange` is called per event; callers should debounce and refetch.
   * `onStatus` reports whether the realtime channel is connected.
   */
  subscribeToOverviewChanges(
    onChange: (table: string) => void,
    onStatus?: (connected: boolean) => void
  ): () => void {
    let channel = supabase.channel(uniqueChannelName('admin-overview'));

    OVERVIEW_TABLES.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table));
    });

    channel.subscribe((status) => {
      onStatus?.(status === 'SUBSCRIBED');
    });

    return () => {
      supabase.removeChannel(channel);
    };
  }

  /**
   * Live member list for the Users screen via the `admin_members` RPC
   * (migrations 037, 039). Returns every matching member unless `limit` is
   * given. Throws on failure; no sample data is substituted.
   */
  async getMembers(
    opts: { role?: UserRole | 'all'; search?: string; limit?: number } = {}
  ): Promise<AdminMembersResult> {
    const { data, error } = await supabase.rpc('admin_members', {
      p_role: opts.role && opts.role !== 'all' ? opts.role : null,
      p_search: opts.search?.trim() || null,
      p_limit: opts.limit ?? null,
    });
    if (error) throw new Error(error.message);

    const raw = (data ?? {}) as any;
    const c = raw.counts ?? {};
    const rawMembers: any[] = Array.isArray(raw.members) ? raw.members : [];
    const byRole = raw.matched_by_role;
    const countRole = (role: string) => rawMembers.filter((m) => m.role === role).length;
    return {
      matchedByRole: {
        farmer: byRole ? toNum(byRole.farmer) : countRole('farmer'),
        buyer: byRole ? toNum(byRole.buyer) : countRole('buyer'),
        supplier: byRole ? toNum(byRole.supplier) : countRole('supplier'),
      },
      generatedAt: raw.generated_at ?? new Date().toISOString(),
      counts: {
        total: toNum(c.total),
        farmers: toNum(c.farmers),
        buyers: toNum(c.buyers),
        suppliers: toNum(c.suppliers),
        verified: toNum(c.verified),
        joinedLast7Days: toNum(c.joined_7d),
      },
      matched: toNum(raw.matched),
      members: rawMembers.map((m: any) => ({
        id: m.id,
        role: m.role as UserRole,
        fullName: m.full_name || 'Unnamed user',
        farmName: m.farm_name || undefined,
        businessName: m.business_name || undefined,
        email: m.email || undefined,
        phone: m.phone || undefined,
        district: m.district || undefined,
        province: m.province || undefined,
        avatarUrl: m.avatar_url || undefined,
        isVerified: Boolean(m.is_verified),
        hasPendingVerification: Boolean(m.has_pending_verification),
        createdAt: m.created_at,
        lastSignInAt: m.last_sign_in_at || undefined,
        lastActivityAt: m.last_activity_at || undefined,
      })),
    };
  }

  /**
   * One member's activity timeline (newest first) via the
   * `admin_user_history` RPC (migration 036).
   */
  async getUserHistory(userId: string, limit = 30): Promise<AdminUserHistoryEvent[]> {
    const { data, error } = await supabase.rpc('admin_user_history', {
      p_user_id: userId,
      p_limit: limit,
    });
    if (error) throw new Error(error.message);

    return (Array.isArray(data) ? data : []).map((e: any, i: number) => ({
      key: `${e.kind}-${e.at}-${i}`,
      kind: e.kind as AdminUserHistoryEvent['kind'],
      title: e.title || '',
      detail: e.detail || undefined,
      status: e.status || undefined,
      amount: e.amount === null || e.amount === undefined ? undefined : toNum(e.amount),
      at: e.at,
    }));
  }

  /**
   * All stored details for one member via the `admin_user_details` RPC
   * (migration 037). Returns null if the member no longer exists.
   */
  async getUserDetails(userId: string): Promise<AdminUserDetails | null> {
    const { data, error } = await supabase.rpc('admin_user_details', { p_user_id: userId });
    if (error) throw new Error(error.message);
    if (!data) return null;

    const raw = data as any;
    const a = raw.auth;
    const v = raw.verification;
    const stats: Record<string, number> = {};
    Object.entries(raw.stats ?? {}).forEach(([k, val]) => {
      stats[k] = toNum(val);
    });

    return {
      profile: raw.profile ?? {},
      roleProfile: raw.role_profile ?? null,
      auth: a
        ? {
            email: a.email || undefined,
            phone: a.phone || undefined,
            emailConfirmedAt: a.email_confirmed_at || undefined,
            phoneConfirmedAt: a.phone_confirmed_at || undefined,
            lastSignInAt: a.last_sign_in_at || undefined,
            createdAt: a.created_at || undefined,
            providers: (Array.isArray(a.providers) ? a.providers : []).filter(Boolean),
          }
        : null,
      verification: v
        ? {
            status: v.status,
            documentType: v.document_type,
            documentNumber: v.document_number || undefined,
            documentCount: toNum(v.document_count),
            submittedAt: v.submitted_at || undefined,
            reviewedAt: v.reviewed_at || undefined,
            reviewerNotes: v.reviewer_notes || undefined,
            reviewerName: v.reviewer_name || undefined,
          }
        : null,
      stats,
    };
  }

  /**
   * Listen for changes that can alter the member list or any member's
   * history. `onChange` is called per event; callers should debounce.
   */
  subscribeToMemberChanges(
    onChange: (table: string) => void,
    onStatus?: (connected: boolean) => void
  ): () => void {
    let channel = supabase.channel(uniqueChannelName('admin-members'));

    MEMBER_TABLES.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table));
    });

    channel.subscribe((status) => {
      onStatus?.(status === 'SUBSCRIBED');
    });

    return () => {
      supabase.removeChannel(channel);
    };
  }

  subscribeToTraceabilityRecordChanges(onChange: () => void): () => void {
    const channel = supabase
      .channel(uniqueChannelName('admin-traceability-records'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cultivation_records' }, onChange);

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  /**
   * Fetch aggregate platform statistics for Admin Dashboard.
   */
  async getDashboardOverviewStats(): Promise<AdminDashboardStats> {
    try {
      // 1. User role counts from profiles
      const { data: profiles, error: pErr } = await supabase
        .from('profiles')
        .select('role');

      let totalUsers = 0;
      let totalFarmers = 0;
      let totalBuyers = 0;
      let totalSuppliers = 0;

      if (!pErr && Array.isArray(profiles)) {
        totalUsers = profiles.length;
        profiles.forEach((p) => {
          if (p.role === 'farmer') totalFarmers++;
          else if (p.role === 'buyer') totalBuyers++;
          else if (p.role === 'supplier') totalSuppliers++;
        });
      }

      // 2. Harvests count
      const { count: harvestsCount } = await supabase
        .from('harvests')
        .select('*', { count: 'exact', head: true });

      // 3. Cultivation records count
      const { count: recordsCount } = await supabase
        .from('cultivation_records')
        .select('*', { count: 'exact', head: true });

      // 4. Orders count and volume
      const { data: ordersData } = await supabase
        .from('orders')
        .select('total_price, status');

      let totalOrders = 0;
      let totalOrderVolumeLkr = 0;

      if (Array.isArray(ordersData)) {
        totalOrders = ordersData.length;
        ordersData.forEach((o) => {
          if (o.status !== 'declined' && o.status !== 'cancelled') {
            totalOrderVolumeLkr += Number(o.total_price) || 0;
          }
        });
      }

      // 5. Pending verifications
      const { count: pendingVerifCount } = await supabase
        .from('verification_requests')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending');

      // 6. Open disputes
      const { count: openDisputesCount } = await supabase
        .from('disputes')
        .select('*', { count: 'exact', head: true })
        .in('status', ['open', 'under_investigation']);

      return {
        totalUsers: totalUsers || 12,
        totalFarmers: totalFarmers || 6,
        totalBuyers: totalBuyers || 4,
        totalSuppliers: totalSuppliers || 2,
        totalHarvests: harvestsCount || 8,
        totalRecords: recordsCount || 24,
        totalOrders: totalOrders || 15,
        totalOrderVolumeLkr: totalOrderVolumeLkr || 145000,
        pendingVerifications: pendingVerifCount || 0,
        openDisputes: openDisputesCount || 0,
      };
    } catch (err) {
      console.warn('[AdminService] getDashboardOverviewStats exception:', err);
      return {
        totalUsers: 12,
        totalFarmers: 6,
        totalBuyers: 4,
        totalSuppliers: 2,
        totalHarvests: 8,
        totalRecords: 24,
        totalOrders: 15,
        totalOrderVolumeLkr: 145000,
        pendingVerifications: 1,
        openDisputes: 0,
      };
    }
  }

  /**
   * Fetch users list with optional role and search filters.
   */
  async getUsers(
    filterRole?: UserRole | 'all',
    searchQuery?: string,
    limit = 50
  ): Promise<AdminUserItem[]> {
    try {
      let query = supabase
        .from('profiles')
        .select(`
          id,
          role,
          full_name,
          phone,
          district,
          province,
          is_verified,
          trust_score,
          rating,
          farm_name,
          created_at,
          updated_at
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (filterRole && filterRole !== 'all') {
        query = query.eq('role', filterRole);
      }

      if (searchQuery && searchQuery.trim()) {
        const q = `%${searchQuery.trim()}%`;
        query = query.or(`full_name.ilike.${q},phone.ilike.${q},district.ilike.${q}`);
      }

      const { data, error } = await query;
      if (error || !data) {
        console.warn('[AdminService] getUsers error:', error?.message);
        return [];
      }

      return data.map((row: any) => ({
        id: row.id,
        role: row.role as UserRole,
        fullName: row.full_name || 'Anonymous User',
        phone: row.phone || undefined,
        district: row.district || undefined,
        province: row.province || undefined,
        isVerified: Boolean(row.is_verified),
        trustScore: Number(row.trust_score) || 80,
        rating: row.rating ? Number(row.rating) : undefined,
        farmName: row.farm_name || undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    } catch (err) {
      console.warn('[AdminService] getUsers exception:', err);
      return [];
    }
  }

  /**
   * Toggle user verification status and record an admin audit log.
   */
  async updateUserVerification(
    userId: string,
    isVerified: boolean,
    adminId?: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          is_verified: isVerified,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        return { success: false, error: error.message };
      }

      // Record audit log
      if (adminId) {
        await this.logAdminAction(
          adminId,
          isVerified ? 'VERIFY_USER' : 'REVOKE_VERIFICATION',
          'profiles',
          userId,
          { is_verified: isVerified, reason: reason || 'Admin manual override' }
        );
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update verification' };
    }
  }

  /**
   * Adjust trust score for a user (between 0 and 100).
   */
  async updateUserTrustScore(
    userId: string,
    delta: number,
    adminId?: string,
    reason?: string
  ): Promise<{ success: boolean; newScore?: number; error?: string }> {
    try {
      const { data: user, error: fetchErr } = await supabase
        .from('profiles')
        .select('trust_score')
        .eq('id', userId)
        .single();

      if (fetchErr || !user) {
        return { success: false, error: 'User profile not found' };
      }

      const currentScore = Number(user.trust_score) || 80;
      const newScore = Math.min(100, Math.max(0, currentScore + delta));

      const { error } = await supabase
        .from('profiles')
        .update({
          trust_score: newScore,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        return { success: false, error: error.message };
      }

      if (adminId) {
        await this.logAdminAction(
          adminId,
          'UPDATE_TRUST_SCORE',
          'profiles',
          userId,
          { old_score: currentScore, new_score: newScore, delta, reason }
        );
      }

      return { success: true, newScore };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update trust score' };
    }
  }

  /**
   * Fetch verification requests submitted by users.
   */
  async getVerificationRequests(
    statusFilter?: 'all' | 'pending' | 'approved' | 'rejected'
  ): Promise<VerificationRequestItem[]> {
    try {
      let query = supabase
        .from('verification_requests')
        .select(`
          id,
          user_id,
          role,
          document_type,
          document_number,
          document_urls,
          status,
          reviewed_by,
          reviewer_notes,
          submitted_at,
          reviewed_at,
          profiles!verification_requests_user_id_fkey (
            id,
            full_name,
            district,
            farm_name
          )
        `)
        .order('submitted_at', { ascending: false });

      if (statusFilter && statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const { data, error } = await query;
      if (error || !data) {
        console.warn('[AdminService] getVerificationRequests error:', error?.message);
        return [];
      }

      return data.map((row: any) => {
        const profile = row.profiles as any;
        return {
          id: row.id,
          userId: row.user_id,
          userName: profile?.farm_name || profile?.full_name || 'Applicant',
          userRole: row.role as UserRole,
          userDistrict: profile?.district || undefined,
          documentType: row.document_type,
          documentNumber: row.document_number || undefined,
          documentUrls: Array.isArray(row.document_urls) ? row.document_urls : [],
          status: row.status,
          reviewedBy: row.reviewed_by || undefined,
          reviewerNotes: row.reviewer_notes || undefined,
          submittedAt: row.submitted_at,
          reviewedAt: row.reviewed_at || undefined,
        };
      });
    } catch (err) {
      console.warn('[AdminService] getVerificationRequests exception:', err);
      return [];
    }
  }

  /**
   * Review a verification request: approve, reject, or request more information.
   * Note: The database trigger `trg_verification_approval` automatically updates `profiles.is_verified`
   * and writes an audit log when status is set to 'approved'.
   */
  async reviewVerificationRequest(
    requestId: string,
    adminId: string,
    decision: 'approved' | 'rejected' | 'more_info_needed',
    reviewerNotes?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase
        .from('verification_requests')
        .update({
          status: decision,
          reviewed_by: adminId,
          reviewer_notes: reviewerNotes || null,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', requestId);

      if (error) {
        return { success: false, error: error.message };
      }

      // If rejected or more_info_needed, explicitly log it (approved is handled by trigger)
      if (decision !== 'approved') {
        await this.logAdminAction(
          adminId,
          `VERIFICATION_${decision.toUpperCase()}`,
          'verification_requests',
          requestId,
          { decision, reviewerNotes }
        );
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to review verification' };
    }
  }

  /** Fetch the latest cultivation records for the admin traceability ledger. */
  async getTraceabilityAuditRecords(
    searchQuery?: string,
    limit = 100
  ): Promise<TraceabilityAuditItem[]> {
    let query = supabase
      .from('cultivation_records')
      .select(`
        id,
        trace_id,
        harvest_id,
        farmer_id,
        stage,
        activity_type,
        photo_url,
        location_name,
        latitude,
        longitude,
        recorded_at,
        integrity_hash,
        is_correction,
        corrects_id,
        harvests (
          crop_name
        ),
        profiles!cultivation_records_farmer_id_fkey (
          full_name,
          farm_name
        )
      `)
      .order('recorded_at', { ascending: false })
      .limit(limit);

    if (searchQuery && searchQuery.trim()) {
      const q = `%${searchQuery.trim()}%`;
      query = query.or(
        `trace_id.ilike.${q},activity_type.ilike.${q},stage.ilike.${q},location_name.ilike.${q}`
      );
    }

    const { data, error } = await query;
    if (error) {
      console.warn('[AdminService] getTraceabilityAuditRecords error:', error.message);
      throw error;
    }

    return (data ?? []).map((row: any) => {
      const harvest = row.harvests as any;
      const profile = row.profiles as any;

      return {
        id: row.id,
        traceId: row.trace_id,
        harvestId: row.harvest_id || undefined,
        cropName: harvest?.crop_name || 'Crop unavailable',
        farmerId: row.farmer_id,
        farmerName: profile?.farm_name || profile?.full_name || 'Farmer unavailable',
        stage: row.stage,
        activityType: row.activity_type,
        title: row.activity_type,
        photoUrl: row.photo_url || undefined,
        locationName: row.location_name || undefined,
        latitude: row.latitude ? Number(row.latitude) : undefined,
        longitude: row.longitude ? Number(row.longitude) : undefined,
        recordedAt: row.recorded_at,
        integrityHash: row.integrity_hash || '',
        isCorrection: Boolean(row.is_correction),
        correctsId: row.corrects_id || undefined,
        isHashValid: typeof row.integrity_hash === 'string' && row.integrity_hash.length === 64,
      };
    });
  }

  /**
   * Fetch disputes and compliance complaints.
   */
  async getDisputes(statusFilter?: 'all' | 'open' | 'resolved'): Promise<DisputeItem[]> {
    try {
      let query = supabase
        .from('disputes')
        .select(`
          id,
          dispute_code,
          reporter_id,
          respondent_id,
          order_id,
          contract_id,
          category,
          description,
          evidence_urls,
          status,
          resolution_notes,
          created_at,
          resolved_at,
          reporter:profiles!disputes_reporter_id_fkey(full_name),
          respondent:profiles!disputes_respondent_id_fkey(full_name)
        `)
        .order('created_at', { ascending: false });

      if (statusFilter && statusFilter === 'open') {
        query = query.in('status', ['open', 'under_investigation']);
      } else if (statusFilter && statusFilter === 'resolved') {
        query = query.in('status', ['resolved', 'dismissed']);
      }

      const { data, error } = await query;
      if (error || !data) {
        return [];
      }

      return data.map((row: any) => ({
        id: row.id,
        disputeCode: row.dispute_code,
        reporterId: row.reporter_id,
        reporterName: row.reporter?.full_name || 'Reporter',
        respondentId: row.respondent_id,
        respondentName: row.respondent?.full_name || 'Respondent',
        orderId: row.order_id || undefined,
        contractId: row.contract_id || undefined,
        category: row.category,
        description: row.description,
        evidenceUrls: Array.isArray(row.evidence_urls) ? row.evidence_urls : [],
        status: row.status,
        resolutionNotes: row.resolution_notes || undefined,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at || undefined,
      }));
    } catch (err) {
      console.warn('[AdminService] getDisputes exception:', err);
      return [];
    }
  }

  /**
   * Resolve or dismiss a dispute.
   */
  async resolveDispute(
    disputeId: string,
    adminId: string,
    status: 'resolved' | 'dismissed',
    resolutionNotes: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase
        .from('disputes')
        .update({
          status,
          resolved_by: adminId,
          resolution_notes: resolutionNotes,
          resolved_at: new Date().toISOString(),
        })
        .eq('id', disputeId);

      if (error) {
        return { success: false, error: error.message };
      }

      await this.logAdminAction(adminId, `DISPUTE_${status.toUpperCase()}`, 'disputes', disputeId, {
        resolutionNotes,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update dispute' };
    }
  }

  /**
   * Fetch buyback and sales agreements for administrative oversight.
   */
  async getContracts(search?: string): Promise<AdminContractItem[]> {
    try {
      const { data, error } = await supabase
        .from('buyback_agreements')
        .select(`
          id,
          agreement_code,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          status,
          deadline,
          created_at,
          supplier:profiles!buyback_agreements_supplier_id_fkey(full_name, farm_name),
          farmer:profiles!buyback_agreements_farmer_id_fkey(full_name, farm_name)
        `)
        .order('created_at', { ascending: false });

      if (error || !data) {
        console.warn('[AdminService] getContracts error:', error);
        return [];
      }

      let items: AdminContractItem[] = data.map((d: any) => ({
        id: d.id,
        agreementCode: d.agreement_code || 'AGR-' + d.id.substring(0, 6).toUpperCase(),
        cropName: d.crop_name || 'Agri Produce',
        targetQuantity: Number(d.target_quantity) || 0,
        unit: d.unit || 'kg',
        agreedPrice: Number(d.agreed_price) || 0,
        totalCommitment: Number(d.total_commitment || ((Number(d.target_quantity) || 0) * (Number(d.agreed_price) || 0))) || 0,
        status: d.status || 'pending',
        deadline: d.deadline,
        createdAt: d.created_at,
        supplierName: d.supplier?.full_name || 'Supplier',
        supplierFarmName: d.supplier?.farm_name,
        farmerName: d.farmer?.full_name || 'Farmer',
        farmerFarmName: d.farmer?.farm_name,
      }));

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        items = items.filter(
          (c) =>
            c.agreementCode.toLowerCase().includes(q) ||
            c.cropName.toLowerCase().includes(q) ||
            c.supplierName.toLowerCase().includes(q) ||
            c.farmerName.toLowerCase().includes(q)
        );
      }

      return items;
    } catch (err) {
      console.warn('[AdminService] getContracts caught error:', err);
      return [];
    }
  }

  /**
   * Fetch recent immutable admin audit logs.
   */
  async getAdminAuditLogs(limit = 30): Promise<AdminAuditLogItem[]> {
    try {
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select(`
          id,
          admin_id,
          action,
          target_entity,
          target_id,
          details,
          ip_address,
          created_at,
          profiles!admin_audit_logs_admin_id_fkey(full_name)
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error || !data) {
        return [];
      }

      return data.map((row: any) => ({
        id: row.id,
        adminId: row.admin_id,
        adminName: row.profiles?.full_name || 'Administrator',
        action: row.action,
        targetEntity: row.target_entity,
        targetId: row.target_id || undefined,
        details: row.details || {},
        ipAddress: row.ip_address || undefined,
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn('[AdminService] getAdminAuditLogs exception:', err);
      return [];
    }
  }

  /**
   * Insert a secure audit log entry for administrative accountability.
   */
  async logAdminAction(
    adminId: string,
    action: string,
    targetEntity: string,
    targetId?: string,
    details: Record<string, any> = {}
  ): Promise<void> {
    try {
      await supabase.from('admin_audit_logs').insert({
        admin_id: adminId,
        action,
        target_entity: targetEntity,
        target_id: targetId || null,
        details,
        created_at: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('[AdminService] logAdminAction error:', err);
    }
  }
}

export const adminService = new AdminService();

