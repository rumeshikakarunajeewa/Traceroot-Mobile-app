import { ProfileOverview } from '@/components/ProfileOverview';
import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Platform,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Feather, Ionicons } from '@expo/vector-icons';

import { useFarmerProfile } from '../../../src/store/farmerProfileStore';
import { useCropsStore } from '../../../src/store/cropStore';
import { authService } from '../../../src/services/auth.service';
import { setAuthState } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';
import { FarmerEditProfileModal, FarmerProfileEditData } from '../../../src/components/farmer/FarmerEditProfileModal';
import { uploadAvatar } from '../../../src/services/storage.service';
import { getCurrentGpsLocation } from '../../../src/services/location.service';
import { supabase } from '../../../src/lib/supabase';
import {
  ratingsService,
  formatRatingScore,
  UserRatingItem,
} from '../../../src/services/ratings.service';


export default function FarmerProfileScreen() {
  const { profile, settings, isRefreshing, refresh, updateProfile, updateSettings } = useFarmerProfile();
  const { fields: crops } = useCropsStore();
  const [darkMode, setDarkMode] = useDarkMode();

  const [reviews, setReviews] = useState<UserRatingItem[]>([]);
  const [liveRating, setLiveRating] = useState<number>(profile.rating ?? 0);
  const [isLocating, setIsLocating] = useState(false);

  const handleUpdateGpsLocation = async () => {
    setIsLocating(true);
    try {
      const location = await getCurrentGpsLocation();
      if (
        !location.success ||
        typeof location.latitude !== 'number' ||
        typeof location.longitude !== 'number'
      ) {
        Alert.alert(
          'Location Detection Failed',
          location.error || 'Could not access GPS location. Please check device permissions.'
        );
        return;
      }

      const result = await updateProfile({
        latitude: location.latitude,
        longitude: location.longitude,
        coordinates: location.coordinates || '',
        district: location.district || profile.district,
        province: location.province || profile.province,
        country: location.country || profile.country,
        location: location.address || location.district || profile.location,
      });

      if (!result.success) {
        Alert.alert('Location Update Failed', result.error || 'Could not save your GPS location.');
        return;
      }

      Alert.alert(
        'Location Updated',
        [location.district, location.province, location.country].filter(Boolean).join(', ') ||
          location.coordinates ||
          'Your GPS location has been saved.'
      );
    } catch (err) {
      console.warn('[FarmerProfile] Failed to update GPS location:', err);
      Alert.alert('Location Update Failed', 'Could not update your GPS location. Please try again.');
    } finally {
      setIsLocating(false);
    }
  };

  const loadRatings = useCallback(async () => {
    if (!profile.id) return;
    const summary = await ratingsService.getUserRatingSummary(profile.id);
    setReviews(summary.reviews);
    setLiveRating(summary.totalRatings > 0 ? summary.averageRating : profile.rating ?? 0);
  }, [profile.id, profile.rating]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadRatings();
      }
    });
    if (!profile.id) {
      return () => {
        active = false;
      };
    }
    const unsub = ratingsService.subscribeToUserRatings(profile.id, () => {
      void loadRatings();
      void refresh();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [profile.id, loadRatings, refresh]);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleSaveProfile = async (
    updated: Partial<FarmerProfileEditData>,
    localAvatarUri?: string,
    avatarBase64?: string
  ) => {
    if (!profile?.id) return;
    try {
      setIsSavingProfile(true);

      let uploadedAvatarUrl: string | undefined;
      if (localAvatarUri) {
        const res = await uploadAvatar(profile.id, localAvatarUri, avatarBase64);
        if (res?.url) {
          const sep = res.url.includes('?') ? '&' : '?';
          uploadedAvatarUrl = `${res.url}${sep}t=${Date.now()}`;
        } else if (res?.error) {
          Alert.alert('Photo Upload Failed', res.error);
        }
      }

      const profileUpdate: Record<string, any> = {
        full_name: updated.full_name,
        phone: updated.phone,
        email: updated.email,
      };
      if (uploadedAvatarUrl) {
        profileUpdate.avatar_url = uploadedAvatarUrl;
      }

      const { error: profileErr } = await supabase
        .from('profiles')
        .update(profileUpdate)
        .eq('id', profile.id);

      if (profileErr) {
        Alert.alert('Update Failed', profileErr.message);
        return;
      }

      const farmLocation =
        [updated.district, updated.province].filter(Boolean).join(', ') ||
        updated.address ||
        null;

      const { error: farmerErr } = await supabase
        .from('farmer_profiles')
        .update({
          farmer_name: updated.full_name,
          farm_name: updated.farm_name,
          farm_location: farmLocation,
          farm_lat: updated.latitude,
          farm_lng: updated.longitude,
          description: updated.bio,
        })
        .eq('id', profile.id);

      if (farmerErr) {
        Alert.alert('Update Failed', farmerErr.message);
        return;
      }

      await refresh();
      setEditModalVisible(false);
      Alert.alert('Profile Updated', 'Your farmer profile has been saved.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Toggle handlers for Settings
  const handleToggleDarkMode = (val: boolean) => {
    setDarkMode(val);
    updateSettings({ darkMode: val });
  };

  const handleToggleNotifications = (val: boolean) => {
    updateSettings({ notifications: val });
  };


  const handleLogout = () => {
    const performLogout = async () => {
      try {
        await authService.signOut();
      } catch (err) {
        console.warn('Error during signOut:', err);
      } finally {
        setAuthState({
          user: null,
          profile: null,
          session: null,
          token: null,
          isLoading: false,
        });
        router.replace('/(auth)/login' as any);
      }
    };

    if (Platform.OS === 'web') {
      const confirmText = 'Log Out\n\nAre you sure you want to log out of your TraceRoot account?';
      if (typeof window !== 'undefined' && window.confirm && window.confirm(confirmText)) {
        performLogout();
      }
      return;
    }

    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of your TraceRoot account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: performLogout,
        },
      ]
    );
  };

  const bgImageUri = 'https://images.unsplash.com/photo-1592417817098-8f3d69109853?w=800&auto=format&fit=crop&q=80';

  return (
    <SafeAreaView style={[styles.safeArea, darkMode && styles.safeAreaDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />

      <ProfileOverview
        dark={darkMode}
        refreshing={isRefreshing}
        onRefresh={refresh}
        onEdit={() => setEditModalVisible(true)}
        name={profile.fullName}
        avatar={profile.avatarUrl ? { uri: profile.avatarUrl } : undefined}
        background={{ uri: bgImageUri }}
        role="Farmer"
        verified={profile.isVerified}
        subtitle={[profile.location?.trim(), 'Delivery available'].filter(Boolean).join(' • ')}
        bio={profile.bio}
        stats={[
          { icon: 'sprout', label: 'Crops', value: crops.length || profile.cropsCount },
          { icon: 'basket', label: 'Orders', value: profile.ordersCount },
          { icon: 'star-outline', label: 'Rating', value: formatRatingScore(reviews.length > 0 ? liveRating : profile.rating) },
        ]}
        details={[
          { icon: 'phone-outline', label: 'Phone', value: profile.phone },
          { icon: 'email-outline', label: 'Email', value: profile.email },
          { icon: 'chart-bar', label: 'Farm', value: `${profile.farmName || 'Greenhouse'} • ${profile.farmSize}` },
          { icon: 'shield-check-outline', label: 'Registration', value: profile.registrationNo },
        ]}
        locating={isLocating || isSavingProfile}
        notifications={settings.notifications}
        onDarkMode={handleToggleDarkMode}
        onNotifications={handleToggleNotifications}
        onLogout={handleLogout}
        onLocate={handleUpdateGpsLocation}
        location={
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              const coords = profile.coordinates?.trim();
              const query = coords
                ? coords.replace(/[°NE]/g, '').replace(/\s+/g, '')
                : encodeURIComponent(
                    profile.district || (profile as any).farm_location || profile.province || 'Sri Lanka'
                  );
              Linking.openURL(`https://maps.google.com/?q=${query}`);
            }}
            style={[styles.locationCard, darkMode && styles.locationCardDark]}
          >
            <View style={styles.locationLeft}>
              <View style={styles.locationHeaderRow}>
                <Ionicons name="location-outline" size={14} color="#A7CCA9" style={{ marginRight: 4 }} />
                <Text style={styles.locationHeaderLabel}>REAL LOCATION</Text>
              </View>
              <Text style={styles.locationDistrictTitle}>
                {[profile.district, profile.province].filter((s) => s && s.trim()).join(', ') ||
                  (profile as any).farm_location ||
                  'No location added'}
              </Text>
              <Text style={styles.locationProvinceTitle}>
                {profile.farmName || 'Verified Organic Farm'}
              </Text>
              {profile.coordinates?.trim() ? (
                <Text style={styles.locationCoordsText}>{profile.coordinates.trim()}</Text>
              ) : null}
              <Text style={{ color: '#A7CCA9', fontSize: 12, fontWeight: '600', marginTop: 8 }}>
                Open in Maps ›
              </Text>
            </View>
            <View
              style={{
                width: 96,
                height: 96,
                borderRadius: 16,
                backgroundColor: '#0E2414',
                borderWidth: 1,
                borderColor: 'rgba(167,204,169,0.25)',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: 'rgba(249,115,22,0.18)',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Ionicons name="location" size={20} color="#F97316" />
              </View>
              <View
                style={{
                  position: 'absolute',
                  bottom: 8,
                  right: 8,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '700' }}>MAP</Text>
              </View>
            </View>
          </TouchableOpacity>
        }
      >
        <View style={[styles.infoCard, darkMode && styles.infoCardDark]}>
          <Text style={[styles.tabSectionTitle, darkMode && styles.tabSectionTitleDark]}>Registered Crops</Text>
          {crops.length === 0 ? (
            <Text style={[styles.emptyTabText, darkMode && styles.emptyTabTextDark]}>No registered crops yet.</Text>
          ) : (
            crops.map((crop) => (
              <TouchableOpacity
                key={crop.id}
                style={[styles.productCropRow, darkMode && styles.productCropRowDark]}
                onPress={() => router.push({ pathname: '/harvests/[id]', params: { id: crop.id } } as any)}
                activeOpacity={0.8}
              >
                <Image source={{ uri: crop.imageUrl || 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=500&auto=format&fit=crop&q=80' }} style={styles.cropThumb} />
                <View style={styles.cropTextCol}>
                  <Text style={[styles.cropTitleText, darkMode && styles.cropTitleTextDark]}>{crop.cropName}</Text>
                  <Text style={[styles.cropSubText, darkMode && styles.cropSubTextDark]}>{crop.name} • {crop.areaAcres} acres</Text>
                  <Text style={[styles.cropStageText, darkMode && styles.cropStageTextDark]}>Stage: {crop.stageName}</Text>
                </View>
                <Feather name="chevron-right" size={18} color={darkMode ? '#7E9E84' : '#7E9382'} />
              </TouchableOpacity>
            ))
          )}
        </View>
        <View style={[styles.infoCard, darkMode && styles.infoCardDark]}>
          <Text style={[styles.tabSectionTitle, darkMode && styles.tabSectionTitleDark]}>
            Partner Ratings & Reviews ({reviews.length})
          </Text>
          {reviews.length === 0 ? (
            <Text style={[styles.emptyTabText, darkMode && styles.emptyTabTextDark]}>
              No reviews yet.
            </Text>
          ) : (
            reviews.map((rev, idx) => (
              <React.Fragment key={rev.id}>
                {idx > 0 && (
                  <View style={[styles.infoRowDivider, darkMode && styles.infoRowDividerDark]} />
                )}
                <View style={styles.reviewItem}>
                  <View style={styles.reviewHeader}>
                    <Text style={[styles.reviewerName, darkMode && styles.reviewerNameDark]}>
                      {rev.reviewerName} ({rev.reviewerRole})
                    </Text>
                    <Text style={styles.reviewRating}>⭐ {rev.rating.toFixed(1)}</Text>
                  </View>
                  {rev.reviewText ? (
                    <Text style={[styles.reviewBody, darkMode && styles.reviewBodyDark]}>
                      {rev.reviewText}
                    </Text>
                  ) : null}
                  <Text style={[styles.reviewDate, darkMode && styles.reviewDateDark]}>
                    {new Date(rev.updatedAt || rev.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              </React.Fragment>
            ))
          )}
        </View>
      </ProfileOverview>
      {/* Edit Farmer Profile Modal */}
      {profile ? (
        <FarmerEditProfileModal
          visible={editModalVisible}
          profile={{
            full_name: profile.fullName || '',
            farm_name: (profile as any).farm_name || '',
            farm_size_acres: (profile as any).farm_size_acres?.toString() || '',
            phone: profile.phone || '',
            email: profile.email || '',
            district: (profile as any).district || '',
            province: (profile as any).province || '',
            address: (profile as any).address || '',
            latitude: (profile as any).latitude ?? null,
            longitude: (profile as any).longitude ?? null,
            bio: (profile as any).bio || '',
            avatar_url: profile.avatarUrl || undefined,
          }}
          isDark={darkMode}
          isSaving={isSavingProfile}
          onClose={() => setEditModalVisible(false)}
          onSave={handleSaveProfile}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB', // cream background
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  infoRowDivider: {
    height: 1,
    backgroundColor: '#F0F4F0',
    marginVertical: 4,
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#183821', // Dark forest green matching screenshot
    borderRadius: 22,
    padding: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  locationLeft: {
    flex: 1,
  },
  locationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  locationHeaderLabel: {
    fontSize: 12,
    color: '#B2CFB6',
    fontWeight: '600',
  },
  locationDistrictTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  locationProvinceTitle: {
    fontSize: 13,
    color: '#D4E4D7',
    marginTop: 2,
  },
  locationCoordsText: {
    fontSize: 11,
    color: '#90AF95',
    marginTop: 6,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  tabSectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#16351E',
    marginBottom: 12,
  },
  emptyTabText: {
    fontSize: 13,
    color: '#7A8F7E',
    textAlign: 'center',
    paddingVertical: 16,
  },
  productCropRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F2F5F2',
  },
  cropThumb: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#EAEAEA',
    marginRight: 12,
  },
  cropTextCol: {
    flex: 1,
  },
  cropTitleText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#16351E',
  },
  cropSubText: {
    fontSize: 12,
    color: '#5B7360',
    marginTop: 2,
  },
  cropStageText: {
    fontSize: 11,
    color: '#2E6838',
    fontWeight: '600',
    marginTop: 1,
  },
  reviewItem: {
    paddingVertical: 6,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewerName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16351E',
  },
  reviewRating: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C67912',
  },
  reviewBody: {
    fontSize: 12,
    color: '#4B6251',
    lineHeight: 18,
    marginTop: 4,
  },
  reviewDate: {
    fontSize: 10,
    color: '#8A9E8F',
    marginTop: 4,
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  infoCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.3,
  },
  infoRowDividerDark: {
    backgroundColor: '#263B2B',
  },
  locationCardDark: {
    borderColor: '#283D2C',
    borderWidth: 1,
  },
  tabSectionTitleDark: {
    color: '#F0F5F1',
  },
  emptyTabTextDark: {
    color: '#9CB3A0',
  },
  productCropRowDark: {
    borderBottomColor: '#263B2B',
  },
  cropTitleTextDark: {
    color: '#F0F5F1',
  },
  cropSubTextDark: {
    color: '#9CB3A0',
  },
  cropStageTextDark: {
    color: '#4ADE80',
  },
  reviewerNameDark: {
    color: '#F0F5F1',
  },
  reviewBodyDark: {
    color: '#CBD5E1',
  },
  reviewDateDark: {
    color: '#9CB3A0',
  },
});
