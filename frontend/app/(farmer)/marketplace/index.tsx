import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AgreementsList } from '../../../src/components/contract/AgreementsList';
import { useAgreements } from '../../../src/hooks/useAgreements';
import { useAuth } from '../../../src/hooks/useAuth';
import {
  FarmerListing,
  LISTING_CATEGORIES,
  LISTING_UNITS,
  ListingCategory,
  ListingInput,
  ListingUnit,
  marketplaceService,
} from '../../../src/services/marketplace.service';
import { uploadHarvestImage } from '../../../src/services/storage.service';
import { useCropsStore } from '../../../src/store/cropStore';
import { useDarkMode } from '../../../src/store/uiStore';
import { FieldItem } from '../../../src/types/farmer.types';
import { getCropImageUrl } from '../../../src/utils/cropImages';

type ListingFilter = 'all' | 'live' | 'paused';
type Section = 'listings' | 'agreements';

type FormField = 'harvestId' | 'title' | 'pricePerUnit' | 'availableQty' | 'description';
type FormErrors = Partial<Record<FormField, string>>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;

const UNIT_LABELS: Record<ListingUnit, string> = {
  kg: 'kg',
  g: 'g',
  piece: 'piece',
  bunch: 'bunch',
  box: 'box',
};

const SERIF_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function formatNumber(value: number): string {
  return (Number.isInteger(value) ? value : Number(value.toFixed(2))).toLocaleString();
}

function guessCategory(field?: FieldItem): ListingCategory {
  const c = `${field?.category ?? ''} ${field?.cropName ?? ''}`.toLowerCase();
  if (/fruit|banana|mango|papaya|pineapple|strawberr|melon|guava|avocado|lime|orange/.test(c)) {
    return 'Fruits';
  }
  if (/pepper|chilli|chili|cinnamon|clove|cardamom|turmeric|ginger|nutmeg/.test(c)) return 'Spices';
  if (/rice|paddy|grain|corn|maize|wheat|millet|kurakkan/.test(c)) return 'Grains';
  if (/potato|cassava|manioc|yam|sweet potato|beet|tuber/.test(c)) return 'Tubers';
  return 'Vegetables';
}

