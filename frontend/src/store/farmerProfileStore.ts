import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { ratingsService } from '../services/ratings.service';

export interface FarmerProfileData {
  id: string;
  fullName: string;
  farmerType: string;
  farmName: string;
  farmSize: string;
  location: string;
  district: string;
  province: string;
  country: string;
  coordinates: string;
  avatarUrl: string;
  bio: string;
  phone: string;
  email: string;
  registrationNo: string;
  isVerified: boolean;
  trustScore: number;
  deliveryAvailable: boolean;
  farmingExperience: string;
  farmingMethod: string;
  rating: number;
  ratingCount?: number;
  cropsCount: number;
  ordersCount: number;
}

export interface FarmerSettingsData {
  darkMode: boolean;
  notifications: boolean;
  language: string;
}

const STORAGE_KEY_PROFILE = '@traceroot_farmer_profile_v1';
const STORAGE_KEY_SETTINGS = '@traceroot_farmer_settings_v1';

export const INITIAL_FARMER_PROFILE: FarmerProfileData = {
  id: '',
  fullName: '',
  farmerType: 'Open field farmer',
  farmName: '',
  farmSize: '0 acres',
  location: '',
  district: '',
  province: '',
  country: '',
  coordinates: '',
  avatarUrl: '',
  bio: '',
  phone: '',
  email: '',
  registrationNo: '',
  isVerified: false,
  trustScore: 85,
  deliveryAvailable: true,
  farmingExperience: '',
  farmingMethod: 'Natural',
  rating: 0,
  ratingCount: 0,
  cropsCount: 0,
  ordersCount: 0,
};

export const INITIAL_FARMER_SETTINGS: FarmerSettingsData = {
  darkMode: false,
  notifications: true,
  language: 'English',
};

// In-memory reactive state
let currentProfile: FarmerProfileData = { ...INITIAL_FARMER_PROFILE };
let currentSettings: FarmerSettingsData = { ...INITIAL_FARMER_SETTINGS };
let isLoaded = false;

type Listener = () => void;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((l) => l());
}

async function persist() {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(currentProfile));
    await AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(currentSettings));
  } catch (err) {
    console.warn('Failed to persist farmer profile to AsyncStorage:', err);
  }
}

/**
 * Fetch fresh profile and related stats from Supabase
 */
export async function refreshFarmerProfile(): Promise<FarmerProfileData> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return currentProfile;
    }

    const userId = session.user.id;

    // 1. Fetch profiles and farmer_profiles
    const { data: dbProfile, error: profileErr } = await supabase
      .from('profiles')
      .select(`
        *,
        farmer_profiles (*)
      `)
      .eq('id', userId)
      .maybeSingle();

    if (profileErr) {
      console.warn('[ProfileStore] Error fetching profile:', profileErr.message);
    }

    // 2. Fetch live crops count from harvests table
    const { count: liveCropsCount } = await supabase
      .from('harvests')
      .select('*', { count: 'exact', head: true })
      .eq('farmer_id', userId);

    // 3. Fetch live orders count from orders table
    const { count: liveOrdersCount } = await supabase
      .from('orders')
      .select('*', { count: 'exact', head: true })
      .eq('farmer_id', userId);

    // 4. Fetch live rating summary from user_ratings
    const ratingSummary = await ratingsService.getUserRatingSummary(userId);

    if (dbProfile) {
      const fp = Array.isArray(dbProfile.farmer_profiles)
        ? dbProfile.farmer_profiles[0]
        : dbProfile.farmer_profiles;

      const farmLocation = fp?.farm_location || dbProfile.district || '';
      const farmSizeStr = fp?.total_acreage ? `${fp.total_acreage} acres` : '';
      const farmerTypeStr = fp?.farming_type === 'greenhouse' ? 'Greenhouse farmer' : 'Open field farmer';

      currentProfile = {
        id: dbProfile.id,
        fullName: dbProfile.full_name || '',
        farmerType: farmerTypeStr,
        farmName: fp?.farm_name || dbProfile.farm_name || '',
        farmSize: farmSizeStr,
        location: farmLocation,
        district: dbProfile.district || '',
        province: dbProfile.province || '',
        country: dbProfile.country || '',
        coordinates: fp?.farm_lat && fp?.farm_lng
          ? `${Number(fp.farm_lat).toFixed(4)}° N, ${Number(fp.farm_lng).toFixed(4)}° E`
          : '',
        avatarUrl: dbProfile.avatar_url || '',
        bio: dbProfile.bio || '',
        phone: dbProfile.phone || '',
        email: dbProfile.email || session.user.email || '',
        registrationNo: fp?.nic_number || `TR-${dbProfile.id.slice(0, 4).toUpperCase()}`,
        isVerified: Boolean(dbProfile.is_verified),
        trustScore: dbProfile.trust_score ?? 85,
        deliveryAvailable: currentProfile.deliveryAvailable ?? true,
        farmingExperience: fp?.description?.match(/Experience:\s*([^,]+)/)?.[1] || '',
        farmingMethod: 'Natural',
        rating:
          ratingSummary.totalRatings > 0
            ? ratingSummary.averageRating
            : typeof fp?.rating === 'number'
            ? Number(fp.rating)
            : typeof dbProfile.rating === 'number'
            ? Number(dbProfile.rating)
            : 0,
        ratingCount: ratingSummary.totalRatings,
        cropsCount: typeof liveCropsCount === 'number' ? liveCropsCount : 0,
        ordersCount: typeof liveOrdersCount === 'number' ? liveOrdersCount : 0,
      };

      await persist();
      notify();
    }
  } catch (err) {
    console.warn('[ProfileStore] Error refreshing farmer profile:', err);
  }

  return currentProfile;
}

