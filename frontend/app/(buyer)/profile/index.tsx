import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ImageBackground,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuyerEditProfileModal } from '../../../src/components/buyer/BuyerEditProfileModal';
import {
  formatCoordinates,
  getCurrentGpsLocation,
  getStaticMapUrl,
  openInNativeMaps,
  tryParseCoordinates,
} from '../../../src/services/location.service';
import { profilesService } from '../../../src/services/profiles.service';
import { formatRatingScore, ratingsService } from '../../../src/services/ratings.service';
import { setAuthState, useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';
import { BuyerProfile } from '../../../src/types/buyer.types';

type BuyerProfileTab = 'about' | 'activity' | 'business';

export default function BuyerProfileScreen() {
  const { user, profile: authProfile } = useAuth();
  const userName = authProfile?.full_name || user?.user_metadata?.full_name || 'Buyer';
  const userInitials =
    userName
      .split(' ')
      .filter(Boolean)
      .map((p: string) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'B';

  const [profile, setProfile] = useState<BuyerProfile>({
    id: user?.id || '',
    fullName: userName,
    initials: userInitials,
    isVerified: false,
    roleTitle: 'Wholesale Buyer',
    company: '',
    district: '',
    province: '',
    country: '',
    address: '',
    bio: '',
    ordersCount: 0,
    contractsCount: 0,
    kgSourced: '0 kg',
    trustScore: 85,
    trustScoreLabel: 'Verified Buyer',
    rating: 0,
    ratingCount: 0,
    trustScoreDetail: 'Active account on TraceRoot',
    trustDescription: 'New active buyer account',
    phone: authProfile?.phone || user?.phone || '',
    email: user?.email || '',
    businessType: 'Retailer / Wholesaler',
    registrationId: '',
  });
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [darkMode, setDarkMode] = useDarkMode();
  const [notifications, setNotifications] = useState(true);
  const [activeTab, setActiveTab] = useState<BuyerProfileTab>('about');

  useEffect(() => {
    let isMounted = true;
    if (user?.id) {
      profilesService
        .getBuyerProfile(user.id)
        .then((remote) => {
          if (isMounted && remote) {
            setProfile((prev) => ({
              ...prev,
              ...remote,
            }));
          }
        })
        .catch((err) => {
          console.warn('Failed to load buyer profile from Supabase:', err);
        });
      const unsubRatings = ratingsService.subscribeToUserRatings(user.id, () => {
        void profilesService.getBuyerProfile(user.id).then((remote) => {
          if (isMounted && remote) {
            setProfile((prev) => ({
              ...prev,
              ...remote,
            }));
          }
        });
      });
      return () => {
        isMounted = false;
        unsubRatings();
      };
    }
    return () => {
      isMounted = false;
    };
  }, [user]);

  const handleRefresh = async () => {
    if (!user?.id) return;
    setRefreshing(true);
    try {
      const remote = await profilesService.getBuyerProfile(user.id);
      if (remote) {
        setProfile((prev) => ({
          ...prev,
          ...remote,
        }));
      }
    } catch (err) {
      console.warn('Failed to refresh buyer profile from Supabase:', err);
    } finally {
      setRefreshing(false);
    }
  };

  const coords = tryParseCoordinates(profile.coordinates, profile.district);
  const effectiveLat = profile.latitude ?? coords?.latitude;
  const effectiveLng = profile.longitude ?? coords?.longitude;
  const hasCoordinates = effectiveLat !== undefined && effectiveLng !== undefined;
  const staticMapUrl = hasCoordinates
    ? getStaticMapUrl(effectiveLat, effectiveLng, 13, 260, 220)
    : null;
  const locationLabel =
    [profile.district, profile.province, profile.country].filter((s) => s && s.trim()).join(', ') ||
    'No location added';
  const displayCoords =
    profile.coordinates && profile.coordinates.trim()
      ? profile.coordinates.trim()
      : hasCoordinates
        ? formatCoordinates(effectiveLat, effectiveLng)
        : 'Tap Edit to add your location details';

  const handleOpenMap = () => {
    if (!hasCoordinates) {
      handleEditPress();
      return;
    }
    openInNativeMaps(
      effectiveLat,
      effectiveLng,
      profile.company || profile.fullName || 'Buyer Location'
    );
  };

  const handleEditPress = () => {
    setIsEditModalVisible(true);
  };

  const handleSaveProfile = async (
    updatedProfile: Partial<BuyerProfile>,
    localAvatarUri?: string,
    avatarBase64?: string
  ) => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Sign in again to update your profile.');
      return;
    }
    setIsSaving(true);
    try {
      const result = await profilesService.updateBuyerProfile(
        user.id,
        updatedProfile,
        localAvatarUri,
        avatarBase64
      );
      if (!result.success) {
        Alert.alert('Update Failed', result.error || 'Failed to update buyer profile.');
        return;
      }
      if (result.avatarUrl) updatedProfile.avatarUrl = result.avatarUrl;
      if (authProfile && updatedProfile.fullName) {
        setAuthState({ profile: {
          ...authProfile,
          full_name: updatedProfile.fullName,
          phone: updatedProfile.phone || null,
          avatar_url: updatedProfile.avatarUrl || null,
        } });
      }
      setProfile((prev) => ({
        ...prev,
        ...updatedProfile,
      }));
      setIsEditModalVisible(false);
      Alert.alert('Profile Updated', 'Your profile details have been saved successfully.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'An unexpected error occurred while saving.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateGpsLocation = async () => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in before updating your location.');
      return;
    }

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

      await handleSaveProfile({
        district: location.district || profile.district || '',
        province: location.province || profile.province || '',
        country: location.country || profile.country || '',
        address: location.address || '',
        coordinates: location.coordinates || '',
        latitude: location.latitude,
        longitude: location.longitude,
      });
    } catch (err) {
      console.warn('Failed to update buyer GPS location:', err);
      Alert.alert('Location Update Failed', 'Could not update your GPS location. Please try again.');
    } finally {
      setIsLocating(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of your TraceRoot account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: () => {
            router.replace('/(auth)/login');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, darkMode && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} />

      <View style={styles.headerRow}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={[styles.backButton, darkMode && styles.backButtonDark]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={darkMode ? '#F0F5F1' : '#1F2937'} />
        </TouchableOpacity>

        <View style={styles.titleContainer}>
          <Text style={[styles.subtitleText, darkMode && styles.subtitleTextDark]}>
            Your account
          </Text>
          <Text style={[styles.headerTitle, darkMode && styles.headerTitleDark]}>
            My Profile
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleEditPress}
          style={styles.editButton}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          <MaterialCommunityIcons name="square-edit-outline" size={15} color="#FFFFFF" />
          <Text style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={darkMode ? '#4ADE80' : '#436647'}
            colors={['#436647']}
          />
        }
      >
        {/* ========================================================
            2. HERO PROFILE CARD WITH HARVEST PHOTO BACKGROUND
           ======================================================== */}
        <View style={styles.heroCardContainer}>
          <ImageBackground
            source={{ uri: profile.heroBackgroundUrl || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=1000&q=80' }}
            style={styles.heroBackground}
            imageStyle={styles.heroBackgroundImage}
            resizeMode="cover"
          >
            {/* Dark green gradient scrim for contrast */}
            <View style={styles.heroOverlay}>
              {/* Top Row: Avatar & Bio Info */}
              <View style={styles.heroTopRow}>
                {/* Avatar with Verified Checkmark Badge */}
                <View style={styles.avatarWrapper}>
                  <Image
                    source={{ uri: profile.avatarUrl || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80' }}
                    style={styles.avatarImage}
                    resizeMode="cover"
                  />
                  <View style={styles.verifiedCheckBadge}>
                    <MaterialCommunityIcons name="check" size={13} color="#FFFFFF" />
                  </View>
                </View>

                {/* Name, Role & Location */}
                <View style={styles.heroInfoColumn}>
                  {/* Wholesale Buyer Pill */}
                  <View style={styles.roleBadge}>
                    <MaterialCommunityIcons name="basket-outline" size={12} color="#1D3524" />
                    <Text style={styles.roleBadgeText}>{profile.role || 'Wholesale Buyer'}</Text>
                  </View>

                  {/* Name */}
                  <Text style={styles.heroName} numberOfLines={1}>
                    {profile.fullName}
                  </Text>

                  {/* Location & Organization */}
                  {(profile.district?.trim() || profile.company?.trim()) ? (
                    <View style={styles.heroLocRow}>
                      <MaterialCommunityIcons name="map-marker-outline" size={13} color="#D4E3D8" />
                      <Text style={styles.heroLocText} numberOfLines={1}>
                        {[profile.district?.trim(), profile.company?.trim()].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Bio Paragraph */}
              <Text style={styles.bioText}>
                {profile.bio}
              </Text>

              {/* Frosted Glass / Translucent Stats Row */}
              <View style={styles.frostedStatsCard}>
                {/* Orders */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="basket-outline" size={15} color="#D4E2D8" />
                  <Text style={styles.statNumber}>{profile.ordersCount}</Text>
                  <Text style={styles.statLabel}>Orders</Text>
                </View>

                {/* Contracts */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="file-document-outline" size={15} color="#D4E2D8" />
                  <Text style={styles.statNumber}>{profile.contractsCount}</Text>
                  <Text style={styles.statLabel}>Contracts</Text>
                </View>

                {/* kg sourced */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="scale-balance" size={15} color="#D4E2D8" />
                  <Text style={styles.statNumber}>{profile.kgSourced}</Text>
                  <Text style={styles.statLabel}>kg sourced</Text>
                </View>

                {/* Rating */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="star-outline" size={15} color="#D4E2D8" />
                  <Text style={styles.statNumber}>{formatRatingScore(profile.rating)}</Text>
                  <Text style={styles.statLabel}>Rating</Text>
                </View>
              </View>
            </View>
          </ImageBackground>
        </View>

        <View style={styles.tabsRow}>
          {([
            ['about', 'About'],
            ['activity', 'Activity'],
            ['business', 'Business'],
          ] as const).map(([tab, label]) => {
            const isActive = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabPill,
                  isActive
                    ? darkMode
                      ? styles.tabPillActiveDark
                      : styles.tabPillActive
                    : darkMode
                      ? styles.tabPillInactiveDark
                      : styles.tabPillInactive,
                ]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    isActive
                      ? styles.tabPillTextActive
                      : darkMode
                        ? styles.tabPillTextInactiveDark
                        : styles.tabPillTextInactive,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === 'about' && (
          <>
        {/* ========================================================
            3. DEEP FOREST GREEN LOCATION CARD WITH REAL SMALL MAP
           ======================================================== */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={handleOpenMap}
          style={[styles.locationCard, darkMode && styles.locationCardDark]}
        >
          {/* Left Column info */}
          <View style={styles.locationContent}>
            <View style={styles.locationTagRow}>
              <MaterialCommunityIcons
                name="map-marker-radius-outline"
                size={15}
                color="#A6C5A8"
                style={styles.locPin}
              />
              <Text style={styles.locationTag}>Real Location</Text>
            </View>

            <Text style={styles.locationTitle}>{locationLabel}</Text>
            {(profile.company?.trim() || profile.province?.trim()) ? (
              <Text style={styles.locationSubtitle} numberOfLines={2}>
                {profile.company?.trim() || profile.province?.trim()}
              </Text>
            ) : null}
            <Text style={styles.coordinates}>{displayCoords}</Text>

            <View style={styles.openMapActionRow}>
              <Text style={styles.openMapActionText}>
                {hasCoordinates ? 'Open in Maps' : 'Add Location'}
              </Text>
              <MaterialCommunityIcons name="chevron-right" size={14} color="#A6C5A8" />
            </View>
          </View>

          {/* Right Column: Small Map Preview of Real Location */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleOpenMap}
            style={styles.miniMapContainer}
            accessibilityLabel={hasCoordinates ? 'Open small map in native maps' : 'Add location details'}
          >
            {staticMapUrl ? (
              <>
                <Image
                  source={{ uri: staticMapUrl }}
                  style={styles.miniMapImage}
                  resizeMode="cover"
                />
                <View style={styles.miniMapOverlay} />
                {/* Centered Location Pin Marker */}
                <View style={styles.miniMapPinWrapper}>
                  <View style={styles.miniMapPinPulse} />
                  <MaterialCommunityIcons name="map-marker" size={24} color="#F97316" />
                </View>
                {/* Small Map Tag Badge */}
                <View style={styles.miniMapBadge}>
                  <MaterialCommunityIcons name="open-in-new" size={10} color="#FFFFFF" style={{ marginRight: 2 }} />
                  <Text style={styles.miniMapBadgeText}>MAP</Text>
                </View>
              </>
            ) : (
              <View style={styles.miniMapPinWrapper}>
                <MaterialCommunityIcons name="map-marker-plus-outline" size={28} color="#A6C5A8" />
                <Text style={[styles.miniMapBadgeText, { marginTop: 4 }]}>SET</Text>
              </View>
            )}
          </TouchableOpacity>
        </TouchableOpacity>

        <View style={styles.gpsRefreshRow}>
          <TouchableOpacity
            style={[styles.gpsRefreshButton, darkMode && styles.gpsRefreshButtonDark]}
            onPress={handleUpdateGpsLocation}
            disabled={isLocating || isSaving}
            activeOpacity={0.8}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={darkMode ? '#4ADE80' : '#1B3220'} />
            ) : (
              <>
                <MaterialCommunityIcons
                  name="crosshairs-gps"
                  size={15}
                  color={darkMode ? '#4ADE80' : '#1B3220'}
                />
                <Text style={[styles.gpsRefreshButtonText, darkMode && styles.gpsRefreshButtonTextDark]}>
                  Use Current GPS
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* ========================================================
            5. CONTACT & BUSINESS DETAILS CARD
           ======================================================== */}
        <View style={[styles.detailsCard, darkMode && styles.detailsCardDark]}>
          {/* Phone */}
          <View style={[styles.detailRow, darkMode && styles.detailRowDark]}>
            <View style={styles.detailLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="chat-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>Phone</Text>
            </View>
            <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>{profile.phone}</Text>
          </View>

          {/* Email */}
          <View style={[styles.detailRow, darkMode && styles.detailRowDark]}>
            <View style={styles.detailLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="email-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>Email</Text>
            </View>
            <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>{profile.email}</Text>
          </View>

          {/* Business */}
          <View style={[styles.detailRow, darkMode && styles.detailRowDark]}>
            <View style={styles.detailLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="storefront-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>Business</Text>
            </View>
            <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>{profile.businessType}</Text>
          </View>

          {/* Reg. ID */}
          <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
            <View style={styles.detailLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="shield-check-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>Reg. ID</Text>
            </View>
            <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>{profile.registrationId || profile.regId || ' '}</Text>
          </View>
        </View>

        {/* ========================================================
            6. SETTINGS SECTION
           ======================================================== */}
        <Text style={[styles.sectionHeader, darkMode && styles.sectionHeaderDark]}>Settings</Text>
        <View style={[styles.settingsCard, darkMode && styles.settingsCardDark]}>
          {/* Dark Mode */}
          <View style={[styles.settingRow, darkMode && styles.settingRowDark]}>
            <View style={styles.settingLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="weather-sunny" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <View>
                <Text style={[styles.settingTitle, darkMode && styles.settingTitleDark]}>Dark mode</Text>
                <Text style={[styles.settingSubtitle, darkMode && styles.settingSubtitleDark]}>{darkMode ? 'On' : 'Off'}</Text>
              </View>
            </View>
            <Switch
              value={darkMode}
              onValueChange={setDarkMode}
              trackColor={{ false: darkMode ? '#2E4032' : '#E5E7EB', true: '#436647' }}
              thumbColor={Platform.OS === 'ios' ? undefined : '#FFFFFF'}
            />
          </View>

          {/* Notifications */}
          <View style={[styles.settingRow, darkMode && styles.settingRowDark]}>
            <View style={styles.settingLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="bell-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <View>
                <Text style={[styles.settingTitle, darkMode && styles.settingTitleDark]}>Notifications</Text>
                <Text style={[styles.settingSubtitle, darkMode && styles.settingSubtitleDark]}>Orders, contracts & alerts</Text>
              </View>
            </View>
            <Switch
              value={notifications}
              onValueChange={setNotifications}
              trackColor={{ false: darkMode ? '#2E4032' : '#E5E7EB', true: '#436647' }}
              thumbColor={Platform.OS === 'ios' ? undefined : '#FFFFFF'}
            />
          </View>

          {/* Language */}
          <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
            <View style={styles.settingLeft}>
              <View style={[styles.detailIconCircle, darkMode && styles.detailIconCircleDark]}>
                <MaterialCommunityIcons name="chat-processing-outline" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
              </View>
              <View>
                <Text style={[styles.settingTitle, darkMode && styles.settingTitleDark]}>Language</Text>
                <Text style={[styles.settingSubtitle, darkMode && styles.settingSubtitleDark]}>English</Text>
              </View>
            </View>
            <TouchableOpacity style={[styles.languagePill, darkMode && styles.languagePillDark]} activeOpacity={0.8}>
              <Text style={[styles.languagePillText, darkMode && styles.languagePillTextDark]}>English</Text>
              <MaterialCommunityIcons name="chevron-down" size={16} color={darkMode ? '#A6C5A8' : '#556D5B'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ========================================================
            7. LOG OUT BUTTON
           ======================================================== */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleLogout}
          style={[styles.logoutButton, darkMode && styles.logoutButtonDark]}
        >
          <MaterialCommunityIcons name="chevron-left" size={17} color={darkMode ? '#F87171' : '#C06637'} />
          <Text style={[styles.logoutButtonText, darkMode && styles.logoutButtonTextDark]}>Log out</Text>
        </TouchableOpacity>
          </>
        )}

        {activeTab === 'activity' && (
          <View style={[styles.detailsCard, darkMode && styles.detailsCardDark]}>
            <Text style={[styles.sectionHeader, darkMode && styles.sectionHeaderDark]}>
              Buyer Activity
            </Text>
            {[
              ['Orders', String(profile.ordersCount ?? 0)],
              ['Contracts', String(profile.contractsCount ?? 0)],
              ['Produce sourced', profile.kgSourced || '0 kg'],
              ['Partner rating', formatRatingScore(profile.rating)],
            ].map(([label, value], index) => (
              <View
                key={label}
                style={[
                  styles.detailRow,
                  darkMode && styles.detailRowDark,
                  index === 3 && { borderBottomWidth: 0 },
                ]}
              >
                <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>
                  {label}
                </Text>
                <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>
                  {value}
                </Text>
              </View>
            ))}
          </View>
        )}

        {activeTab === 'business' && (
          <View style={[styles.detailsCard, darkMode && styles.detailsCardDark]}>
            <Text style={[styles.sectionHeader, darkMode && styles.sectionHeaderDark]}>
              Business Details
            </Text>
            <View style={[styles.detailRow, darkMode && styles.detailRowDark]}>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>
                Business type
              </Text>
              <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>
                {profile.businessType || 'Not provided'}
              </Text>
            </View>
            <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
              <Text style={[styles.detailLabel, darkMode && styles.detailLabelDark]}>
                Registration
              </Text>
              <Text style={[styles.detailValue, darkMode && styles.detailValueDark]}>
                {profile.registrationId || profile.regId || 'Not provided'}
              </Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Edit Profile Modal */}
      <BuyerEditProfileModal
        visible={isEditModalVisible}
        profile={profile}
        isDark={darkMode}
        isSaving={isSaving}
        onClose={() => !isSaving && setIsEditModalVisible(false)}
        onSave={handleSaveProfile}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F4F1EA', // Warm organic ivory/cream matching design screenshot
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 115, // Space for the floating bottom navigation bar
  },

  /* 1. Header */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ECE6DB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  titleContainer: {
    flex: 1,
    alignItems: 'center',
  },
  subtitleText: {
    fontSize: 12,
    color: '#586E5B',
    fontWeight: '500',
    marginBottom: 2,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#16351E',
    letterSpacing: -0.3,
  },
  headerTitleDark: {
    color: '#E5EFE7',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  titleText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#152E1B',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  },
  highlightWrapper: {
    backgroundColor: '#DEE8DF',
    borderRadius: 6,
    paddingHorizontal: 4,
  },
  titleHighlightText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#152E1B',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  },
  editButton: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: '#1D3524',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  editButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  /* 2. Hero Profile Card */
  heroCardContainer: {
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EAE5DB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  heroBackground: {
    width: '100%',
  },
  heroBackgroundImage: {
    borderRadius: 24,
  },
  heroOverlay: {
    backgroundColor: 'rgba(18, 42, 23, 0.72)', // Rich forest green overlay
    padding: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    width: 72,
    height: 72,
    borderRadius: 22,
    position: 'relative',
    marginRight: 14,
  },
  avatarImage: {
    width: 72,
    height: 72,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#E5E7EB',
  },
  verifiedCheckBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  heroInfoColumn: {
    flex: 1,
  },
  roleBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  roleBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1D3524',
  },
  heroName: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    letterSpacing: 0.2,
  },
  heroLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  heroLocText: {
    fontSize: 12,
    color: '#DEE8E2',
    fontWeight: '500',
  },
  bioText: {
    fontSize: 12.5,
    color: '#EFF5F1',
    lineHeight: 18,
    marginTop: 12,
    marginBottom: 14,
    fontWeight: '400',
  },
  frostedStatsCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  statColumn: {
    alignItems: 'center',
    flex: 1,
  },
  statNumber: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    marginVertical: 2,
  },
  statLabel: {
    fontSize: 11,
    color: '#D4E2D8',
    fontWeight: '500',
  },

  /* 3. Deep Forest Green Location Card */
  locationCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#1B3220', // Forest dark matching Supplier & Buyer theme
    borderRadius: 24,
    marginBottom: 16,
    paddingHorizontal: 18,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#1B3220',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 3,
  },
  locationCardDark: {
    backgroundColor: '#152518',
    borderColor: '#243C28',
    borderWidth: 0.5,
  },
  gpsRefreshRow: {
    alignItems: 'flex-end',
    marginTop: -8,
    marginBottom: 10,
  },
  gpsRefreshButton: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#EEF3EE',
    borderWidth: 1,
    borderColor: '#D4E2D6',
  },
  gpsRefreshButtonDark: {
    backgroundColor: '#1C3122',
    borderColor: '#2D4B34',
  },
  gpsRefreshButtonText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#1B3220',
  },
  gpsRefreshButtonTextDark: {
    color: '#4ADE80',
  },
  locationContent: {
    flex: 1,
    zIndex: 2,
  },
  locationTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  locPin: {
    marginRight: 3,
  },
  locationTag: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#A6C5A8',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  locationTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    marginBottom: 2,
    letterSpacing: 0.2,
  },
  locationSubtitle: {
    fontSize: 12,
    color: '#D4E2D8',
    fontWeight: '400',
    marginBottom: 6,
    lineHeight: 16,
  },
  coordinates: {
    fontSize: 11,
    color: '#A6C5A8',
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  openMapActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  openMapActionText: {
    fontSize: 11.5,
    color: '#A6C5A8',
    fontWeight: '600',
  },

  /* Small Map Preview */
  miniMapContainer: {
    width: 104,
    height: 104,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    marginLeft: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: '#0F1E13',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMapImage: {
    width: '100%',
    height: '100%',
  },
  miniMapOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  miniMapPinWrapper: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMapPinPulse: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(249, 115, 22, 0.28)',
  },
  miniMapBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniMapBadgeText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },

  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#26542D',
  },
  tabPillActiveDark: {
    backgroundColor: '#2E7D32',
  },
  tabPillInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4DD',
  },
  tabPillInactiveDark: {
    backgroundColor: '#1B2A1F',
    borderWidth: 1,
    borderColor: '#293E2E',
  },
  tabPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  tabPillTextInactive: {
    color: '#46624C',
  },
  tabPillTextInactiveDark: {
    color: '#A0B7A4',
  },

  /* 5. Contact & Business Details Card */
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#ECE9E2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: '#F2EFEB',
  },
  detailLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  detailIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F0F4F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontSize: 13,
    color: '#526756',
    fontWeight: '500',
  },
  detailValue: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
    color: '#1C3120',
    textAlign: 'right',
  },

  /* 6. Settings Section */
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    color: '#687A6C',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  settingsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ECE9E2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: '#F2EFEB',
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  settingTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1F3122',
  },
  settingSubtitle: {
    fontSize: 11.5,
    color: '#768779',
    marginTop: 1,
  },
  languagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FAF7F1',
    borderWidth: 1,
    borderColor: '#D8D1C3',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  languagePillText: {
    fontSize: 12,
    color: '#283C2A',
    fontWeight: '600',
  },

  /* 8. Log out Button */
  logoutButton: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#F0D5C3',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    marginBottom: 16,
  },
  logoutButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C06637',
  },

  /* Dark Mode Overrides */
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  backButtonDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  subtitleTextDark: {
    color: '#98B39B',
  },
  titleTextDark: {
    color: '#F0F5F1',
  },
  highlightWrapperDark: {
    backgroundColor: '#203924',
  },
  titleHighlightTextDark: {
    color: '#4ADE80',
  },
  detailsCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  detailRowDark: {
    borderColor: '#243928',
  },
  detailIconCircleDark: {
    backgroundColor: '#203924',
  },
  detailLabelDark: {
    color: '#98B39B',
  },
  detailValueDark: {
    color: '#F0F5F1',
  },
  sectionHeaderDark: {
    color: '#98B39B',
  },
  settingsCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  settingRowDark: {
    borderColor: '#243928',
  },
  settingTitleDark: {
    color: '#F0F5F1',
  },
  settingSubtitleDark: {
    color: '#98B39B',
  },
  languagePillDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  languagePillTextDark: {
    color: '#98B39B',
  },
  logoutButtonDark: {
    borderColor: '#4A2B20',
    backgroundColor: '#1F1714',
  },
  logoutButtonTextDark: {
    color: '#F87171',
  },
});
