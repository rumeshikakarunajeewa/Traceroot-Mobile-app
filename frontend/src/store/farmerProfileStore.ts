import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { ratingsService } from '../services/ratings.service';
import { formatCoordinates } from '../services/location.service';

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
  latitude?: number;
  longitude?: number;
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
  latitude: undefined,
  longitude: undefined,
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
let profileRevision = 0;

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
 * Keep the active farmer's greeting in sync without reloading farm statistics.
 */
export function watchFarmerName(userId: string) {
  let active = true;
  const applyName = (value: unknown) => {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!active || currentProfile.id !== userId || !name || name === currentProfile.fullName) return;
    profileRevision++;
    currentProfile = { ...currentProfile, fullName: name };
    notify();
    void persist();
  };
  const syncName = async () => {
    const revision = profileRevision;
    const { data, error } = await supabase.from('profiles')
      .select('full_name').eq('id', userId).maybeSingle();
    if (!error && revision === profileRevision) applyName(data?.full_name);
  };
  const channel = supabase.channel(`farmer-name:${userId}`)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}`,
    }, ({ new: row }) => {
      if (row.id === userId) applyName(row.full_name);
    })
    .subscribe((status) => {
      // Catch up on changes made while the dashboard was closed or disconnected.
      if (active && status === 'SUBSCRIBED') void syncName();
    });
  return () => {
    active = false;
    void supabase.removeChannel(channel);
  };
}

export async function refreshFarmerProfile(): Promise<FarmerProfileData> {
  const revision = profileRevision;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return currentProfile;
    }

    const userId = session.user.id;
    const metadataName = [
      session.user.user_metadata?.full_name,
      session.user.user_metadata?.name,
    ].find((name): name is string => typeof name === 'string' && name.trim().length > 0)?.trim();
    const emailName = session.user.email?.split('@')[0]?.trim();
    const authName = metadataName || emailName || '';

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

    if (revision !== profileRevision) return currentProfile;
    if (dbProfile) {
      const fp = Array.isArray(dbProfile.farmer_profiles)
        ? dbProfile.farmer_profiles[0]
        : dbProfile.farmer_profiles;

      const farmLocation = fp?.farm_location || dbProfile.district || '';
      const farmSizeStr = fp?.total_acreage != null ? `${fp.total_acreage} acres` : '';
      const farmerTypeStr = fp?.farming_type === 'greenhouse' ? 'Greenhouse farmer' : 'Open field farmer';

      currentProfile = {
        id: dbProfile.id,
        fullName: dbProfile.full_name?.trim() || authName,
        farmerType: farmerTypeStr,
        farmName: fp?.farm_name || dbProfile.farm_name || '',
        farmSize: farmSizeStr,
        location: farmLocation,
        district: dbProfile.district || '',
        province: dbProfile.province || '',
        country: dbProfile.country || '',
        coordinates: fp?.farm_lat != null && fp?.farm_lng != null
          ? formatCoordinates(Number(fp.farm_lat), Number(fp.farm_lng))
          : '',
        latitude: fp?.farm_lat != null ? Number(fp.farm_lat) : undefined,
        longitude: fp?.farm_lng != null ? Number(fp.farm_lng) : undefined,
        avatarUrl: dbProfile.avatar_url || '',
        bio: dbProfile.bio || '',
        phone: dbProfile.phone || '',
        email: dbProfile.email || session.user.email || '',
        registrationNo: fp?.nic_number || `TR-${dbProfile.id.slice(0, 4).toUpperCase()}`,
        isVerified: Boolean(dbProfile.is_verified),
        trustScore: dbProfile.trust_score ?? 85,
        deliveryAvailable: currentProfile.deliveryAvailable ?? true,
        farmingExperience: fp?.description?.match(/Experience:\s*([^,]+)/)?.[1] || '',
        farmingMethod: fp?.farming_method || 'Natural',
        // Show the farm's real location as soon as its profile arrives. Counts and
        // ratings are fetched below and must not hold up the dashboard weather.
        rating:
          typeof fp?.rating === 'number'
            ? Number(fp.rating)
            : typeof dbProfile.rating === 'number'
            ? Number(dbProfile.rating)
            : 0,
        ratingCount: currentProfile.id === userId ? currentProfile.ratingCount : 0,
        cropsCount: currentProfile.id === userId ? currentProfile.cropsCount : 0,
        ordersCount: currentProfile.id === userId ? currentProfile.ordersCount : 0,
      };

      notify();
      void persist();

      // Dashboard location/weather can render now. Fetch nonessential summary
      // data concurrently and merge it in once available.
      const [cropsResult, ordersResult, ratingSummary] = await Promise.all([
        supabase.from('harvests').select('*', { count: 'exact', head: true }).eq('farmer_id', userId),
        supabase.from('orders').select('*', { count: 'exact', head: true }).eq('farmer_id', userId),
        ratingsService.getUserRatingSummary(userId),
      ]);

      if (revision !== profileRevision || currentProfile.id !== userId) return currentProfile;
      currentProfile = {
        ...currentProfile,
        rating: ratingSummary.totalRatings > 0 ? ratingSummary.averageRating : currentProfile.rating,
        ratingCount: ratingSummary.totalRatings,
        cropsCount: typeof cropsResult.count === 'number' ? cropsResult.count : 0,
        ordersCount: typeof ordersResult.count === 'number' ? ordersResult.count : 0,
      };
      notify();
      void persist();
    } else if (authName && (currentProfile.id !== userId || !currentProfile.fullName)) {
      currentProfile = {
        ...currentProfile,
        id: userId,
        fullName: authName,
        email: session.user.email || currentProfile.email,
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
  profileRevision++;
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
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { success: false, error: 'You must be signed in to update your profile.' };
    }

    const userId = session.user.id;
    const updatedProfile = { ...currentProfile, ...updates };

    // 1. Update public.profiles
    const profileUpdates: Record<string, any> = {
      full_name: updatedProfile.fullName,
      phone: updatedProfile.phone,
      avatar_url: updatedProfile.avatarUrl,
      bio: updatedProfile.bio,
      farm_name: updatedProfile.farmName,
      district: updatedProfile.district,
      province: updatedProfile.province,
      country: updatedProfile.country,
      updated_at: new Date().toISOString(),
    };

    const { data: savedProfile, error: profileErr } = await supabase
      .from('profiles')
      .update(profileUpdates)
      .eq('id', userId)
      .select('id')
      .maybeSingle();

    if (profileErr) {
      console.error('[ProfileStore] Error updating profiles:', profileErr.message);
      return { success: false, error: profileErr.message };
    }
    if (!savedProfile) {
      return { success: false, error: 'Your profile could not be found. Please refresh and try again.' };
    }

    // 2. Upsert into public.farmer_profiles
    const acreageNum = parseFloat(updatedProfile.farmSize);
    const farmingTypeVal = updatedProfile.farmerType.toLowerCase().includes('open') ? 'open_field' : 'greenhouse';

    const farmerProfileUpdates: Record<string, string | number | null> = {
      id: userId,
      farmer_name: updatedProfile.fullName,
      farming_method: updatedProfile.farmingMethod,
      farm_name: updatedProfile.farmName,
      farm_location: updatedProfile.location,
      farming_type: farmingTypeVal,
      total_acreage: Number.isFinite(acreageNum) ? acreageNum : null,
      updated_at: new Date().toISOString(),
    };
    if (updatedProfile.latitude !== undefined) {
      farmerProfileUpdates.farm_lat = updatedProfile.latitude;
    }
    if (updatedProfile.longitude !== undefined) {
      farmerProfileUpdates.farm_lng = updatedProfile.longitude;
    }

    const { data: savedFarmerProfile, error: farmerErr } = await supabase
      .from('farmer_profiles')
      .upsert(farmerProfileUpdates)
      .select('id')
      .single();

    if (farmerErr) {
      console.error('[ProfileStore] Error updating farmer_profiles:', farmerErr.message);
      return { success: false, error: farmerErr.message };
    }
    if (!savedFarmerProfile) {
      return { success: false, error: 'Your farm profile could not be saved. Please try again.' };
    }

    profileRevision++;
    currentProfile = updatedProfile;
    notify();
    await persist();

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
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) {
        setTimeout(() => {
          void refreshFarmerProfile();
        }, 0);
      }
    });

    return () => {
      listeners.delete(listener);
      subscription.unsubscribe();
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