export async function resetFarmerProfileStore() {
  currentProfile = { ...INITIAL_FARMER_PROFILE };
  isLoaded = false;
  try {
    await AsyncStorage.removeItem(STORAGE_KEY_PROFILE);
  } catch {}
  notify();
}

export async function loadFarmerProfileFromStorage() {
  if (isLoaded) return;
  isLoaded = true;
  try {
    const savedProfile = await AsyncStorage.getItem(STORAGE_KEY_PROFILE);
    const savedSettings = await AsyncStorage.getItem(STORAGE_KEY_SETTINGS);

    if (savedProfile) {
      currentProfile = { ...currentProfile, ...JSON.parse(savedProfile) };
    }
    if (savedSettings) {
      currentSettings = { ...currentSettings, ...JSON.parse(savedSettings) };
    }
    notify();

    // Now sync with live database if online
    await refreshFarmerProfile();
  } catch (err) {
    console.warn('Error loading farmer profile:', err);
  }
}

export async function updateFarmerProfile(
  updates: Partial<FarmerProfileData>
): Promise<{ success: boolean; error: string | null }> {
  currentProfile = { ...currentProfile, ...updates };
  await persist();
  notify();

  // Sync with Supabase profiles and farmer_profiles
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { success: true, error: null };
    }

    const userId = session.user.id;

    // 1. Update public.profiles
    const profileUpdates: Record<string, any> = {
      full_name: currentProfile.fullName,
      phone: currentProfile.phone,
      avatar_url: currentProfile.avatarUrl,
      bio: currentProfile.bio,
      farm_name: currentProfile.farmName,
      district: currentProfile.district,
      province: currentProfile.province,
      country: currentProfile.country,
      updated_at: new Date().toISOString(),
    };

    const { error: profileErr } = await supabase
      .from('profiles')
      .update(profileUpdates)
      .eq('id', userId);

    if (profileErr) {
      console.error('[ProfileStore] Error updating profiles:', profileErr.message);
      return { success: false, error: profileErr.message };
    }

    // 2. Upsert into public.farmer_profiles
    const acreageNum = parseFloat(currentProfile.farmSize) || 1.0;
    const farmingTypeVal = currentProfile.farmerType.toLowerCase().includes('open') ? 'open_field' : 'greenhouse';

    const { error: farmerErr } = await supabase
      .from('farmer_profiles')
      .upsert({
        id: userId,
        farm_name: currentProfile.farmName,
        farm_location: currentProfile.location,
        farming_type: farmingTypeVal,
        total_acreage: acreageNum,
        updated_at: new Date().toISOString(),
      });

    if (farmerErr) {
      console.error('[ProfileStore] Error updating farmer_profiles:', farmerErr.message);
      return { success: false, error: farmerErr.message };
    }

    return { success: true, error: null };
  } catch (e: any) {
    console.warn('[ProfileStore] Supabase profile update failed:', e);
    return { success: false, error: e.message || 'Failed to sync profile update' };
  }
}

export async function updateFarmerSettings(updates: Partial<FarmerSettingsData>): Promise<void> {
  currentSettings = { ...currentSettings, ...updates };
  await persist();
  notify();
}

export function useFarmerProfile() {
  const [, setTick] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    loadFarmerProfileFromStorage();
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const refresh = async () => {
    setIsRefreshing(true);
    await refreshFarmerProfile();
    setIsRefreshing(false);
  };

  return {
    profile: currentProfile,
    settings: currentSettings,
    isRefreshing,
    refresh,
    updateProfile: updateFarmerProfile,
    updateSettings: updateFarmerSettings,
  };
}
