// src/services/contracts.service.ts
// Supabase Service for Supplier Buyback Agreements and Farmer Contracts

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { ActiveContractItem } from '../types/buyer.types';

export type BuybackProgramStatus = 'draft' | 'active' | 'closed';

export interface BuybackProgram {
  id: string;
  programCode: string;
  supplierId: string;
  cropName: string;
  buybackPrice: number;
  unit: string;
  expectedVolumeKg: number;
  maxFarmers: number;
  enrolledFarmers: number;
  reservedFarmers: number;
  includedInputs: string[];
  coverImageKey: string;
  coverImageUrl?: string;
  status: BuybackProgramStatus;
  notes?: string;
  createdAt: string;
  supplierName?: string;
  supplierCompany?: string;
  supplierDistrict?: string;
  supplierProvince?: string;
  supplierPhone?: string;
  supplierAvatar?: string;
}

export type BuybackProjectApplicationStatus = 'pending' | 'agreement_sent';

export interface BuybackProjectApplication {
  id: string;
  programId: string;
  supplierId: string;
  farmerId: string;
  farmerName?: string;
  farmerFarmName?: string;
  farmerDistrict?: string;
  farmerAvatar?: string;
  programCode?: string;
  cropName?: string;
  unit?: string;
  buybackPrice?: number;
  requestedQuantity: number;
  notes?: string;
  status: BuybackProjectApplicationStatus;
  agreementId?: string;
  createdAt: string;
}

export interface CreateBuybackProgramParams {
  supplierId: string;
  cropName: string;
  buybackPrice: number;
  unit?: string;
  expectedVolumeKg?: number;
  maxFarmers?: number;
  includedInputs?: string[];
  coverImageKey?: string;
  coverImageUrl?: string;
  status?: BuybackProgramStatus;
  notes?: string;
}

export interface UpdateBuybackProgramParams {
  cropName?: string;
  buybackPrice?: number;
  unit?: string;
  expectedVolumeKg?: number;
  maxFarmers?: number;
  includedInputs?: string[];
  coverImageKey?: string;
  coverImageUrl?: string;
  status?: BuybackProgramStatus;
  notes?: string;
}

export interface FarmerOption {
  id: string;
  fullName: string;
  farmName?: string;
  district?: string;
  avatarUrl?: string;
}

export type BuybackAgreementStatus =
  | 'pending'
  | 'active'
  | 'fulfilled'
  | 'rejected'
  | 'cancelled';

export type AgreementInitiatorRole = 'supplier' | 'buyer';

export interface BuybackAgreement {
  id: string;
  agreementCode: string;
  programId?: string;
  /**
   * Who offered the agreement to the farmer. For 'buyer' agreements the
   * supplier* fields below describe the buyer (the offering party).
   */
  initiatorRole: AgreementInitiatorRole;
  supplierId: string;
  supplierName: string;
  supplierCompany?: string;
  supplierDistrict?: string;
  supplierAvatar?: string;
  farmerId: string;
  farmerName: string;
  farmerAvatar?: string;
  farmerDistrict?: string;
  cropName: string;
  targetQuantity: number;
  unit: string;
  agreedPrice: number;
  totalCommitment: number;
  deadline?: string;
  status: BuybackAgreementStatus;
  notes?: string;
  createdAt: string;
}

export interface CreateBuybackAgreementParams {
  supplierId: string;
  farmerId: string;
  programId?: string;
  cropName: string;
  targetQuantity: number;
  unit?: string;
  agreedPrice: number;
  deadline?: string;
  notes?: string;
}

