// src/services/contracts.service.ts
// Supplier buyback projects and farmer applications.

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';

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
  expectedVolumeKg?: number;
  includedInputs?: string[];
  projectNotes?: string;
  projectStatus?: BuybackProgramStatus;
  supplierName?: string;
  supplierCompany?: string;
  supplierDistrict?: string;
  supplierProvince?: string;
  supplierPhone?: string;
  supplierAvatar?: string;
  status: 'pending' | 'agreement_sent' | 'cancelled';
  requestedQuantity: number;
  status: 'pending' | 'accepted' | 'rejected';
  notes?: string;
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

class ContractsService {
  private isValidUuid(value?: string): boolean {
    return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
  }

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
<<<<<<< HEAD
      .select('id, program_id, supplier_id, farmer_id, requested_quantity, notes, status, created_at')
=======
      .select(`
        id,
        program_id,
        supplier_id,
        farmer_id,
        requested_quantity,
        status,
        notes,
        created_at,
        program:buyback_programs!buyback_project_applications_program_id_fkey(
          program_code,
          crop_name,
          unit,
          buyback_price,
          expected_volume_kg,
          included_inputs,
          notes,
          status,
          supplier:profiles!supplier_id(
            full_name,
            phone,
            district,
            province,
            avatar_url,
            supplier_profiles(company_name, supplier_name, district, province)
          )
        )
      `)
>>>>>>> 40f4bb6452f0dc66dca5541632a830b3c9eb0f60
      .eq('farmer_id', farmerId)
      .order('created_at', { ascending: false });
    if (error) throw error;

    return (data ?? []).map((row) => {
      const program = Array.isArray(row.program) ? row.program[0] : row.program;
      const supplier = Array.isArray(program?.supplier) ? program.supplier[0] : program?.supplier;
      const details = supplier?.supplier_profiles;
      const company = Array.isArray(details) ? details[0] : details;
      const companyName = company?.company_name?.trim();
      return {
        ...this.mapDbRowToProjectApplication(row),
        programCode: program?.program_code || undefined,
        cropName: program?.crop_name || undefined,
        unit: program?.unit || undefined,
        buybackPrice: program?.buyback_price == null ? undefined : Number(program.buyback_price),
        expectedVolumeKg: Number(program?.expected_volume_kg) || 0,
        includedInputs: Array.isArray(program?.included_inputs) ? program.included_inputs : [],
        projectNotes: program?.notes || undefined,
        projectStatus: program?.status || undefined,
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
<<<<<<< HEAD
        .select('id, program_id, supplier_id, farmer_id, requested_quantity, notes, status, created_at')
=======
        .select('id, program_id, supplier_id, farmer_id, requested_quantity, status, notes, created_at')
>>>>>>> 40f4bb6452f0dc66dca5541632a830b3c9eb0f60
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
        status,
        notes,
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
      .neq('status', 'cancelled')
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

  async reviewProjectApplication(applicationId: string, decision: 'accepted' | 'rejected') {
    const { error } = await supabase.rpc('review_buyback_project_application', {
      p_application_id: applicationId,
      p_decision: decision,
    });
    if (error) throw new Error(error.message);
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
   * Create a new Buy-Back Project for a Supplier.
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
        return { success: false, error: error?.message || 'Failed to create project' };
      }

      const program = this.mapDbRowToProgram(data);
      return { success: true, program };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to create project' };
    }
  }

  /**
   * Update an existing Buy-Back Project (edit terms, publish draft, or close).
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
        return { success: false, error: error?.message || 'Failed to update project' };
      }

      return { success: true, program: this.mapDbRowToProgram(data) };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update project' };
    }
  }

  /**
   * Delete a Buy-Back Project.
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
        return { success: false, error: error?.message || 'Project not found or not owned by this supplier.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to delete project' };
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

  private mapDbRowToProgram(row: any): BuybackProgram {
    return {
      id: row.id,
      programCode: row.program_code || `BB-${String(row.id || '').substring(0, 3).toUpperCase()}`,
      supplierId: row.supplier_id,
      cropName: row.crop_name || 'Crop Project',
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
      status: row.status || 'pending',
      requestedQuantity: Number(row.requested_quantity) || 0,
      status: row.status,
      notes: row.notes || undefined,
      createdAt: row.created_at,
    };
  }

}

export const contractsService = new ContractsService();

