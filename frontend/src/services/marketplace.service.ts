// src/services/marketplace.service.ts
// Farmer-side management of produce listings published to the buyer marketplace
// (table: harvest_listings — see supabase/migrations/045_farmer_marketplace_listings.sql).

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { getCropImageUrl } from '../utils/cropImages';

export const LISTING_UNITS = ['kg', 'g', 'piece', 'bunch', 'box'] as const;
export type ListingUnit = (typeof LISTING_UNITS)[number];

export const LISTING_CATEGORIES = ['Vegetables', 'Fruits', 'Spices', 'Grains', 'Tubers'] as const;
export type ListingCategory = (typeof LISTING_CATEGORIES)[number];

export interface FarmerListing {
  id: string;
  harvestId: string;
  farmerId: string;
  title: string;
  description?: string;
  category: ListingCategory;
  agreementOnly: boolean;
  pricePerUnit: number;
  unit: ListingUnit;
  availableQty: number;
  imageUrl: string;
  /** Photo uploaded for the listing itself (as opposed to the crop's cover image) */
  customImageUrl?: string;
  isActive: boolean;
  cropName: string;
  farmingType?: 'greenhouse' | 'open_field';
  currentStage?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ListingInput {
  title: string;
  description?: string;
  category: ListingCategory;
  agreementOnly: boolean;
  pricePerUnit: number;
  unit: ListingUnit;
  availableQty: number;
  imageUrl?: string | null;
}

type Result<T = undefined> = { success: true; data: T } | { success: false; error: string };

const LISTING_SELECT = `
  id,
  harvest_id,
  farmer_id,
  title,
  description,
  category,
  agreement_only,
  price_per_unit,
  unit,
  available_qty,
  images,
  is_active,
  created_at,
  updated_at,
  harvests (
    id,
    crop_name,
    farming_type,
    current_stage,
    cover_image_url
  )
`;

function mapRow(row: any): FarmerListing {
  const harvest = Array.isArray(row.harvests) ? row.harvests[0] : row.harvests;
  const customImage =
    Array.isArray(row.images) && typeof row.images[0] === 'string' ? row.images[0] : undefined;
  const cropName = harvest?.crop_name || row.title || 'Produce';
  const unit = (LISTING_UNITS as readonly string[]).includes(row.unit) ? row.unit : 'kg';
  const category = (LISTING_CATEGORIES as readonly string[]).includes(row.category)
    ? row.category
    : 'Vegetables';
  return {
    id: row.id,
    harvestId: row.harvest_id,
    farmerId: row.farmer_id,
    title: row.title,
    description: row.description || undefined,
    category,
    agreementOnly: row.agreement_only,
    pricePerUnit: Number(row.price_per_unit) || 0,
    unit,
    availableQty: Number(row.available_qty) || 0,
    imageUrl: getCropImageUrl(cropName, customImage || harvest?.cover_image_url),
    customImageUrl: customImage,
    isActive: !!row.is_active,
    cropName,
    farmingType: harvest?.farming_type,
    currentStage: harvest?.current_stage,
    createdAt: row.created_at,
    updatedAt: row.updated_at || undefined,
  };
}

/** Turns Postgres / trigger errors into a message a farmer can act on. */
function friendlyError(error: { message?: string; code?: string } | null | undefined): string {
  const msg = error?.message || 'Something went wrong. Please try again.';
  if (error?.code === '23505' || /uq_harvest_listings_one_active_per_harvest/.test(msg)) {
    return 'This crop already has a live listing. Edit or pause that listing instead.';
  }
  if (error?.code === '42501' && !/publish|own/i.test(msg)) {
    return 'You do not have permission to change this listing.';
  }
  return msg;
}

function toRow(input: ListingInput) {
  return {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    category: input.category,
    agreement_only: input.agreementOnly,
    price_per_unit: input.agreementOnly ? null : input.pricePerUnit,
    unit: input.unit,
    available_qty: input.availableQty,
    images: input.imageUrl ? [input.imageUrl] : null,
  };
}

class MarketplaceService {
  async getFarmerListings(farmerId: string): Promise<FarmerListing[]> {
    if (!farmerId) return [];
    const { data, error } = await supabase
      .from('harvest_listings')
      .select(LISTING_SELECT)
      .eq('farmer_id', farmerId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw new Error(friendlyError(error));
    return (data ?? []).map(mapRow);
  }

  async createListing(
    farmerId: string,
    harvestId: string,
    input: ListingInput
  ): Promise<Result<FarmerListing>> {
    const { data, error } = await supabase
      .from('harvest_listings')
      .insert({
        ...toRow(input),
        farmer_id: farmerId,
        harvest_id: harvestId,
        is_active: input.availableQty > 0,
      })
      .select(LISTING_SELECT)
      .single();
    if (error) return { success: false, error: friendlyError(error) };
    return { success: true, data: mapRow(data) };
  }

  async updateListing(listingId: string, input: ListingInput): Promise<Result<FarmerListing>> {
    const { data, error } = await supabase
      .from('harvest_listings')
      .update(toRow(input))
      .eq('id', listingId)
      .select(LISTING_SELECT)
      .single();
    if (error) return { success: false, error: friendlyError(error) };
    return { success: true, data: mapRow(data) };
  }

  /** Publish (true) or pause (false) a listing. A sold-out listing stays paused. */
  async setListingActive(listingId: string, isActive: boolean): Promise<Result<FarmerListing>> {
    const { data, error } = await supabase
      .from('harvest_listings')
      .update({ is_active: isActive })
      .eq('id', listingId)
      .select(LISTING_SELECT)
      .single();
    if (error) return { success: false, error: friendlyError(error) };
    const listing = mapRow(data);
    if (isActive && !listing.isActive) {
      return { success: false, error: 'Add available stock before publishing this listing again.' };
    }
    return { success: true, data: listing };
  }

  async deleteListing(listingId: string): Promise<Result> {
    const { error } = await supabase.from('harvest_listings').delete().eq('id', listingId);
    if (error) {
      // Listings that already have orders are referenced by them; pause instead.
      if (error.code === '23503') {
        return {
          success: false,
          error: 'This listing has orders linked to it, so it cannot be deleted. Pause it instead.',
        };
      }
      return { success: false, error: friendlyError(error) };
    }
    return { success: true, data: undefined };
  }

  /** Fires on any change to harvest_listings (farmer edits, buyer orders reducing stock). */
  subscribeToListings(onChange: () => void, farmerId?: string): () => void {
    const channel = supabase
      .channel(uniqueChannelName(`harvest-listings-${farmerId ?? 'market'}`))
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'harvest_listings',
          ...(farmerId ? { filter: `farmer_id=eq.${farmerId}` } : {}),
        },
        () => onChange()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }
}

export const marketplaceService = new MarketplaceService();