class ContractsService {
  async getActiveBuybackProjects(): Promise<BuybackProgram[]> {
    const { data, error } = await supabase
      .from('buyback_programs')
      .select(`
        *,
        supplier:profiles!supplier_id(
          full_name,
          phone,
          district,
          province,
          avatar_url,
          supplier_profiles(company_name, supplier_name, district, province)
        )
      `)
      .eq('status', 'active')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => {
      const supplier = Array.isArray(row.supplier) ? row.supplier[0] : row.supplier;
      const details = supplier?.supplier_profiles;
      const company = Array.isArray(details) ? details[0] : details;
      const companyName = company?.company_name?.trim();
      return {
        ...this.mapDbRowToProgram(row),
        supplierName:
          company?.supplier_name?.trim() ||
          supplier?.full_name?.trim() ||
          companyName ||
          'Supplier',
        supplierCompany: companyName || undefined,
        supplierDistrict: company?.district?.trim() || supplier?.district?.trim() || undefined,
        supplierProvince: company?.province?.trim() || supplier?.province?.trim() || undefined,
        supplierPhone: supplier?.phone?.trim() || undefined,
        supplierAvatar: supplier?.avatar_url || undefined,
      };
    });
  }

  async getFarmerBuybackProjectApplications(
    farmerId: string
  ): Promise<BuybackProjectApplication[]> {
    if (!this.isValidUuid(farmerId)) return [];

    const { data, error } = await supabase
      .from('buyback_project_applications')
      .select('id, program_id, supplier_id, farmer_id, requested_quantity, notes, status, agreement_id, created_at')
      .eq('farmer_id', farmerId)
      .order('created_at', { ascending: false });
    if (error) throw error;

    return (data ?? []).map((row) => this.mapDbRowToProjectApplication(row));
  }

  async applyToBuybackProject(params: {
    programId: string;
    farmerId: string;
    requestedQuantity: number;
    notes?: string;
  }): Promise<{ success: boolean; application?: BuybackProjectApplication; error?: string }> {
    try {
      if (!this.isValidUuid(params.programId) || !this.isValidUuid(params.farmerId)) {
        return { success: false, error: 'A valid project and farmer account are required.' };
      }
      if (!Number.isFinite(params.requestedQuantity) || params.requestedQuantity <= 0) {
        return { success: false, error: 'Requested quantity must be greater than zero.' };
      }
      if (params.notes && params.notes.trim().length > 400) {
        return { success: false, error: 'Notes must be 400 characters or fewer.' };
      }

      const { data, error } = await supabase
        .from('buyback_project_applications')
        .insert({
          program_id: params.programId,
          farmer_id: params.farmerId,
          requested_quantity: params.requestedQuantity,
          notes: params.notes?.trim() || null,
        })
        .select('id, program_id, supplier_id, farmer_id, requested_quantity, notes, status, agreement_id, created_at')
        .single();

      if (error || !data) {
        return {
          success: false,
          error: error?.message || 'Could not submit your project application.',
        };
      }

      return {
        success: true,
        application: this.mapDbRowToProjectApplication(data),
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Could not submit your project application.',
      };
    }
  }

  async getSupplierBuybackProjectApplications(
    supplierId: string
  ): Promise<BuybackProjectApplication[]> {
    if (!this.isValidUuid(supplierId)) return [];

    const { data, error } = await supabase
      .from('buyback_project_applications')
      .select(`
        id,
        program_id,
        supplier_id,
        farmer_id,
        requested_quantity,
        notes,
        status,
        agreement_id,
        created_at,
        farmer:profiles!buyback_project_applications_farmer_id_fkey(
          full_name,
          farm_name,
          district,
          province,
          avatar_url
        ),
        program:buyback_programs!buyback_project_applications_program_id_fkey(
          program_code,
          crop_name,
          unit,
          buyback_price
        )
      `)
      .eq('supplier_id', supplierId)
      .order('created_at', { ascending: false });
    if (error) throw error;

    return (data ?? []).map((row) => {
      const farmer = Array.isArray(row.farmer) ? row.farmer[0] : row.farmer;
      const program = Array.isArray(row.program) ? row.program[0] : row.program;
      return {
        ...this.mapDbRowToProjectApplication(row),
        farmerName: farmer?.full_name || 'Farmer',
        farmerFarmName: farmer?.farm_name || undefined,
        farmerDistrict: farmer?.district || farmer?.province || undefined,
        farmerAvatar: farmer?.avatar_url || undefined,
        programCode: program?.program_code || undefined,
        cropName: program?.crop_name || undefined,
        unit: program?.unit || undefined,
        buybackPrice: program?.buyback_price == null ? undefined : Number(program.buyback_price),
      };
    });
  }

  async markBuybackProjectApplicationAgreement(
    applicationId: string,
    agreementId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase.rpc('mark_buyback_project_application_agreement', {
        p_application_id: applicationId,
        p_agreement_id: agreementId,
      });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Could not update the project application.',
      };
    }
  }

  subscribeToProjectApplications(supplierId: string, onUpdate: () => void) {
    const channel = supabase
      .channel(uniqueChannelName(`buyback-project-applications-${supplierId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'buyback_project_applications' },
        () => onUpdate()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  async getSupplierPrograms(supplierId: string): Promise<BuybackProgram[]> {
    if (!supplierId) return [];

    const { data, error } = await supabase
      .from('buyback_programs')
      .select('*')
      .eq('supplier_id', supplierId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map((row) => this.mapDbRowToProgram(row));
  }

  /**
   * Create a new Buy-Back Program for a Supplier.
   */
  async createBuybackProgram(
    params: CreateBuybackProgramParams
  ): Promise<{ success: boolean; program?: BuybackProgram; error?: string }> {
    try {
      const {
        supplierId,
        cropName,
        buybackPrice,
        unit = 'kg',
        expectedVolumeKg = 0,
        maxFarmers = 10,
        includedInputs = ['Seeds'],
        coverImageKey = 'tomato',
        coverImageUrl,
        status = 'draft',
        notes,
      } = params;

      if (!supplierId) {
        return { success: false, error: 'Supplier ID is required' };
      }
      if (typeof cropName !== 'string' || !cropName.trim()) {
        return { success: false, error: 'Crop name is required' };
      }
      if (!Number.isFinite(buybackPrice) || buybackPrice <= 0) {
        return { success: false, error: 'Buy-back price must be greater than zero' };
      }
      if (!Number.isFinite(maxFarmers) || maxFarmers < 1) {
        return { success: false, error: 'At least one farmer slot is required.' };
      }
      if (!Number.isFinite(expectedVolumeKg) || expectedVolumeKg < 0) {
        return { success: false, error: 'Expected volume must be zero or greater.' };
      }

      const safeMaxFarmers = Math.max(1, Math.round(maxFarmers));
      const cleanInputs =
        includedInputs.length > 0 ? includedInputs.map((i) => i.trim()).filter(Boolean) : ['Seeds'];

      const { data, error } = await supabase
        .from('buyback_programs')
        .insert({
          supplier_id: supplierId,
          crop_name: cropName.trim(),
          buyback_price: buybackPrice,
          unit,
          expected_volume_kg: Math.max(0, expectedVolumeKg),
          max_farmers: safeMaxFarmers,
          included_inputs: cleanInputs,
          cover_image_key: coverImageKey,
          cover_image_url: coverImageUrl || null,
          status,
          notes: notes?.trim() || null,
        })
        .select()
        .single();

      if (error || !data) {
        return { success: false, error: error?.message || 'Failed to create program' };
      }

      const program = this.mapDbRowToProgram(data);
      return { success: true, program };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to create program' };
    }
  }

  /**
   * Update an existing Buy-Back Program (edit terms, publish draft, or close).
   */
  async updateBuybackProgram(
    programId: string,
    supplierId: string,
    updates: UpdateBuybackProgramParams
  ): Promise<{ success: boolean; program?: BuybackProgram; error?: string }> {
    try {
      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (updates.cropName !== undefined) payload.crop_name = updates.cropName.trim();
      if (updates.buybackPrice !== undefined) payload.buyback_price = updates.buybackPrice;
      if (updates.unit !== undefined) payload.unit = updates.unit;
      if (updates.expectedVolumeKg !== undefined) {
        payload.expected_volume_kg = Math.max(0, updates.expectedVolumeKg);
      }
      if (updates.maxFarmers !== undefined) {
        payload.max_farmers = Math.max(1, Math.round(updates.maxFarmers));
      }
      if (updates.includedInputs !== undefined) {
        payload.included_inputs = updates.includedInputs;
      }
      if (updates.coverImageKey !== undefined) payload.cover_image_key = updates.coverImageKey;
      if (updates.coverImageUrl !== undefined) payload.cover_image_url = updates.coverImageUrl || null;
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.notes !== undefined) payload.notes = updates.notes.trim() || null;

      const { data, error } = await supabase
        .from('buyback_programs')
        .update(payload)
        .eq('id', programId)
        .eq('supplier_id', supplierId)
        .select()
        .single();

      if (error || !data) {
        return { success: false, error: error?.message || 'Failed to update program' };
      }

      return { success: true, program: this.mapDbRowToProgram(data) };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update program' };
    }
  }

  /**
   * Delete a Buy-Back Program.
   */
  async deleteBuybackProgram(
    programId: string,
    supplierId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { data, error } = await supabase
        .from('buyback_programs')
        .delete()
        .eq('id', programId)
        .eq('supplier_id', supplierId)
        .select('id')
        .maybeSingle();
      if (error || !data) {
        return { success: false, error: error?.message || 'Program not found or not owned by this supplier.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to delete program' };
    }
  }

  /**
   * Subscribe to Realtime changes on `buyback_programs`.
   */
  subscribeToPrograms(userId: string, onUpdate: () => void) {
    const channel = supabase
      .channel(uniqueChannelName(`buyback-programs-${userId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'buyback_programs' },
        () => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  /**
   * Fetch registered Farmers so a supplier can search & pick any farmer in a dropdown.
   */
  async getAvailableFarmers(): Promise<FarmerOption[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, farm_name, district, province, avatar_url')
      .eq('role', 'farmer')
      .order('full_name', { ascending: true })
      .limit(200);

    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      fullName: row.full_name || row.farm_name || 'Registered Farmer',
      farmName: row.farm_name || undefined,
      district: row.district || row.province || undefined,
      avatarUrl: row.avatar_url || undefined,
    }));
  }

  /**
   * Fetch all buyback agreements belonging to a Supplier.
   */
  async getSupplierBuybacks(supplierId: string): Promise<BuybackAgreement[]> {
    if (!supplierId) return [];

    const { data, error } = await supabase
      .from('buyback_agreements')
      .select(`
          id,
          agreement_code,
          program_id,
          supplier_id,
          farmer_id,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          deadline,
          status,
          notes,
          created_at,
          profiles!buyback_agreements_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            province,
            avatar_url
          )
        `)
      .eq('supplier_id', supplierId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map((row) => this.mapDbRowToBuyback(row, 'farmer'));
  }

  private isValidUuid(value?: string): boolean {
    if (!value || typeof value !== 'string') return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value.trim()
    );
  }

  private async enrichSupplierMetadata(
    agreements: BuybackAgreement[]
  ): Promise<BuybackAgreement[]> {
    // Buyer-offered agreements have no supplier profile to enrich from
    const supplierIds = Array.from(
      new Set(
        agreements
          .filter((a) => a.initiatorRole !== 'buyer')
          .map((a) => a.supplierId)
          .filter((id) => this.isValidUuid(id))
      )
    );
    if (supplierIds.length === 0) return agreements;

    try {
      const { data, error } = await supabase
        .from('supplier_profiles')
        .select('id, supplier_name, company_name, district, province')
        .in('id', supplierIds);

      if (error || !Array.isArray(data) || data.length === 0) {
        return agreements;
      }

      const byId = new Map<string, any>();
      for (const row of data) {
        byId.set(row.id, row);
      }

      return agreements.map((item) => {
        const sp = byId.get(item.supplierId);
        if (!sp) return item;
        const companyName = sp.company_name?.trim();
        const supplierLabel =
          companyName || sp.supplier_name?.trim() || item.supplierName;
        const locationLabel =
          sp.district?.trim() || sp.province?.trim() || item.supplierDistrict;
        return {
          ...item,
          supplierName: supplierLabel,
          supplierCompany: companyName || item.supplierCompany,
          supplierDistrict: locationLabel,
        };
      });
    } catch {
      return agreements;
    }
  }

  /**
   * Fetch all buyback agreements belonging to a Farmer along with explicit error state.
   */
  async getFarmerBuybacksWithResult(
    farmerId: string
  ): Promise<{ agreements: BuybackAgreement[]; error: string | null }> {
    try {
      if (!farmerId || !this.isValidUuid(farmerId)) {
        return { agreements: [], error: null };
      }

      const { data, error } = await supabase
        .from('buyback_agreements')
        .select(`
          id,
          agreement_code,
          initiator_role,
          program_id,
          supplier_id,
          farmer_id,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          deadline,
          status,
          notes,
          created_at,
          profiles!buyback_agreements_supplier_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            province,
            avatar_url
          )
        `)
        .eq('farmer_id', farmerId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('[ContractsService] Error fetching farmer buybacks:', error.message);
        return {
          agreements: [],
          error: error.message || 'Unable to fetch buyback agreements.',
        };
      }

      if (!Array.isArray(data)) return { agreements: [], error: null };

      const mapped = data.map((row) => this.mapDbRowToBuyback(row, 'supplier'));
      const enriched = await this.enrichSupplierMetadata(mapped);
      return { agreements: enriched, error: null };
    } catch (err: any) {
      console.warn('[ContractsService] getFarmerBuybacksWithResult exception:', err);
      return {
        agreements: [],
        error: err?.message || 'Unable to load buyback agreements.',
      };
    }
  }

  /**
   * Fetch all buyback agreements belonging to a Farmer.
   */
  async getFarmerBuybacks(farmerId: string): Promise<BuybackAgreement[]> {
    const res = await this.getFarmerBuybacksWithResult(farmerId);
    return res.agreements;
  }

  /**
   * Fetch a single buyback agreement for an authenticated Farmer, enforcing ownership.
   */
  async getFarmerAgreementById(
    agreementId: string,
    farmerId: string
  ): Promise<{
    agreement?: BuybackAgreement;
    error?: string;
    unauthorized?: boolean;
    notFound?: boolean;
  }> {
    try {
      if (!this.isValidUuid(agreementId)) {
        return { notFound: true, error: 'Invalid buyback agreement identifier.' };
      }
      if (!this.isValidUuid(farmerId)) {
        return { unauthorized: true, error: 'Authentication required to view this agreement.' };
      }

      const { data, error } = await supabase
        .from('buyback_agreements')
        .select(`
          id,
          agreement_code,
          initiator_role,
          program_id,
          supplier_id,
          farmer_id,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          deadline,
          status,
          notes,
          created_at,
          profiles!buyback_agreements_supplier_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            province,
            avatar_url
          )
        `)
        .eq('id', agreementId)
        .maybeSingle();

      if (error) {
        return { error: error.message || 'Unable to verify buyback agreement.' };
      }

      if (!data) {
        return {
          notFound: true,
          error: 'This buyback agreement could not be found or is no longer available.',
        };
      }

      if (data.farmer_id !== farmerId) {
        return {
          unauthorized: true,
          error: 'You are not authorized to view this buyback agreement.',
        };
      }

      const mapped = this.mapDbRowToBuyback(data, 'supplier');
      const [enriched] = await this.enrichSupplierMetadata([mapped]);
      return { agreement: enriched };
    } catch (err: any) {
      return { error: err?.message || 'Unable to load buyback agreement.' };
    }
  }

  /**
   * Create a new buyback agreement from Supplier to Farmer.
   */
  async createBuybackAgreement(
    params: CreateBuybackAgreementParams
  ): Promise<{ success: boolean; agreement?: BuybackAgreement; error?: string }> {
    try {
      const {
        supplierId,
        farmerId,
        programId,
        cropName,
        targetQuantity,
        unit = 'kg',
        agreedPrice,
        deadline,
        notes,
      } = params;

      if (!supplierId || !farmerId) {
        return { success: false, error: 'Both parties are required to create an agreement.' };
      }
      if (typeof cropName !== 'string' || !cropName.trim()) {
        return { success: false, error: 'Crop name is required' };
      }
      if (
        !Number.isFinite(targetQuantity) ||
        !Number.isFinite(agreedPrice) ||
        targetQuantity <= 0 ||
        agreedPrice <= 0
      ) {
        return { success: false, error: 'Quantity and price must be greater than zero' };
      }
      if (supplierId === farmerId) {
        return { success: false, error: 'You cannot create an agreement with yourself.' };
      }

      const insertPayload: Record<string, any> = {
        supplier_id: supplierId,
        farmer_id: farmerId,
        crop_name: cropName.trim(),
        target_quantity: targetQuantity,
        unit,
        agreed_price: agreedPrice,
        deadline: deadline || null,
        status: 'pending',
        notes: notes?.trim() || null,
      };
      if (programId) insertPayload.program_id = programId;

      const { data, error } = await supabase
        .from('buyback_agreements')
        .insert(insertPayload)
        .select(`
          id,
          agreement_code,
          program_id,
          supplier_id,
          farmer_id,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          deadline,
          status,
          notes,
          created_at,
          profiles!buyback_agreements_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            province,
            avatar_url
          )
        `)
        .single();

      if (error || !data) {
        return { success: false, error: error?.message || 'Failed to create agreement' };
      }

      return {
        success: true,
        agreement: this.mapDbRowToBuyback(data, 'farmer'),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to create agreement' };
    }
  }

  /**
   * Supplier updates buyback agreement status (Mark Fulfilled or Cancel pending).
   * Activation ('pending' -> 'active') is reserved exclusively for the Farmer via respondToBuybackAgreement.
   */
  async updateBuybackStatus(
    agreementId: string,
    status: 'fulfilled' | 'cancelled'
  ): Promise<{ success: boolean; error?: string }> {
    try {
      if (status !== 'fulfilled' && status !== 'cancelled') {
        return {
          success: false,
          error: 'Only the partner farmer can accept and activate a buyback agreement.',
        };
      }

      const { data, error } = await supabase
        .from('buyback_agreements')
        .update({
          status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', agreementId)
        .select('id')
        .maybeSingle();

      if (error) {
        return { success: false, error: error.message };
      }

      if (!data) {
        return { success: false, error: 'Agreement was not found or could not be updated.' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update agreement' };
    }
  }

  /**
   * Farmer responds to a pending buyback agreement (Accept -> 'active', Reject -> 'rejected').
   * Once accepted ('active' or 'fulfilled'), rejecting is strictly blocked.
   */
  async respondToBuybackAgreement(
    agreementId: string,
    farmerId: string,
    decision: 'accept' | 'reject'
  ): Promise<{ success: boolean; status?: BuybackAgreementStatus; error?: string }> {
    try {
      if (!agreementId || !farmerId) {
        return { success: false, error: 'Agreement ID and Farmer ID are required.' };
      }

      const { data: current, error: fetchError } = await supabase
        .from('buyback_agreements')
        .select('id, farmer_id, status')
        .eq('id', agreementId)
        .single();

      if (fetchError || !current) {
        return { success: false, error: fetchError?.message || 'Agreement not found.' };
      }

      if (current.farmer_id !== farmerId) {
        return { success: false, error: 'You are not authorized to respond to this agreement.' };
      }

      if (current.status === 'active' || current.status === 'fulfilled') {
        return {
          success: false,
          error:
            decision === 'reject'
              ? 'This agreement has already been accepted and can no longer be rejected.'
              : 'This agreement is already accepted.',
        };
      }

      if (current.status !== 'pending') {
        return {
          success: false,
          error: 'Only pending agreements can be accepted or rejected.',
        };
      }

      const targetStatus: BuybackAgreementStatus = decision === 'accept' ? 'active' : 'rejected';

      const { data: updated, error: updateError } = await supabase
        .from('buyback_agreements')
        .update({
          status: targetStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', agreementId)
        .eq('farmer_id', farmerId)
        .eq('status', 'pending')
        .select('status')
        .maybeSingle();

      if (updateError || !updated) {
        return {
          success: false,
          error:
            updateError?.message ||
            'Agreement status changed before your response could be saved.',
        };
      }

      return { success: true, status: updated.status as BuybackAgreementStatus };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to respond to agreement.' };
    }
  }

  /**
   * Subscribe to Realtime changes on `buyback_agreements`.
   */
  subscribeToBuybacks(userId: string, onUpdate: () => void) {
    const channel = supabase
      .channel(uniqueChannelName(`buybacks-${userId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'buyback_agreements' },
        (payload) => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  /** Distinct crop names a farmer is growing or has listed, for quick selection. */
  async getFarmerCropNames(farmerId: string): Promise<string[]> {
    if (!this.isValidUuid(farmerId)) return [];
    const { data, error } = await supabase
      .from('harvests')
      .select('crop_name')
      .eq('farmer_id', farmerId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error || !data) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const row of data) {
      const name = (row.crop_name || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        names.push(name);
      }
    }
    return names;
  }

  /**
   * One agreement the buyer offered to a farmer, with the farmer's details.
   * Returns null if it does not exist or does not belong to this buyer.
   */
  async getBuyerAgreementById(
    agreementId: string,
    buyerId: string
  ): Promise<BuybackAgreement | null> {
    if (!this.isValidUuid(agreementId) || !buyerId) return null;
    const { data, error } = await supabase
      .from('buyback_agreements')
      .select(`
        id,
        agreement_code,
        initiator_role,
        program_id,
        supplier_id,
        farmer_id,
        crop_name,
        target_quantity,
        unit,
        agreed_price,
        total_commitment,
        deadline,
        status,
        notes,
        created_at,
        profiles!buyback_agreements_farmer_id_fkey (
          id,
          full_name,
          farm_name,
          district,
          province,
          avatar_url
        )
      `)
      .eq('id', agreementId)
      .eq('supplier_id', buyerId)
      .maybeSingle();
    if (error) throw error;
    return data ? this.mapDbRowToBuyback(data, 'farmer') : null;
  }

  /**
   * Agreements a Buyer has offered to farmers (all statuses), newest first.
   */
  async getBuyerContracts(buyerId: string): Promise<ActiveContractItem[]> {
    try {
      if (!buyerId) return [];

      const { data, error } = await supabase
        .from('buyback_agreements')
        .select(`
          id,
          agreement_code,
          program_id,
          supplier_id,
          farmer_id,
          crop_name,
          target_quantity,
          unit,
          agreed_price,
          total_commitment,
          deadline,
          status,
          notes,
          created_at,
          profiles!buyback_agreements_farmer_id_fkey (
            id,
            full_name,
            farm_name,
            district,
            avatar_url
          )
        `)
        .eq('supplier_id', buyerId)
        .order('created_at', { ascending: false });

      if (error || !data) {
        return [];
      }

      return data.map((d: any): ActiveContractItem => {
        const cropName = d.crop_name || 'Produce';
        const formattedMonth = d.deadline
          ? new Date(d.deadline).toLocaleDateString('en-US', {
              month: 'short',
              year: 'numeric',
            })
          : 'TBD';
        const profile = Array.isArray(d.profiles) ? d.profiles[0] : d.profiles;
        const farmerDisplayName = profile?.full_name || profile?.farm_name || 'Farmer';
        const rawStatus = (d.status as BuybackAgreementStatus) || 'pending';

        return {
          id: d.id,
          code: d.agreement_code || 'CF-' + d.id.substring(0, 4).toUpperCase(),
          cropName,
          farmingType: this.inferFarmingType(cropName, d.notes),
          quantityKg: Number(d.target_quantity) || 0,
          unit: d.unit || 'kg',
          farmerId: d.farmer_id,
          farmerName: farmerDisplayName,
          farmerStatusText: rawStatus === 'pending' ? 'Awaiting farmer response' : undefined,
          dueDate: d.deadline ? `Due ${formattedMonth}` : 'No delivery date',
          deliveryMonth: formattedMonth,
          progressPercentage:
            rawStatus === 'fulfilled' ? 100 : rawStatus === 'active' ? 60 : 0,
          status:
            rawStatus === 'fulfilled'
              ? 'Completed'
              : rawStatus === 'active'
                ? 'In Progress'
                : rawStatus === 'rejected'
                  ? 'Declined'
                  : rawStatus === 'cancelled'
                    ? 'Withdrawn'
                    : 'Pending',
          rawStatus,
          coverImageUrl: this.getCropCoverUrl(cropName),
          notes: d.notes || undefined,
          agreedPrice: Number(d.agreed_price) || undefined,
          totalCommitment: Number(d.total_commitment) || undefined,
          createdAt: d.created_at,
        };
      });
    } catch {
      return [];
    }
  }

  private inferFarmingType(cropName: string, notes?: string): 'greenhouse' | 'open-field' {
    const combined = `${cropName} ${notes || ''}`.toLowerCase();
    if (combined.includes('greenhouse') || combined.includes('tomato') || combined.includes('pepper')) {
      return 'greenhouse';
    }
    return 'open-field';
  }

  private getCropCoverUrl(cropName: string): string {
    const lower = cropName.toLowerCase();
    if (lower.includes('cabbage')) {
      return 'https://images.unsplash.com/photo-1598030304671-5aa1d6f21128?auto=format&fit=crop&w=800&q=80';
    }
    if (lower.includes('tomato')) {
      return 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=800&q=80';
    }
    if (lower.includes('broccoli')) {
      return 'https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?auto=format&fit=crop&w=800&q=80';
    }
    return 'https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?auto=format&fit=crop&w=600&q=80';
  }

  // ── Helper mapping ──────────────────────────────────────────────

  private mapDbRowToProgram(row: any): BuybackProgram {
    return {
      id: row.id,
      programCode: row.program_code || `BB-${String(row.id || '').substring(0, 3).toUpperCase()}`,
      supplierId: row.supplier_id,
      cropName: row.crop_name || 'Crop Program',
      buybackPrice: Number(row.buyback_price) || 0,
      unit: row.unit || 'kg',
      expectedVolumeKg: Number(row.expected_volume_kg) || 0,
      maxFarmers: Number(row.max_farmers) || 10,
      enrolledFarmers: Number(row.enrolled_farmers) || 0,
      reservedFarmers: Number(row.reserved_farmers ?? row.enrolled_farmers) || 0,
      includedInputs: Array.isArray(row.included_inputs) ? row.included_inputs : ['Seeds'],
      coverImageKey: row.cover_image_key || 'tomato',
      coverImageUrl: row.cover_image_url || undefined,
      status: (row.status as BuybackProgramStatus) || 'draft',
      notes: row.notes || undefined,
      createdAt: row.created_at,
    };
  }

  private mapDbRowToProjectApplication(row: any): BuybackProjectApplication {
    return {
      id: row.id,
      programId: row.program_id,
      supplierId: row.supplier_id,
      farmerId: row.farmer_id,
      requestedQuantity: Number(row.requested_quantity) || 0,
      notes: row.notes || undefined,
      status: (row.status as BuybackProjectApplicationStatus) || 'pending',
      agreementId: row.agreement_id || undefined,
      createdAt: row.created_at,
    };
  }

  private mapDbRowToBuyback(row: any, counterparty: 'farmer' | 'supplier'): BuybackAgreement {
    const profile = row.profiles as any;
    const qty = Number(row.target_quantity) || 0;
    const price = Number(row.agreed_price) || 0;
    const locationText = profile?.district || profile?.province || undefined;
    const initiatorRole: AgreementInitiatorRole =
      row.initiator_role === 'buyer' ? 'buyer' : 'supplier';

    return {
      id: row.id,
      agreementCode: row.agreement_code || `BB-${row.id.substring(0, 4).toUpperCase()}`,
      programId: row.program_id || undefined,
      initiatorRole,
      supplierId: row.supplier_id,
      supplierName:
        counterparty === 'supplier'
          ? initiatorRole === 'buyer'
            ? profile?.full_name || profile?.farm_name || 'Buyer'
            : profile?.farm_name || profile?.full_name || 'Verified Supplier'
          : 'AgriSupply Co.',
      supplierDistrict: counterparty === 'supplier' ? locationText : undefined,
      supplierAvatar: counterparty === 'supplier' ? profile?.avatar_url : undefined,
      farmerId: row.farmer_id,
      farmerName:
        counterparty === 'farmer'
          ? profile?.full_name || profile?.farm_name || 'Registered Farmer'
          : 'Farmer',
      farmerAvatar: counterparty === 'farmer' ? profile?.avatar_url : undefined,
      farmerDistrict: locationText || 'Sri Lanka',
      cropName: row.crop_name,
      targetQuantity: qty,
      unit: row.unit || 'kg',
      agreedPrice: price,
      totalCommitment: Number(row.total_commitment) || qty * price,
      deadline: row.deadline || undefined,
      status: (row.status as BuybackAgreementStatus) || 'pending',
      notes: row.notes || undefined,
      createdAt: row.created_at,
    };
  }
}

export const contractsService = new ContractsService();