export default function FarmerMarketplaceScreen() {
  const [isDark] = useDarkMode();
  const { farmerId } = useAuth();
  const { fields } = useCropsStore();
  const params = useLocalSearchParams<{ harvestId?: string; section?: string }>();

  const [section, setSection] = useState<Section>(
    params.section === 'agreements' ? 'agreements' : 'listings'
  );
  const [listings, setListings] = useState<FarmerListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ListingFilter>('all');
  const [busyListingId, setBusyListingId] = useState<string | null>(null);

  // Form state
  const [formVisible, setFormVisible] = useState(false);
  const [editingListing, setEditingListing] = useState<FarmerListing | null>(null);
  const [harvestId, setHarvestId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ListingCategory>('Vegetables');
  const [pricePerUnit, setPricePerUnit] = useState('');
  const [unit, setUnit] = useState<ListingUnit>('kg');
  const [availableQty, setAvailableQty] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; base64?: string | null } | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | undefined>(undefined);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const openedFromParam = useRef<string | null>(null);

  // Only crops that exist in the database can be listed
  const listableCrops = useMemo(() => fields.filter((f) => UUID_REGEX.test(f.id)), [fields]);
  const liveHarvestIds = useMemo(
    () => new Set(listings.filter((l) => l.isActive).map((l) => l.harvestId)),
    [listings]
  );
  const selectedCrop = useMemo(
    () => listableCrops.find((f) => f.id === harvestId),
    [listableCrops, harvestId]
  );

  const loadListings = useCallback(
    async (isRefresh = false) => {
      if (!farmerId) {
        setIsLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      try {
        setLoadError(null);
        setListings(await marketplaceService.getFarmerListings(farmerId));
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not load your listings.');
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [farmerId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadListings();
    }, [loadListings])
  );

  // Buyer agreement requests on this farmer's listings
  const agreementsState = useAgreements({
    role: 'farmer',
    userId: farmerId,
    isDark,
    onStockChanged: () => void loadListings(),
  });
  const pendingAgreements = useMemo(
    () => agreementsState.agreements.filter((a) => a.status === 'pending').length,
    [agreementsState.agreements]
  );

  // Opened again with ?section=agreements (e.g. from a notification) while already mounted
  const [lastSectionParam, setLastSectionParam] = useState(params.section);
  if (params.section !== lastSectionParam) {
    setLastSectionParam(params.section);
    if (params.section === 'agreements') setSection('agreements');
  }

  const handleRefresh = () => {
    void loadListings(true);
    void agreementsState.reload();
  };

  // Live updates: buyer orders reduce stock, edits from another device, etc.
  useEffect(() => {
    if (!farmerId) return;
    return marketplaceService.subscribeToListings(() => void loadListings(), farmerId);
  }, [farmerId, loadListings]);

  const stats = useMemo(() => {
    const live = listings.filter((l) => l.isActive);
    return {
      live: live.length,
      paused: listings.length - live.length,
      stockValue: live.reduce((sum, l) => sum + l.pricePerUnit * l.availableQty, 0),
    };
  }, [listings]);

  const visibleListings = useMemo(() => {
    if (filter === 'live') return listings.filter((l) => l.isActive);
    if (filter === 'paused') return listings.filter((l) => !l.isActive);
    return listings;
  }, [listings, filter]);

  // ── Form helpers ───────────────────────────────────────────────

  const applyCropDefaults = (crop?: FieldItem) => {
    setHarvestId(crop?.id ?? '');
    setTitle(crop ? `Fresh ${crop.cropName}` : '');
    setCategory(guessCategory(crop));
  };

  const openCreateForm = useCallback(
    (preselectHarvestId?: string) => {
      setEditingListing(null);
      const crop =
        listableCrops.find((f) => f.id === preselectHarvestId) ??
        (listableCrops.length === 1 ? listableCrops[0] : undefined);
      applyCropDefaults(crop && !liveHarvestIds.has(crop.id) ? crop : undefined);
      setPricePerUnit('');
      setUnit('kg');
      setAvailableQty('');
      setDescription('');
      setPhoto(null);
      setExistingPhotoUrl(undefined);
      setFormErrors({});
      setFormVisible(true);
    },
    [listableCrops, liveHarvestIds]
  );

  // Opened from a crop page with ?harvestId=…
  useEffect(() => {
    const target = params.harvestId;
    if (!target || isLoading || openedFromParam.current === target) return;
    openedFromParam.current = target;
    const existing = listings.find((l) => l.harvestId === target && l.isActive);
    if (existing) {
      openEditForm(existing);
    } else {
      openCreateForm(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.harvestId, isLoading, listings]);

  const openEditForm = (listing: FarmerListing) => {
    setEditingListing(listing);
    setHarvestId(listing.harvestId);
    setTitle(listing.title);
    setCategory(listing.category);
    setPricePerUnit(String(listing.pricePerUnit));
    setUnit(listing.unit);
    setAvailableQty(String(listing.availableQty));
    setDescription(listing.description ?? '');
    setPhoto(null);
    setExistingPhotoUrl(listing.customImageUrl);
    setFormErrors({});
    setFormVisible(true);
  };

  const clearError = (field: FormField) =>
    setFormErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to add a product photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets?.[0]) {
      setPhoto({ uri: result.assets[0].uri, base64: result.assets[0].base64 });
    }
  };

  const validate = (): FormErrors => {
    const errors: FormErrors = {};
    if (!editingListing) {
      if (!harvestId) errors.harvestId = 'Choose the crop you are selling.';
      else if (liveHarvestIds.has(harvestId)) {
        errors.harvestId = 'This crop already has a live listing.';
      }
    }
    const t = title.trim();
    if (t.length < 2 || t.length > 80) errors.title = 'Title must be 2-80 characters.';

    const price = pricePerUnit.trim();
    if (!DECIMAL_REGEX.test(price) || Number(price) <= 0 || Number(price) > 1000000) {
      errors.pricePerUnit = 'Enter a price between 0.01 and 1,000,000 LKR.';
    }
    const qty = availableQty.trim();
    if (!DECIMAL_REGEX.test(qty) || Number(qty) < 0 || Number(qty) > 1000000) {
      errors.availableQty = 'Enter the quantity you have available.';
    } else if (!editingListing && Number(qty) === 0) {
      errors.availableQty = 'Quantity must be more than 0 to publish.';
    }
    if (description.trim().length > 500) errors.description = 'Keep the description under 500 characters.';
    return errors;
  };

  const handleSave = async () => {
    if (!farmerId) return;
    const errors = validate();
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSaving(true);
    try {
      let imageUrl: string | null | undefined = existingPhotoUrl ?? null;
      if (photo) {
        const upload = await uploadHarvestImage(farmerId, harvestId, photo.uri, photo.base64 ?? undefined);
        if (!upload.url) {
          Alert.alert('Photo upload failed', upload.error || 'Try again or publish without a photo.');
          return;
        }
        imageUrl = upload.url;
      }

      const input: ListingInput = {
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        pricePerUnit: Number(pricePerUnit),
        unit,
        availableQty: Number(availableQty),
        imageUrl,
      };

      const result = editingListing
        ? await marketplaceService.updateListing(editingListing.id, input)
        : await marketplaceService.createListing(farmerId, harvestId, input);

      if (!result.success) {
        Alert.alert(editingListing ? 'Could not save listing' : 'Could not publish', result.error);
        return;
      }

      setListings((prev) => {
        const others = prev.filter((l) => l.id !== result.data.id);
        return [result.data, ...others];
      });
      setFormVisible(false);
      if (!editingListing) {
        Alert.alert(
          'Published to marketplace',
          `${result.data.title} is now visible to buyers at LKR ${formatNumber(result.data.pricePerUnit)}/${result.data.unit}.`
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  // ── Card actions ───────────────────────────────────────────────

  const toggleActive = async (listing: FarmerListing) => {
    setBusyListingId(listing.id);
    try {
      const result = await marketplaceService.setListingActive(listing.id, !listing.isActive);
      if (!result.success) {
        Alert.alert(listing.isActive ? 'Could not pause' : 'Could not publish', result.error);
        if (!listing.isActive && listing.availableQty <= 0) openEditForm(listing);
        return;
      }
      setListings((prev) => prev.map((l) => (l.id === listing.id ? result.data : l)));
    } finally {
      setBusyListingId(null);
    }
  };

  const confirmDelete = (listing: FarmerListing) => {
    Alert.alert(
      'Remove listing?',
      `${listing.title} will be removed from the marketplace. Existing orders are not affected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setBusyListingId(listing.id);
            try {
              const result = await marketplaceService.deleteListing(listing.id);
              if (!result.success) {
                Alert.alert('Could not remove listing', result.error);
                return;
              }
              setListings((prev) => prev.filter((l) => l.id !== listing.id));
            } finally {
              setBusyListingId(null);
            }
          },
        },
      ]
    );
  };

  // ── Render ─────────────────────────────────────────────────────

  const previewImage =
    photo?.uri ?? existingPhotoUrl ?? (selectedCrop ? getCropImageUrl(selectedCrop.cropName, selectedCrop.imageUrl) : undefined);

  const renderListing = (listing: FarmerListing) => {
    const soldOut = listing.availableQty <= 0;
    const status = listing.isActive
      ? { label: 'Live', bg: '#DCFCE7', fg: '#15803D' }
      : soldOut
        ? { label: 'Sold out', bg: '#FEE2E2', fg: '#B91C1C' }
        : { label: 'Paused', bg: '#FEF3C7', fg: '#B45309' };
    const busy = busyListingId === listing.id;

    return (
      <View key={listing.id} style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.cardTop}>
          <Image source={{ uri: listing.imageUrl }} style={styles.cardImage} />
          <View style={styles.cardInfo}>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.cardTitle, isDark && styles.textDark]} numberOfLines={1}>
                {listing.title}
              </Text>
              <View style={[styles.badge, { backgroundColor: status.bg }]}>
                <Text style={[styles.badgeText, { color: status.fg }]}>{status.label}</Text>
              </View>
            </View>
            <Text style={[styles.cardMeta, isDark && styles.mutedDark]} numberOfLines={1}>
              {listing.cropName} · {listing.category}
            </Text>
            <Text style={[styles.cardPrice, isDark && styles.accentDark]}>
              LKR {formatNumber(listing.pricePerUnit)}
              <Text style={[styles.cardPriceUnit, isDark && styles.mutedDark]}> / {listing.unit}</Text>
            </Text>
            <Text style={[styles.cardStock, isDark && styles.mutedDark]}>
              {soldOut ? 'No stock left' : `${formatNumber(listing.availableQty)} ${listing.unit} available`}
            </Text>
          </View>
        </View>

        {listing.description ? (
          <Text style={[styles.cardDescription, isDark && styles.mutedDark]} numberOfLines={2}>
            {listing.description}
          </Text>
        ) : null}

        <View style={[styles.cardActions, isDark && styles.cardActionsDark]}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => openEditForm(listing)}
            disabled={busy}
          >
            <Feather name="edit-2" size={14} color={isDark ? '#BFE5C7' : '#1E462C'} />
            <Text style={[styles.actionText, isDark && styles.actionTextDark]}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => void toggleActive(listing)}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator size="small" color={isDark ? '#BFE5C7' : '#1E462C'} />
            ) : (
              <>
                <Feather
                  name={listing.isActive ? 'pause-circle' : 'play-circle'}
                  size={14}
                  color={isDark ? '#BFE5C7' : '#1E462C'}
                />
                <Text style={[styles.actionText, isDark && styles.actionTextDark]}>
                  {listing.isActive ? 'Pause' : 'Publish'}
                </Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => confirmDelete(listing)}
            disabled={busy}
          >
            <Feather name="trash-2" size={14} color="#B91C1C" />
            <Text style={[styles.actionText, styles.actionTextDanger]}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(farmer)' as any))}
          style={[styles.backBtn, isDark && styles.backBtnDark]}
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={20} color={isDark ? '#E5EFE7' : '#203E26'} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, isDark && styles.textDark]}>My Marketplace</Text>
          <Text style={[styles.headerSubtitle, isDark && styles.mutedDark]}>
            Publish your produce for buyers
          </Text>
        </View>
      </View>

      {/* Listings | Agreements */}
      <View style={[styles.segment, isDark && styles.segmentDark]}>
        {(
          [
            ['listings', 'Listings', 'storefront-outline'],
            ['agreements', 'Agreements', 'handshake-outline'],
          ] as [Section, string, 'storefront-outline' | 'handshake-outline'][]
        ).map(([key, label, icon]) => {
          const selected = section === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setSection(key)}
              style={[styles.segmentItem, selected && styles.segmentItemActive, selected && isDark && styles.segmentItemActiveDark]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
            >
              <MaterialCommunityIcons
                name={icon}
                size={16}
                color={selected ? (isDark ? '#4ADE80' : '#1E462C') : isDark ? '#98B39B' : '#6B7E6F'}
              />
              <Text
                style={[
                  styles.segmentText,
                  isDark && styles.mutedDark,
                  selected && styles.segmentTextActive,
                  selected && isDark && styles.accentDark,
                ]}
              >
                {label}
              </Text>
              {key === 'agreements' && pendingAgreements > 0 ? (
                <View style={styles.segmentBadge}>
                  <Text style={styles.segmentBadgeText}>{pendingAgreements}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {section === 'agreements' ? (
          <>
            <View style={[styles.notice, styles.agreementIntro, isDark && styles.noticeDark]}>
              <Text style={[styles.noticeText, isDark && styles.mutedDark]}>
                Buyers request a fixed quantity, price and delivery date from your live listings. Accept to reserve the
                stock, deliver, and the buyer confirms to complete.
              </Text>
            </View>
            <AgreementsList
              role="farmer"
              agreements={agreementsState.agreements}
              isLoading={agreementsState.isLoading}
              error={agreementsState.error}
              busyId={agreementsState.busyId}
              isDark={isDark}
              onRetry={() => void agreementsState.reload()}
              onAction={agreementsState.handleAction}
            />
          </>
        ) : (
        <>
        {/* Summary */}
        <View style={[styles.summary, isDark && styles.cardDark]}>
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, isDark && styles.textDark]}>{stats.live}</Text>
            <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Live</Text>
          </View>
          <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, isDark && styles.textDark]}>{stats.paused}</Text>
            <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Paused / sold out</Text>
          </View>
          <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
          <View style={[styles.summaryItem, { flex: 1.4 }]}>
            <Text
              style={[styles.summaryValue, styles.summaryAccent, isDark && styles.accentDark]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              LKR {formatNumber(Math.round(stats.stockValue))}
            </Text>
            <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Live stock value</Text>
          </View>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Browse supplier buyback projects"
          accessibilityHint="View project prices and apply to a supplier"
          activeOpacity={0.88}
          onPress={() => router.push('/(farmer)/buybacks')}
          style={[styles.contractFarmingCard, isDark && styles.cardDark]}
        >
          <View style={[styles.contractFarmingIcon, isDark && styles.contractFarmingIconDark]}>
            <MaterialCommunityIcons
              name="handshake-outline"
              size={22}
              color={isDark ? '#4ADE80' : '#255D35'}
            />
          </View>
          <View style={styles.contractFarmingCopy}>
            <Text style={[styles.contractFarmingTitle, isDark && styles.textDark]}>
              Buyback projects
            </Text>
            <Text style={[styles.contractFarmingDescription, isDark && styles.mutedDark]}>
              Browse supplier projects and apply for the quantity you can grow.
            </Text>
            <Text style={[styles.contractFarmingLink, isDark && styles.accentDark]}>
              View projects
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color={isDark ? '#98B39B' : '#5D7A65'} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.publishBtn} onPress={() => openCreateForm()} activeOpacity={0.88}>
          <MaterialCommunityIcons name="storefront-outline" size={20} color="#FFFFFF" />
          <Text style={styles.publishBtnText}>Publish a product</Text>
        </TouchableOpacity>

        {/* Filters */}
        <View style={styles.filterRow}>
          {(
            [
              ['all', `All (${listings.length})`],
              ['live', `Live (${stats.live})`],
              ['paused', `Paused (${stats.paused})`],
            ] as [ListingFilter, string][]
          ).map(([key, label]) => {
            const selected = filter === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setFilter(key)}
                style={[
                  styles.chip,
                  isDark && styles.chipDark,
                  selected && styles.chipActive,
                ]}
              >
                <Text style={[styles.chipText, isDark && styles.mutedDark, selected && styles.chipTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {isLoading ? (
          <ActivityIndicator style={{ marginTop: 40 }} size="large" color={isDark ? '#4ADE80' : '#1E462C'} />
        ) : loadError ? (
          <TouchableOpacity onPress={() => void loadListings(true)} style={[styles.empty, isDark && styles.cardDark]}>
            <Text style={[styles.emptyTitle, isDark && styles.textDark]}>Listings unavailable</Text>
            <Text style={[styles.emptyText, isDark && styles.mutedDark]}>{loadError} Tap to retry.</Text>
          </TouchableOpacity>
        ) : visibleListings.length === 0 ? (
          <View style={[styles.empty, isDark && styles.cardDark]}>
            <MaterialCommunityIcons name="storefront-outline" size={44} color={isDark ? '#4ADE80' : '#8A9E8D'} />
            <Text style={[styles.emptyTitle, isDark && styles.textDark]}>
              {listings.length === 0 ? 'Nothing published yet' : 'No listings here'}
            </Text>
            <Text style={[styles.emptyText, isDark && styles.mutedDark]}>
              {listings.length === 0
                ? 'Publish a crop with your price and available quantity. Buyers will see it in their marketplace straight away.'
                : 'Try another filter.'}
            </Text>
          </View>
        ) : (
          visibleListings.map(renderListing)
        )}
        </>
        )}
      </ScrollView>

      {agreementsState.modal}

      {/* Publish / Edit form */}
      <Modal visible={formVisible} animationType="slide" transparent onRequestClose={() => setFormVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.sheet, isDark && styles.sheetDark]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, isDark && styles.textDark]}>
                {editingListing ? 'Edit listing' : 'Publish to marketplace'}
              </Text>
              <TouchableOpacity onPress={() => setFormVisible(false)} accessibilityLabel="Close">
                <Feather name="x" size={22} color={isDark ? '#E5EFE7' : '#203E26'} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
              {/* Crop */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Crop</Text>
              {editingListing ? (
                <Text style={[styles.lockedValue, isDark && styles.textDark]}>{editingListing.cropName}</Text>
              ) : listableCrops.length === 0 ? (
                <View style={[styles.notice, isDark && styles.noticeDark]}>
                  <Text style={[styles.noticeText, isDark && styles.mutedDark]}>
                    Add a crop first. Listings are linked to a crop so buyers can trace its farming journey.
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setFormVisible(false);
                      router.push('/(farmer)/crops' as any);
                    }}
                  >
                    <Text style={styles.noticeLink}>Go to my crops</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
                  {listableCrops.map((crop) => {
                    const alreadyLive = liveHarvestIds.has(crop.id);
                    const selected = harvestId === crop.id;
                    return (
                      <TouchableOpacity
                        key={crop.id}
                        disabled={alreadyLive}
                        onPress={() => {
                          applyCropDefaults(crop);
                          clearError('harvestId');
                        }}
                        style={[
                          styles.cropChip,
                          isDark && styles.chipDark,
                          selected && styles.chipActive,
                          alreadyLive && styles.cropChipDisabled,
                        ]}
                      >
                        <Text style={styles.cropEmoji}>{crop.cropEmoji || '🌱'}</Text>
                        <View>
                          <Text
                            style={[styles.chipText, isDark && styles.mutedDark, selected && styles.chipTextActive]}
                            numberOfLines={1}
                          >
                            {crop.cropName}
                          </Text>
                          <Text style={[styles.cropChipSub, selected && styles.chipTextActive]}>
                            {alreadyLive ? 'Already listed' : crop.plotName || crop.stageName}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
              {formErrors.harvestId ? <Text style={styles.error}>{formErrors.harvestId}</Text> : null}

              {/* Photo */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Photo</Text>
              <View style={styles.photoRow}>
                {previewImage ? (
                  <Image source={{ uri: previewImage }} style={styles.photoPreview} />
                ) : (
                  <View style={[styles.photoPreview, styles.photoPlaceholder, isDark && styles.noticeDark]}>
                    <Feather name="image" size={22} color="#8A9E8D" />
                  </View>
                )}
                <View style={{ flex: 1, gap: 8 }}>
                  <TouchableOpacity style={[styles.secondaryBtn, isDark && styles.chipDark]} onPress={() => void pickPhoto()}>
                    <Feather name="upload" size={14} color={isDark ? '#BFE5C7' : '#1E462C'} />
                    <Text style={[styles.secondaryBtnText, isDark && styles.actionTextDark]}>
                      {photo || existingPhotoUrl ? 'Change photo' : 'Add photo'}
                    </Text>
                  </TouchableOpacity>
                  {photo || existingPhotoUrl ? (
                    <TouchableOpacity
                      onPress={() => {
                        setPhoto(null);
                        setExistingPhotoUrl(undefined);
                      }}
                    >
                      <Text style={styles.removePhotoText}>Use crop photo instead</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.hint, isDark && styles.mutedDark]}>Optional. The crop photo is used otherwise.</Text>
                  )}
                </View>
              </View>

              {/* Title */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Product title</Text>
              <TextInput
                value={title}
                onChangeText={(t) => {
                  setTitle(t);
                  clearError('title');
                }}
                maxLength={80}
                placeholder="e.g. Fresh organic carrots"
                placeholderTextColor="#9AA89C"
                style={[styles.input, isDark && styles.inputDark, formErrors.title && styles.inputError]}
              />
              {formErrors.title ? <Text style={styles.error}>{formErrors.title}</Text> : null}

              {/* Category */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Category</Text>
              <View style={styles.wrapRow}>
                {LISTING_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[styles.chip, isDark && styles.chipDark, category === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, isDark && styles.mutedDark, category === c && styles.chipTextActive]}>
                      {c}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Unit */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Sold per</Text>
              <View style={styles.wrapRow}>
                {LISTING_UNITS.map((u) => (
                  <TouchableOpacity
                    key={u}
                    onPress={() => setUnit(u)}
                    style={[styles.chip, isDark && styles.chipDark, unit === u && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, isDark && styles.mutedDark, unit === u && styles.chipTextActive]}>
                      {UNIT_LABELS[u]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Price + quantity */}
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, isDark && styles.mutedDark]}>Price (LKR / {unit})</Text>
                  <TextInput
                    value={pricePerUnit}
                    onChangeText={(t) => {
                      setPricePerUnit(sanitizeDecimal(t));
                      clearError('pricePerUnit');
                    }}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor="#9AA89C"
                    style={[styles.input, isDark && styles.inputDark, formErrors.pricePerUnit && styles.inputError]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, isDark && styles.mutedDark]}>Available ({unit})</Text>
                  <TextInput
                    value={availableQty}
                    onChangeText={(t) => {
                      setAvailableQty(sanitizeDecimal(t));
                      clearError('availableQty');
                    }}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor="#9AA89C"
                    style={[styles.input, isDark && styles.inputDark, formErrors.availableQty && styles.inputError]}
                  />
                </View>
              </View>
              {formErrors.pricePerUnit ? <Text style={styles.error}>{formErrors.pricePerUnit}</Text> : null}
              {formErrors.availableQty ? <Text style={styles.error}>{formErrors.availableQty}</Text> : null}
              {editingListing && Number(availableQty) === 0 ? (
                <Text style={[styles.hint, isDark && styles.mutedDark]}>
                  With 0 available, the listing is hidden from buyers until you add stock.
                </Text>
              ) : null}

              {/* Description */}
              <Text style={[styles.label, isDark && styles.mutedDark]}>Description (optional)</Text>
              <TextInput
                value={description}
                onChangeText={(t) => {
                  setDescription(t);
                  clearError('description');
                }}
                maxLength={500}
                multiline
                placeholder="Quality, harvest date, delivery or pickup details…"
                placeholderTextColor="#9AA89C"
                style={[styles.input, styles.textArea, isDark && styles.inputDark, formErrors.description && styles.inputError]}
              />
              <Text style={[styles.counter, isDark && styles.mutedDark]}>{description.length}/500</Text>
              {formErrors.description ? <Text style={styles.error}>{formErrors.description}</Text> : null}

              {pricePerUnit && availableQty && Number(pricePerUnit) > 0 && Number(availableQty) > 0 ? (
                <View style={[styles.notice, isDark && styles.noticeDark]}>
                  <Text style={[styles.noticeText, isDark && styles.mutedDark]}>
                    Buyers will see {formatNumber(Number(availableQty))} {unit} at LKR{' '}
                    {formatNumber(Number(pricePerUnit))}/{unit} (total LKR{' '}
                    {formatNumber(Math.round(Number(availableQty) * Number(pricePerUnit)))}).
                  </Text>
                </View>
              ) : null}
            </ScrollView>

            <TouchableOpacity
              style={[styles.publishBtn, styles.sheetSubmit, (isSaving || (!editingListing && listableCrops.length === 0)) && styles.btnDisabled]}
              onPress={() => void handleSave()}
              disabled={isSaving || (!editingListing && listableCrops.length === 0)}
            >
              {isSaving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.publishBtnText}>{editingListing ? 'Save changes' : 'Publish to buyers'}</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F2EB' },
  safeAreaDark: { backgroundColor: '#0E1710' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  backBtnDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  headerTitle: { fontSize: 22, fontWeight: '700', color: '#1C3723', fontFamily: SERIF_FONT },
  headerSubtitle: { fontSize: 12.5, color: '#6B7E6F', marginTop: 1 },

  scrollContent: { paddingHorizontal: 18, paddingBottom: 110 },

  segment: {
    flexDirection: 'row',
    marginHorizontal: 18,
    marginBottom: 10,
    padding: 4,
    borderRadius: 16,
    backgroundColor: '#ECE7DC',
  },
  segmentDark: { backgroundColor: '#17261B' },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
  },
  segmentItemActive: { backgroundColor: '#FFFFFF' },
  segmentItemActiveDark: { backgroundColor: '#203324' },
  segmentText: { fontSize: 13.5, fontWeight: '700', color: '#6B7E6F' },
  segmentTextActive: { color: '#1E462C' },
  segmentBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBadgeText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  agreementIntro: { marginTop: 4, marginBottom: 14 },

  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginTop: 6,
    marginBottom: 14,
  },
  summaryItem: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  summaryValue: { fontSize: 18, fontWeight: '800', color: '#1C3723' },
  summaryAccent: { color: '#1E462C', fontSize: 15 },
  summaryLabel: { fontSize: 10.5, color: '#6B7E6F', marginTop: 2, fontWeight: '600', textAlign: 'center' },
  summaryDivider: { width: 1, height: 28, backgroundColor: '#ECE7DC' },
  summaryDividerDark: { backgroundColor: '#253B2A' },

  contractFarmingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F7FBF7',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DDE9DE',
    padding: 14,
    marginBottom: 14,
  },
  contractFarmingIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E7F3E8',
  },
  contractFarmingIconDark: { backgroundColor: '#203324' },
  contractFarmingCopy: { flex: 1, gap: 3 },
  contractFarmingTitle: { fontSize: 14, fontWeight: '800', color: '#1C3723' },
  contractFarmingDescription: { fontSize: 11.5, color: '#6B7E6F', lineHeight: 16 },
  contractFarmingLink: { fontSize: 12, fontWeight: '700', color: '#1E462C', marginTop: 3 },

  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E462C',
    borderRadius: 16,
    paddingVertical: 14,
    marginBottom: 16,
  },
  publishBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },

  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
  },
  chipDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  chipActive: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#4F6253' },
  chipTextActive: { color: '#FFFFFF' },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 12,
    marginBottom: 12,
  },
  cardDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  cardTop: { flexDirection: 'row', gap: 12 },
  cardImage: { width: 84, height: 84, borderRadius: 14, backgroundColor: '#E8EDE6' },
  cardInfo: { flex: 1, minWidth: 0 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1C3723' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: 10.5, fontWeight: '800' },
  cardMeta: { fontSize: 12, color: '#6B7E6F', marginTop: 2 },
  cardPrice: { fontSize: 16, fontWeight: '800', color: '#1E462C', marginTop: 6 },
  cardPriceUnit: { fontSize: 12, fontWeight: '600', color: '#6B7E6F' },
  cardStock: { fontSize: 12, color: '#6B7E6F', marginTop: 2 },
  cardDescription: { fontSize: 12.5, color: '#5A6E5D', marginTop: 10, lineHeight: 18 },
  cardActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F0ECE3',
    marginTop: 12,
    paddingTop: 8,
  },
  cardActionsDark: { borderTopColor: '#223527' },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    minHeight: 32,
  },
  actionText: { fontSize: 13, fontWeight: '700', color: '#1E462C' },
  actionTextDark: { color: '#BFE5C7' },
  actionTextDanger: { color: '#B91C1C' },

  empty: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    paddingVertical: 32,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1C3723', marginTop: 10 },
  emptyText: { fontSize: 13, color: '#6B7E6F', textAlign: 'center', lineHeight: 19, marginTop: 5 },

  // Sheet
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FBF9F4',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
    maxHeight: '92%',
  },
  sheetDark: { backgroundColor: '#111D14' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { fontSize: 19, fontWeight: '700', color: '#1C3723', fontFamily: SERIF_FONT },
  sheetSubmit: { marginBottom: 0, marginTop: 8 },

  label: { fontSize: 12, fontWeight: '700', color: '#5A6E5D', marginTop: 14, marginBottom: 6 },
  lockedValue: { fontSize: 15, fontWeight: '700', color: '#1C3723' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 14.5,
    color: '#1C3723',
  },
  inputDark: { backgroundColor: '#17261B', borderColor: '#2A402F', color: '#F0F5F1' },
  inputError: { borderColor: '#DC2626' },
  textArea: { minHeight: 84, textAlignVertical: 'top' },
  counter: { fontSize: 11, color: '#8A9E8D', textAlign: 'right', marginTop: 4 },
  twoCol: { flexDirection: 'row', gap: 10 },
  error: { fontSize: 12, color: '#DC2626', marginTop: 5 },
  hint: { fontSize: 11.5, color: '#6B7E6F', marginTop: 5 },

  cropChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    marginRight: 8,
    maxWidth: 200,
  },
  cropChipDisabled: { opacity: 0.45 },
  cropEmoji: { fontSize: 20 },
  cropChipSub: { fontSize: 10.5, color: '#8A9E8D' },

  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photoPreview: { width: 88, height: 66, borderRadius: 12, backgroundColor: '#E8EDE6' },
  photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D6DFD3',
    backgroundColor: '#FFFFFF',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700', color: '#1E462C' },
  removePhotoText: { fontSize: 12, fontWeight: '600', color: '#B45309' },

  notice: { backgroundColor: '#EEF5EC', borderRadius: 12, padding: 12, marginTop: 12 },
  noticeDark: { backgroundColor: '#1A2C1E' },
  noticeText: { fontSize: 12.5, color: '#3F5443', lineHeight: 18 },
  noticeLink: { fontSize: 13, fontWeight: '700', color: '#1E462C', marginTop: 6 },
});
