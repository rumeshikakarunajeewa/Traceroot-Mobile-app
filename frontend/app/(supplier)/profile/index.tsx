import { validateProfileInputs } from '@/utils/profileValidation';
import { ProfileOverview } from '@/components/ProfileOverview';
import { supabase } from '@/lib/supabase';
import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal } from '@/components/ui/Popup';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState, useEffect, useCallback } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { useLanguage } from '../../../src/i18n/languageStore';
import { useSupplierProfile, loadSupplierProfile } from '../../../src/store/supplierProfileStore';
import { toggleDarkMode, useDarkMode } from '../../../src/store/uiStore';
import { authService } from '../../../src/services/auth.service';
import { setAuthState } from '../../../src/store/authStore';
import {
  tryParseCoordinates,
  getStaticMapUrl,
  openInNativeMaps,
  formatCoordinates,
  getCurrentGpsLocation,
  resolveDistrictInfo,
} from '../../../src/services/location.service';
import {
  ratingsService,
  formatRatingScore,
  UserRatingItem,
} from '../../../src/services/ratings.service';


const GREENHOUSE_BG = require('../../../assets/images/supplier_profile_greenhouse.jpg');

export default function SupplierProfileScreen() {
  const [isDark] = useDarkMode();
  const [profile, updateProfile] = useSupplierProfile();
  const { t } = useLanguage();

  // Active navigation tab
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [request, setRequest] = useState<{ status: string; reviewer_notes: string | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!detailsOpen || !profile.id || profile.isVerified) return;
    let active = true;
    void supabase.from('verification_requests')
      .select('status, reviewer_notes')
      .eq('user_id', profile.id).eq('role', 'supplier')
      .order('submitted_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data, error }) => {
        if (active) setRequest(error ? { status: 'unavailable', reviewer_notes: null } :
          data ?? { status: 'none', reviewer_notes: null });
      });
    return () => { active = false; };
  }, [detailsOpen, profile.id, profile.isVerified]);

  const submitVerification = async () => {
    const number = profile.licence?.trim();
    if (!number) {
      Alert.alert('Business registration required', 'Add your licence or BR number in Edit Profile first.');
      return;
    }
    if (submitting || !profile.id || profile.isVerified || request?.status === 'pending') return;
    setSubmitting(true);
    try {
      const { error } = await supabase.from('verification_requests').insert({
        user_id: profile.id,
        role: 'supplier',
        document_type: 'business_registration',
        document_number: number,
      });
      if (error) throw error;
      setRequest({ status: 'pending', reviewer_notes: null });
    } catch {
      Alert.alert('Could not submit request', 'Check your connection and reopen Documents to see the latest status.');
    } finally {
      setSubmitting(false);
    }
  };

  const [reviews, setReviews] = useState<UserRatingItem[]>([]);
  const [liveRating, setLiveRating] = useState<number>(profile.rating ?? 0);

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
      void loadSupplierProfile(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [profile.id, loadRatings]);

  // Edit Modal State
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAvatarUri, setSelectedAvatarUri] = useState<string | null>(null);
  const [selectedAvatarBase64, setSelectedAvatarBase64] = useState<string | null>(null);

  const [editCompanyName, setEditCompanyName] = useState(profile.name || '');
  const [editContactName, setEditContactName] = useState(profile.contactName || '');
  const [editPhone, setEditPhone] = useState(profile.phone || '');
  const [editEmail, setEditEmail] = useState(profile.email || '');
  const [editStore, setEditStore] = useState(profile.store || '');
  const [editDistrict, setEditDistrict] = useState(profile.district || '');
  const [editProvince, setEditProvince] = useState(profile.province || '');
  const [editCoordinates, setEditCoordinates] = useState(profile.coordinates || '');
  const [editLatitude, setEditLatitude] = useState<number | undefined>(profile.latitude);
  const [editLongitude, setEditLongitude] = useState<number | undefined>(profile.longitude);
  const [isLocating, setIsLocating] = useState(false);
  const [editLicence, setEditLicence] = useState(profile.licence || '');
  const [editBio, setEditBio] = useState(profile.bio || '');


  // Resolved location metrics for main screen
  const coords = tryParseCoordinates(profile.coordinates, profile.district);
  const effectiveLat = profile.latitude ?? coords?.latitude;
  const effectiveLng = profile.longitude ?? coords?.longitude;
  const hasCoordinates = effectiveLat !== undefined && effectiveLng !== undefined;
  const staticMapUrl = hasCoordinates
    ? getStaticMapUrl(effectiveLat, effectiveLng, 13, 260, 220)
    : null;
  const locationLabel =
    [profile.district, profile.province, profile.country]
      .filter((s) => s && s.trim() && s !== ' ')
      .join(', ') ||
    profile.district?.trim() ||
    'No location added';
  const displayCoords =
    profile.coordinates && profile.coordinates.trim() && profile.coordinates !== ' '
      ? profile.coordinates.trim()
      : hasCoordinates
      ? formatCoordinates(effectiveLat, effectiveLng)
      : 'Tap Edit to add your location details';

  const handleOpenMap = () => {
    if (!hasCoordinates) {
      handleOpenEdit();
      return;
    }
    openInNativeMaps(
      effectiveLat,
      effectiveLng,
      profile.name || profile.contactName || 'Supplier Location'
    );
  };

  // Preview coordinates for edit modal live map preview
  const modalCoords = tryParseCoordinates(editCoordinates, editDistrict);
  const previewLat = editLatitude ?? modalCoords?.latitude;
  const previewLng = editLongitude ?? modalCoords?.longitude;
  const hasPreviewCoords = previewLat !== undefined && previewLng !== undefined;
  const previewMapUrl = hasPreviewCoords
    ? getStaticMapUrl(previewLat, previewLng, 13, 200, 160)
    : null;

  const handleOpenEdit = () => {
    setEditCompanyName(profile.name?.trim() || '');
    setEditContactName(profile.contactName?.trim() || '');
    setEditPhone(profile.phone?.trim() || '');
    setEditEmail(profile.email?.trim() || '');
    setEditStore(profile.store?.trim() || profile.address?.trim() || '');
    setEditDistrict(profile.district?.trim() || '');
    setEditProvince(profile.province?.trim() || '');
    setEditCoordinates(profile.coordinates?.trim() || '');
    setEditLatitude(profile.latitude);
    setEditLongitude(profile.longitude);
    setEditLicence(profile.licence?.trim() || '');
    setEditBio(profile.bio?.trim() || '');
    setSelectedAvatarUri(null);
    setSelectedAvatarBase64(null);
    setIsEditModalVisible(true);
  };

  const handleDetectLocation = async () => {
    setIsLocating(true);
    const result = await getCurrentGpsLocation();
    setIsLocating(false);

    if (result.success && result.latitude && result.longitude) {
      setEditLatitude(result.latitude);
      setEditLongitude(result.longitude);
      if (result.coordinates) setEditCoordinates(result.coordinates);
      if (result.district) setEditDistrict(result.district);
      if (result.province) setEditProvince(result.province);
      if (result.address && !editStore) setEditStore(result.address);
      Alert.alert(
        'GPS Location Detected',
        `Updated to ${result.district || 'Location'}${result.province ? ', ' + result.province : ''}\nCoordinates: ${result.coordinates || ''}`
      );
    } else {
      Alert.alert(
        'Location Detection Failed',
        result.error || 'Could not access GPS location. Please check device permissions.'
      );
    }
  };

  const handleUpdateGpsLocation = async () => {
    if (!profile.id) {
      Alert.alert('Profile Not Ready', 'Please wait for your supplier profile to finish loading.');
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

      const result = await updateProfile({
        district: location.district || profile.district,
        province: location.province || profile.province,
        country: location.country || profile.country,
        coordinates: location.coordinates || '',
        latitude: location.latitude,
        longitude: location.longitude,
        address: location.address || profile.address,
        store: location.address || profile.store,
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
      console.warn('Failed to update supplier GPS location:', err);
      Alert.alert('Location Update Failed', 'Could not update your GPS location. Please try again.');
    } finally {
      setIsLocating(false);
    }
  };

  const handlePickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Permission Needed',
          'Please allow photo library access in device settings to change your avatar.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSelectedAvatarUri(result.assets[0].uri);
        setSelectedAvatarBase64(result.assets[0].base64 || null);
      }
    } catch (err) {
      console.warn('Error selecting image from gallery:', err);
    }
  };

  const handleTakePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Permission Needed',
          'Please allow camera access in device settings to take a profile photo.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSelectedAvatarUri(result.assets[0].uri);
        setSelectedAvatarBase64(result.assets[0].base64 || null);
      }
    } catch (err) {
      console.warn('Error taking photo:', err);
    }
  };

  const handlePhotoOptions = () => {
    Alert.alert('Profile Photo', 'Choose an option to update your profile photo', [
      { text: 'Choose from Gallery', onPress: handlePickImage },
      { text: 'Take Photo', onPress: handleTakePhoto },
      ...(selectedAvatarUri || profile.avatarUrl
        ? [
            {
              text: 'Remove Photo',
              style: 'destructive' as const,
              onPress: () => {
                setSelectedAvatarUri('');
                setSelectedAvatarBase64(null);
              },
            },
          ]
        : []),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSaveProfile = async () => {
    const validationError = validateProfileInputs({
      company: editCompanyName,
      contactName: editContactName,
      phone: editPhone,
      email: editEmail,
      district: editDistrict,
      province: editProvince,
      address: editStore,
      licence: editLicence,
      bio: editBio,
    }, 'company');
    if (validationError) {
      Alert.alert('Check profile details', validationError);
      return;
    }

    const hasPhotoRemoval = selectedAvatarUri === '';
    const hasNewLocalPhoto = Boolean(selectedAvatarUri && selectedAvatarUri !== '');

    setIsSaving(true);
    const res = await updateProfile(
      {
        name: editCompanyName.trim(),
        contactName: editContactName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        store: editStore.trim(),
        address: editStore.trim(),
        district: editDistrict.trim(),
        province: editProvince.trim(),
        coordinates: editCoordinates.trim(),
        latitude: editLatitude,
        longitude: editLongitude,
        licence: editLicence.trim(),
        bio: editBio.trim(),
        avatarUrl: hasPhotoRemoval ? undefined : (hasNewLocalPhoto ? selectedAvatarUri! : profile.avatarUrl),
      },
      hasNewLocalPhoto ? selectedAvatarUri! : undefined,
      hasNewLocalPhoto && selectedAvatarBase64 ? selectedAvatarBase64 : undefined
    );
    setIsSaving(false);

    if (res.success) {
      const session = await authService.getSession();
      if (session?.user?.id) {
        setAuthState({
          profile: {
            id: session.user.id,
            role: 'supplier',
            full_name: editContactName.trim() || editCompanyName.trim(),
            email: session.user.email || '',
            phone: editPhone.trim() || null,
            avatar_url: hasPhotoRemoval ? null : res.avatarUrl || profile.avatarUrl?.uri || null,
          },
        });
      }
      setIsEditModalVisible(false);
      Alert.alert('Profile Updated', 'Your supplier profile has been successfully saved.');
    } else {
      Alert.alert('Update Failed', res.error || 'Failed to update supplier profile.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSupplierProfile(true);
    setRefreshing(false);
  };

  const handleLogOut = () => {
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
      const confirmText = `${t('logOutConfirmTitle')}\n\n${t('logOutConfirmMessage')}`;
      if (typeof window !== 'undefined' && window.confirm && window.confirm(confirmText)) {
        performLogout();
      }
      return;
    }

    Alert.alert(t('logOutConfirmTitle'), t('logOutConfirmMessage'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('logOut'),
        style: 'destructive',
        onPress: performLogout,
      },
    ]);
  };


  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ProfileOverview
        dark={isDark}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEdit={handleOpenEdit}
        name={profile.name || profile.contactName || 'Supplier'}
        avatar={typeof profile.avatarUrl === 'string' ? { uri: profile.avatarUrl } : profile.avatarUrl}
        background={GREENHOUSE_BG}
        role={profile.isVerified ? t('verifiedSupplier') : 'Supplier'}
        verified={profile.isVerified}
        subtitle={[profile.district?.trim(), t('buyBackPartner')].filter(Boolean).join(' · ')}
        bio={profile.bio}
        stats={[
          { icon: 'package-variant-closed', label: t('products'), value: profile.productsCount },
          { icon: 'account-group-outline', label: t('farmers'), value: profile.farmersCount },
          { icon: 'star-outline', label: t('rating'), value: formatRatingScore(reviews.length > 0 ? liveRating : profile.rating) },
        ]}
        details={[
          { icon: 'phone-outline', label: t('phone'), value: profile.phone },
          { icon: 'email-outline', label: t('email'), value: profile.email },
          { icon: 'storefront-outline', label: t('store'), value: profile.store },
          { icon: 'shield-check-outline', label: t('licence'), value: profile.licence },
        ]}
        locating={isLocating || isSaving}
        onExpand={setDetailsOpen}
        notifications={profile.notificationsEnabled}
        onDarkMode={() => toggleDarkMode()}
        onNotifications={value => updateProfile({ notificationsEnabled: value })}
        onLogout={handleLogOut}
        onLocate={handleUpdateGpsLocation}
        location={
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={handleOpenMap}
            style={[styles.locationCard, isDark && styles.locationCardDark]}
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
              {(profile.store?.trim() || profile.address?.trim()) ? (
                <Text style={styles.locationSubtitle} numberOfLines={2}>
                  {profile.store?.trim() || profile.address?.trim()}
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
        }
      >
        <View style={[styles.detailsCard, isDark && styles.detailsCardDark]}>
          <Text style={[styles.settingsSectionTitle, isDark && styles.settingsSectionTitleDark]}>
            {t('products')}
          </Text>
          <View style={styles.detailsRow}>
            <Text style={[styles.detailsLabel, isDark && styles.detailsLabelDark]}>
              Listed products
            </Text>
            <Text style={[styles.detailsValue, isDark && styles.detailsValueDark]}>
              {profile.productsCount}
            </Text>
          </View>
          <View style={styles.detailsRow}>
            <Text style={[styles.detailsLabel, isDark && styles.detailsLabelDark]}>
              Partner farmers
            </Text>
            <Text style={[styles.detailsValue, isDark && styles.detailsValueDark]}>
              {profile.farmersCount}
            </Text>
          </View>
        </View>
        <View style={[styles.detailsCard, isDark && styles.detailsCardDark]}>
          <Text
            style={[
              styles.settingsSectionTitle,
              isDark && styles.settingsSectionTitleDark,
              { marginBottom: 10 },
            ]}
          >
            Farmer Ratings & Reviews ({reviews.length})
          </Text>
          {reviews.length === 0 ? (
            <Text style={[styles.settingSubtitle, isDark && styles.settingSubtitleDark]}>
              No reviews yet.
            </Text>
          ) : (
            reviews.map((rev, idx) => (
              <React.Fragment key={rev.id}>
                {idx > 0 && (
                  <View style={[styles.detailsDivider, isDark && styles.detailsDividerDark]} />
                )}
                <View style={{ paddingVertical: 8 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 4,
                    }}
                  >
                    <Text style={[styles.detailsValue, isDark && styles.detailsValueDark]}>
                      {rev.reviewerName} ({rev.reviewerRole})
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#D97706' }}>
                      ★ {rev.rating.toFixed(1)}
                    </Text>
                  </View>
                  {rev.reviewText ? (
                    <Text style={[styles.settingSubtitle, isDark && styles.settingSubtitleDark]}>
                      {rev.reviewText}
                    </Text>
                  ) : null}
                </View>
              </React.Fragment>
            ))
          )}
        </View>
        <View style={[styles.detailsCard, isDark && styles.detailsCardDark]}>
          <Text style={[styles.settingsSectionTitle, isDark && styles.settingsSectionTitleDark]}>
            {t('tabDocuments')}
          </Text>
          <View style={styles.detailsRow}>
            <Text style={[styles.detailsLabel, isDark && styles.detailsLabelDark]}>
              Business licence
            </Text>
            <Text style={[styles.detailsValue, isDark && styles.detailsValueDark]}>
              {profile.licence || 'Not provided'}
            </Text>
          </View>
          <View style={styles.detailsRow}>
            <Text style={[styles.detailsLabel, isDark && styles.detailsLabelDark]}>
              Verification
            </Text>
            <Text style={[styles.detailsValue, isDark && styles.detailsValueDark]}>
              {profile.isVerified ? 'Verified' : !request ? 'Loading...' :
                request.status === 'pending' ? 'Pending' :
                request.status === 'more_info_needed' ? 'More information needed' :
                request.status === 'rejected' ? 'Rejected' :
                request.status === 'unavailable' ? 'Unavailable' : 'Not verified'}
            </Text>
          </View>
          {!profile.isVerified && request && request.status !== 'unavailable' && request.status !== 'pending' && (
            <>
              {request.reviewer_notes && request.status !== 'approved' && (
                <Text style={[styles.detailsLabel, isDark && styles.detailsLabelDark]}>{request.reviewer_notes}</Text>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submitting}
                onPress={submitVerification}
                style={{ backgroundColor: '#275739', padding: 14, borderRadius: 12, marginTop: 12 }}>
                <Text style={{ textAlign: 'center', color: 'white', fontWeight: '600' }}>
                  {submitting ? 'Submitting...' : 'Request verification'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ProfileOverview>

      {/* EDIT PROFILE MODAL */}
      <Modal
        visible={isEditModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!isSaving) {
            setIsEditModalVisible(false);
          }
        }}
      >
        <SafeAreaView
          style={[
            styles.modalSafeArea,
            isDark && styles.modalSafeAreaDark,
          ]}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            {/* Modal Header */}
            <View
              style={[
                styles.modalHeader,
                isDark && styles.modalHeaderDark,
              ]}
            >
              <Text
                style={[
                  styles.modalHeaderTitle,
                  isDark && styles.modalHeaderTitleDark,
                ]}
              >
                {t('editSupplierProfile')}
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => !isSaving && setIsEditModalVisible(false)}
                disabled={isSaving}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialCommunityIcons
                  name="close"
                  size={24}
                  color={isDark ? '#F0F5F1' : '#162C1A'}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalContent}
              contentContainerStyle={{ paddingBottom: 40 }}
              showsVerticalScrollIndicator={false}
            >
              {/* Avatar Section */}
              <View style={styles.modalAvatarSection}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handlePhotoOptions}
                  style={styles.modalAvatarWrapper}
                >
                  {selectedAvatarUri === '' ? (
                    <View style={[styles.modalAvatarPlaceholder, isDark && styles.modalAvatarPlaceholderDark]}>
                      <Text style={[styles.modalAvatarInitials, isDark && styles.modalAvatarInitialsDark]}>
                        {(editCompanyName || editContactName || 'TR').trim().substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  ) : selectedAvatarUri ? (
                    <Image source={{ uri: selectedAvatarUri }} style={styles.modalAvatarImage} />
                  ) : profile.avatarUrl ? (
                    <Image
                      source={typeof profile.avatarUrl === 'string' ? { uri: profile.avatarUrl } : profile.avatarUrl}
                      style={styles.modalAvatarImage}
                    />
                  ) : (
                    <View style={[styles.modalAvatarPlaceholder, isDark && styles.modalAvatarPlaceholderDark]}>
                      <Text style={[styles.modalAvatarInitials, isDark && styles.modalAvatarInitialsDark]}>
                        {(editCompanyName || editContactName || 'TR').trim().substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.modalCameraBadge, isDark && styles.modalCameraBadgeDark]}>
                    <MaterialCommunityIcons name="camera" size={15} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handlePhotoOptions}
                  style={styles.modalChangePhotoBtn}
                  disabled={isSaving}
                >
                  <Text style={[styles.modalChangePhotoText, isDark && styles.modalChangePhotoTextDark]}>
                    Change Profile Photo
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Field: Store / Company Name */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  {t('companyName') || 'Store / Business Name'} <Text style={styles.requiredStar}>*</Text>
                </Text>
                <TextInput
                  value={editCompanyName}
                  onChangeText={setEditCompanyName}
                  placeholder="e.g. AgriSupply Co."
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Field: Contact Person Full Name */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  Contact Person Full Name
                </Text>
                <TextInput
                  value={editContactName}
                  onChangeText={setEditContactName}
                  placeholder="e.g. Ruwan Silva"
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Field: Phone */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  {t('phoneNumber')}
                </Text>
                <TextInput
                  value={editPhone}
                  onChangeText={setEditPhone}
                  placeholder="+94 81 222 4410"
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  keyboardType="phone-pad"
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Field: Email */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  Contact email
                </Text>
                <TextInput
                  value={editEmail}
                  onChangeText={setEditEmail}
                  placeholder="sales@agrisupply.lk"
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Location Section Header Row with GPS Button */}
              <View style={styles.modalSectionHeaderRow}>
                <Text style={[styles.modalSectionTitle, isDark && styles.modalSectionTitleDark]}>
                  Location & Coordinates
                </Text>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleDetectLocation}
                  disabled={isLocating}
                  style={[styles.gpsButton, isDark && styles.gpsButtonDark]}
                >
                  {isLocating ? (
                    <ActivityIndicator size="small" color={isDark ? '#4ADE80' : '#1C3723'} />
                  ) : (
                    <>
                      <MaterialCommunityIcons
                        name="crosshairs-gps"
                        size={14}
                        color={isDark ? '#4ADE80' : '#1C3723'}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={[styles.gpsButtonText, isDark && styles.gpsButtonTextDark]}>
                        Use Current GPS
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              {/* District & Province Row */}
              <View style={styles.rowTwoCols}>
                <View style={[styles.modalFieldGroup, { flex: 1 }]}>
                  <Text style={[styles.modalLabel, isDark && styles.modalLabelDark]}>
                    District
                  </Text>
                  <TextInput
                    value={editDistrict}
                    onChangeText={(text) => {
                      setEditDistrict(text);
                      const info = resolveDistrictInfo(text);
                      if (info) {
                        setEditLatitude(info.lat);
                        setEditLongitude(info.lng);
                        setEditCoordinates(formatCoordinates(info.lat, info.lng));
                        if (!editProvince || editProvince.trim() === '' || editProvince === 'Western Province') {
                          setEditProvince(info.province);
                        }
                      }
                    }}
                    placeholder="e.g. Kandy"
                    placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                    style={[
                      styles.modalInput,
                      isDark && styles.modalInputDark,
                    ]}
                  />
                </View>

                <View style={[styles.modalFieldGroup, { flex: 1 }]}>
                  <Text style={[styles.modalLabel, isDark && styles.modalLabelDark]}>
                    Province
                  </Text>
                  <TextInput
                    value={editProvince}
                    onChangeText={setEditProvince}
                    placeholder="e.g. Central"
                    placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                    style={[
                      styles.modalInput,
                      isDark && styles.modalInputDark,
                    ]}
                  />
                </View>
              </View>

              {/* Field: Store Address */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  {t('storeLocation') || 'Store / Warehouse Address'}
                </Text>
                <TextInput
                  value={editStore}
                  onChangeText={setEditStore}
                  placeholder="e.g. 142 Peradeniya Rd, Kandy"
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Coordinates & Map Preview Banner */}
              <View style={[styles.modalMapPreviewBox, isDark && styles.modalMapPreviewBoxDark]}>
                <View style={styles.modalMapThumbnailContainer}>
                  {previewMapUrl ? (
                    <>
                      <Image
                        source={{ uri: previewMapUrl }}
                        style={styles.modalMapThumbnail}
                        resizeMode="cover"
                      />
                      <MaterialCommunityIcons
                        name="map-marker"
                        size={20}
                        color="#F97316"
                        style={styles.modalMapMarkerIcon}
                      />
                    </>
                  ) : (
                    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                      <MaterialCommunityIcons
                        name="map-marker-plus-outline"
                        size={22}
                        color={isDark ? '#6E8572' : '#7D8E80'}
                      />
                    </View>
                  )}
                </View>
                <View style={styles.modalMapPreviewTextCol}>
                  <Text style={[styles.modalMapCoordsLabel, isDark && styles.modalMapCoordsLabelDark]}>
                    GPS Coordinates:
                  </Text>
                  <Text style={[styles.modalMapCoordsVal, isDark && styles.modalMapCoordsValDark]}>
                    {editCoordinates ||
                      (hasPreviewCoords
                        ? formatCoordinates(previewLat, previewLng)
                        : 'Not set — enter district or use GPS')}
                  </Text>
                </View>
              </View>

              {/* Field: Licence / BR Number */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  Licence / BR Number
                </Text>
                <TextInput
                  value={editLicence}
                  onChangeText={setEditLicence}
                  placeholder="e.g. BR-2024-KND-089"
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  style={[
                    styles.modalInput,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Field: Bio */}
              <View style={styles.modalFieldGroup}>
                <Text
                  style={[
                    styles.modalLabel,
                    isDark && styles.modalLabelDark,
                  ]}
                >
                  {t('aboutDescription')}
                </Text>
                <TextInput
                  value={editBio}
                  onChangeText={setEditBio}
                  placeholder="Describe your agricultural supply business..."
                  placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
                  multiline
                  numberOfLines={4}
                  style={[
                    styles.modalInput,
                    styles.modalTextArea,
                    isDark && styles.modalInputDark,
                  ]}
                />
              </View>

              {/* Save Button */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={handleSaveProfile}
                disabled={isSaving}
                style={[
                  styles.modalSaveButton,
                  isDark && styles.modalSaveButtonDark,
                  isSaving && { opacity: 0.7 },
                ]}
              >
                {isSaving ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.modalSaveButtonText}>Saving...</Text>
                  </View>
                ) : (
                  <Text style={styles.modalSaveButtonText}>{t('saveChanges')}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const serifFont = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB', // Warm natural linen cream matching Figma
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  locationTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  /* DEEP FOREST GREEN LOCATION CARD */
  locationCard: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#1B3220', // Forest dark matching Buyer profile
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#0E2413',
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
  locationContent: {
    flex: 1,
    zIndex: 2,
  },
  locPin: {
    marginRight: 3,
  },
  locationTag: {
    fontSize: 12,
    color: '#A6C5A8',
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  locationTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: serifFont,
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  locationSubtitle: {
    fontSize: 12.5,
    color: '#D0DFD2',
    fontWeight: '400',
    marginBottom: 6,
  },
  coordinates: {
    fontSize: 11,
    color: '#9AB89D',
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
    letterSpacing: 0.3,
  },
  openMapActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  openMapActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#A6C5A8',
    marginRight: 2,
  },
  miniMapContainer: {
    width: 106,
    height: 94,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0F2314',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  miniMapImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  miniMapOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 35, 20, 0.15)',
  },
  miniMapPinWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniMapPinPulse: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(249, 115, 22, 0.25)',
  },
  miniMapBadge: {
    position: 'absolute',
    bottom: 5,
    right: 5,
    backgroundColor: 'rgba(21, 46, 27, 0.85)',
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniMapBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  /* DETAILS CARD */
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#ECE6DC',
    padding: 14,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  detailsCardDark: {
    backgroundColor: '#16271A',
    borderColor: '#263D2B',
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  detailsLabel: {
    fontSize: 13,
    color: '#718573',
    flex: 1,
  },
  detailsLabelDark: {
    color: '#8EA491',
  },
  detailsValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1C3723',
  },
  detailsValueDark: {
    color: '#F0F5F1',
  },
  detailsDivider: {
    height: 1,
    backgroundColor: '#EFEAE0',
    marginVertical: 4,
  },
  detailsDividerDark: {
    backgroundColor: '#223826',
  },
  modalSectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 8,
  },
  modalSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: serifFont,
  },
  modalSectionTitleDark: {
    color: '#F0F5F1',
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF3EE',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D4E2D6',
  },
  gpsButtonDark: {
    backgroundColor: '#1C3122',
    borderColor: '#2D4B34',
  },
  gpsButtonText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#1B3220',
  },
  gpsButtonTextDark: {
    color: '#4ADE80',
  },
  rowTwoCols: {
    flexDirection: 'row',
    gap: 12,
  },
  modalMapPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3EFE6',
    borderRadius: 14,
    padding: 10,
    marginTop: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E6E0D2',
  },
  modalMapPreviewBoxDark: {
    backgroundColor: '#16271A',
    borderColor: '#263D2B',
  },
  modalMapThumbnailContainer: {
    width: 60,
    height: 50,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#102214',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  modalMapThumbnail: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  modalMapMarkerIcon: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 2,
  },
  modalMapPreviewTextCol: {
    flex: 1,
  },
  modalMapCoordsLabel: {
    fontSize: 10.5,
    color: '#556E58',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  modalMapCoordsLabelDark: {
    color: '#8EA491',
  },
  modalMapCoordsVal: {
    fontSize: 12,
    color: '#1C3723',
    fontWeight: '600',
    marginTop: 1,
    fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
  },
  modalMapCoordsValDark: {
    color: '#F0F5F1',
  },
  settingsSectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#718573',
    marginBottom: 10,
    letterSpacing: 0.1,
  },
  settingsSectionTitleDark: {
    color: '#95AB98',
  },
  settingSubtitle: {
    fontSize: 12,
    color: '#718573',
  },
  settingSubtitleDark: {
    color: '#8EA491',
  },
  /* MODAL */
  modalSafeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB',
  },
  modalSafeAreaDark: {
    backgroundColor: '#0E1710',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#ECE6DC',
  },
  modalHeaderDark: {
    backgroundColor: '#16271A',
    borderBottomColor: '#263D2B',
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: serifFont,
    color: '#1C3723',
  },
  modalHeaderTitleDark: {
    color: '#F0F5F1',
  },
  modalContent: {
    padding: 16,
  },
  modalFieldGroup: {
    marginBottom: 14,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B614E',
    marginBottom: 6,
  },
  modalLabelDark: {
    color: '#95AB98',
  },
  modalInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14.5,
    color: '#1C3723',
    borderWidth: 1,
    borderColor: '#DFD8CC',
  },
  modalInputDark: {
    backgroundColor: '#101F14',
    borderColor: '#29432F',
    color: '#F0F5F1',
  },
  modalTextArea: {
    minHeight: 80,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  modalSaveButton: {
    backgroundColor: '#1C3723',
    borderRadius: 26,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    shadowColor: '#1C3723',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  modalSaveButtonDark: {
    backgroundColor: '#264B30',
  },
  modalSaveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  modalAvatarSection: {
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 6,
  },
  modalAvatarWrapper: {
    position: 'relative',
    width: 90,
    height: 90,
    borderRadius: 28,
  },
  modalAvatarImage: {
    width: 90,
    height: 90,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#1C3723',
  },
  modalAvatarPlaceholder: {
    width: 90,
    height: 90,
    borderRadius: 28,
    backgroundColor: '#E2EBE3',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#1C3723',
  },
  modalAvatarPlaceholderDark: {
    backgroundColor: '#18331E',
    borderColor: '#4ADE80',
  },
  modalAvatarInitials: {
    fontSize: 30,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: serifFont,
  },
  modalAvatarInitialsDark: {
    color: '#E8F0EA',
  },
  modalCameraBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1C3723',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  modalCameraBadgeDark: {
    backgroundColor: '#264B30',
    borderColor: '#0E1710',
  },
  modalChangePhotoBtn: {
    marginTop: 10,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  modalChangePhotoText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1C3723',
  },
  modalChangePhotoTextDark: {
    color: '#4ADE80',
  },
  requiredStar: {
    color: '#D32F2F',
  },
});
