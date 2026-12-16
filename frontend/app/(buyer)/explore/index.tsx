import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Platform,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, router } from 'expo-router';

import { ProduceListing, FarmingType } from '../../../src/types/buyer.types';
import { BuyerMarketCard } from '../../../src/components/buyer/BuyerMarketCard';
import { BuyerOrderRequestSheet } from '../../../src/components/buyer/BuyerOrderRequestSheet';
import { ordersService } from '../../../src/services/orders.service';
import { useAuth } from '../../../src/store/authStore';
import { authService } from '../../../src/services/auth.service';
import { useDarkMode } from '../../../src/store/uiStore';
import { useAgreements } from '../../../src/hooks/useAgreements';
import { AgreementsList } from '../../../src/components/contract/AgreementsList';
import {
  AgreementListingInfo,
  AgreementRequestSheet,
} from '../../../src/components/contract/AgreementRequestSheet';
import {
  Agreement,
  formatAgreementDate,
  formatAmount,
} from '../../../src/services/agreements.service';

type FilterType = 'all' | FarmingType;
type MarketplaceTab = 'crops' | 'agreements' | 'myAgreements';

export default function BuyerExploreScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ search?: string; crop?: string }>();
  const routeSearch = params.search || params.crop || '';
  const [previousRouteSearch, setPreviousRouteSearch] = useState(routeSearch);
  const [searchQuery, setSearchQuery] = useState(routeSearch);
  if (routeSearch !== previousRouteSearch) {
    setPreviousRouteSearch(routeSearch);
    setSearchQuery(routeSearch);
  }
  const [selectedFilter, setSelectedFilter] = useState<FilterType>('all');
  const [activeTab, setActiveTab] = useState<MarketplaceTab>('crops');
  const [listings, setListings] = useState<ProduceListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [agreementListing, setAgreementListing] = useState<AgreementListingInfo | null>(null);
  const [orderListing, setOrderListing] = useState<ProduceListing | null>(null);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  // Load real produce listings from Supabase
  const loadListings = useCallback(async () => {
    try {
      const data = await ordersService.fetchMarketplaceListings(true);
      if (Array.isArray(data)) {
        setListings(data);
      }
    } catch (err) {
      console.warn('Failed to load marketplace listings from Supabase:', err);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  const agreementsState = useAgreements({
    role: 'buyer',
    userId: user?.id,
    isDark,
    onStockChanged: loadListings,
  });

  useFocusEffect(useCallback(() => {
    void loadListings();
    return ordersService.subscribeToMarketplace(loadListings);
  }, [loadListings]));

  // Filter listings based on search input & farming type filter
  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (!!item.agreementOnly !== (activeTab === 'agreements')) return false;
      // 1. Farming type filter
      if (selectedFilter !== 'all' && item.farmingType !== selectedFilter) {
        return false;
      }

      // 2. Search query filter
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        item.cropName.toLowerCase().includes(q) ||
        item.farmerName.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [listings, searchQuery, selectedFilter, activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    void Promise.all([loadListings(), agreementsState.reload()]).finally(() => setRefreshing(false));
  };

  const handleCardPress = (listing: ProduceListing) => {
    if (activeTab === 'agreements') {
      handleRequestAgreement(listing);
      return;
    }
    setOrderListing(listing);
  };

  const handlePlaceOrder = async (quantity: number) => {
    if (!orderListing) return;
    const buyerId = user?.id || (await authService.getSession())?.user?.id;
    if (!buyerId) {
      Alert.alert('Authentication Required', 'Please log in as a buyer to place orders.');
      return;
    }

    setIsPlacingOrder(true);
    try {
      const result = await ordersService.placeBuyerOrder({
        buyerId,
        listingId: orderListing.listingId,
        cropId: orderListing.harvestId,
        farmerId: orderListing.farmerId,
        quantity,
        unit: orderListing.unit || 'kg',
        unitPrice: orderListing.pricePerKg,
        cropName: orderListing.cropName,
        deadline: 'Within 7 business days',
      });
      if (!result.success) {
        Alert.alert('Order Failed', result.error || 'Could not place order. Please try again.');
        return;
      }
      setOrderListing(null);
      Alert.alert(
        'Order placed',
        `Your order for ${quantity} ${orderListing.unit || 'kg'} of ${orderListing.cropName} (#${result.orderId}) has been sent to ${orderListing.farmerName}.`,
        [
          { text: 'Keep browsing', style: 'cancel' },
          { text: 'View orders', onPress: () => router.push('/(buyer)/orders') },
        ]
      );
      await loadListings();
    } catch (error) {
      Alert.alert('Order Failed', error instanceof Error ? error.message : 'Could not place the order.');
    } finally {
      setIsPlacingOrder(false);
    }
  };
  const handleRequestAgreement = (listing: ProduceListing) => {
    if (!listing.listingId) return;
    if (!user?.id) {
      Alert.alert('Sign in required', 'Please log in as a buyer to request an agreement.');
      return;
    }
    setAgreementListing({
      listingId: listing.listingId,
      cropName: listing.title || listing.cropName,
      farmerName: listing.farmerName,
      unit: listing.unit || 'kg',
      availableQty: listing.quantityKg,
      imageUrl: listing.imageUrl,
    });
  };

  const handleAgreementSent = (agreement: Agreement) => {
    setAgreementListing(null);
    Alert.alert(
      'Request sent',
      `${agreement.farmer.name} has been asked to supply ${formatAmount(agreement.quantity)} ${agreement.unit} of ${agreement.cropName} during ${formatAgreementDate(agreement.startDate)} – ${formatAgreementDate(agreement.endDate)}, with delivery by ${formatAgreementDate(agreement.deliveryDate)}.`,
      [
        { text: 'Keep browsing', style: 'cancel' },
        {
          text: 'View agreements',
          onPress: () => {
            setActiveTab('myAgreements');
            void agreementsState.reload();
          },
        },
      ]
    );
  };

  const handleBookmarkToggle = (id: string, isBookmarked: boolean) => {
    setBookmarkedIds((prev) =>
      isBookmarked ? [...prev, id] : prev.filter((item) => item !== id)
    );
  };

  const handleClearSearch = () => {
    setSearchQuery('');
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#4ADE80' : '#3E6142'}
          />
        }
      >
        {/* ========================================================
            1. HEADER SECTION
           ======================================================== */}
        <View style={styles.header}>
          {/* Subtitle with leaf icon */}
          <View style={styles.subtitleRow}>
            <Ionicons name="leaf-outline" size={14} color={isDark ? '#4ADE80' : '#4A654F'} />
            <Text style={[styles.subtitleText, isDark && styles.subtitleTextDark]}>
              Verified produce from traced farms
            </Text>
          </View>

          {/* Main Title */}
          <Text style={[styles.titleText, isDark && styles.titleTextDark]}>Marketplace</Text>
        </View>

        <View style={[styles.marketplaceTabs, isDark && styles.marketplaceTabsDark]}>
          {([
            ['crops', 'Buy Crops', 'basket-outline'],
            ['agreements', 'Long-term Agreements', 'handshake-outline'],
            ['myAgreements', 'My Agreements', 'file-document-outline'],
          ] as const).map(([key, label, icon]) => {
            const selected = activeTab === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setActiveTab(key)}
                style={[styles.marketplaceTab, selected && styles.marketplaceTabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <MaterialCommunityIcons
                  name={icon}
                  size={16}
                  color={selected ? '#FFFFFF' : isDark ? '#A8C2AA' : '#526B56'}
                />
                <Text style={[styles.marketplaceTabText, isDark && styles.marketplaceTabTextDark, selected && styles.marketplaceTabTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === 'myAgreements' ? (
          <View style={styles.agreementsSection}>
            <Text style={[styles.marketSectionTitle, isDark && styles.titleTextDark]}>My agreements</Text>
            <Text style={[styles.marketSectionSubtitle, isDark && styles.subtitleTextDark]}>
              Review farmer responses and manage your sent requests.
            </Text>
            <AgreementsList
              role="buyer"
              agreements={agreementsState.agreements}
              isLoading={agreementsState.isLoading}
              error={agreementsState.error}
              busyId={agreementsState.busyId}
              isDark={isDark}
              onRetry={() => void agreementsState.reload()}
              onAction={agreementsState.handleAction}
            />
          </View>
        ) : (
          <>
            {/* ========================================================
                2. SEARCH BAR
               ======================================================== */}
            <View style={[styles.searchContainer, isDark && styles.searchContainerDark]}>
              <Ionicons
                name="search-outline"
                size={18}
                color={isDark ? '#8EA790' : '#859787'}
                style={styles.searchIcon}
              />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search crops, farmers..."
                placeholderTextColor={isDark ? '#8EA790' : '#859787'}
                style={[styles.searchInput, isDark && styles.searchInputDark]}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {searchQuery.length > 0 && Platform.OS !== 'ios' && (
                <TouchableOpacity onPress={handleClearSearch} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Ionicons name="close-circle" size={18} color={isDark ? '#8EA790' : '#859787'} />
                </TouchableOpacity>
              )}
            </View>

            {/* ========================================================
                3. FILTER TABS (All Types, Greenhouse, Open-field)
               ======================================================== */}
            <View style={styles.filterBar}>
              {/* All Types */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSelectedFilter('all')}
                style={[
                  styles.filterPill,
                  selectedFilter === 'all'
                    ? styles.filterPillActive
                    : [styles.filterPillInactive, isDark && styles.filterPillInactiveDark],
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    selectedFilter === 'all'
                      ? styles.filterTextActive
                      : [styles.filterTextInactive, isDark && styles.filterTextInactiveDark],
                  ]}
                >
                  All Types
                </Text>
              </TouchableOpacity>

              {/* Greenhouse */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSelectedFilter('greenhouse')}
                style={[
                  styles.filterPill,
                  selectedFilter === 'greenhouse'
                    ? styles.filterPillActive
                    : [styles.filterPillInactive, isDark && styles.filterPillInactiveDark],
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    selectedFilter === 'greenhouse'
                      ? styles.filterTextActive
                      : [styles.filterTextInactive, isDark && styles.filterTextInactiveDark],
                  ]}
                >
                  🏡 Greenhouse
                </Text>
              </TouchableOpacity>

              {/* Open-field */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSelectedFilter('open-field')}
                style={[
                  styles.filterPill,
                  selectedFilter === 'open-field'
                    ? styles.filterPillActive
                    : [styles.filterPillInactive, isDark && styles.filterPillInactiveDark],
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    selectedFilter === 'open-field'
                      ? styles.filterTextActive
                      : [styles.filterTextInactive, isDark && styles.filterTextInactiveDark],
                  ]}
                >
                  🌽 Open-field
                </Text>
              </TouchableOpacity>
            </View>

            {/* ========================================================
                4. LISTINGS COUNT & TRACE STATUS
               ======================================================== */}
            <View style={styles.countRow}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  setSelectedFilter('all');
                  setSearchQuery('');
                }}
              >
                <Text style={[styles.countText, isDark && styles.countTextDark]}>
                  {filteredListings.length}{' '}
                  {activeTab === 'crops'
                    ? filteredListings.length === 1 ? 'crop available to order' : 'crops available to order'
                    : filteredListings.length === 1 ? 'listing for agreement' : 'listings for agreement'}
                </Text>
              </TouchableOpacity>

              <View style={styles.tracedBadge}>
                <MaterialCommunityIcons
                  name="shield-check-outline"
                  size={15}
                  color={isDark ? '#4ADE80' : '#5D7060'}
                />
                <Text style={[styles.tracedText, isDark && styles.tracedTextDark]}>All traced</Text>
              </View>
            </View>

            {activeTab === 'agreements' ? (
              <View style={styles.marketSectionHeading}>
                <Text style={[styles.marketSectionTitle, isDark && styles.titleTextDark]}>Request an agreement</Text>
                <Text style={[styles.marketSectionSubtitle, isDark && styles.subtitleTextDark]}>
                  Choose a farmer&apos;s crop, agree on the terms and set a delivery date within the validity period.
                </Text>
              </View>
            ) : null}

            {/* ========================================================
                AVAILABLE FARMER LISTINGS
               ======================================================== */}
            {isLoading && listings.length === 0 ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={isDark ? '#4ADE80' : '#3E6142'} />
                <Text style={[styles.loadingText, isDark && styles.loadingTextDark]}>
                  Loading farmer produce...
                </Text>
              </View>
            ) : filteredListings.length > 0 ? (
              filteredListings.map((listing) => (
                <BuyerMarketCard
                  key={listing.id}
                  listing={listing}
                  onPress={handleCardPress}
                  onBookmarkToggle={handleBookmarkToggle}
                  onRequestAgreement={activeTab === 'agreements' ? handleRequestAgreement : undefined}
                  onRequestOrder={activeTab === 'crops' ? handleCardPress : undefined}
                  initialBookmarked={bookmarkedIds.includes(listing.id)}
                />
              ))
            ) : (
              <View style={styles.emptyContainer}>
                <MaterialCommunityIcons
                  name="sprout-outline"
                  size={48}
                  color={isDark ? '#4ADE80' : '#9BAAA0'}
                />
                <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
                  {activeTab === 'crops' ? 'No crops available to order' : 'No listings available for agreements'}
                </Text>
                <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
                  Try adjusting your search query or farming type filter.
                </Text>
                <TouchableOpacity
                  style={[styles.resetButton, isDark && styles.resetButtonDark]}
                  onPress={() => {
                    setSearchQuery('');
                    setSelectedFilter('all');
                  }}
                >
                  <Text style={styles.resetButtonText}>Reset Filters</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <AgreementRequestSheet
        key={agreementListing?.listingId ?? 'none'}
        visible={!!agreementListing}
        listing={agreementListing}
        buyerId={user?.id}
        isDark={isDark}
        onClose={() => setAgreementListing(null)}
        onSent={handleAgreementSent}
      />
      <BuyerOrderRequestSheet
        key={orderListing?.id ?? 'no-order'}
        visible={!!orderListing}
        listing={orderListing}
        isDark={isDark}
        isSubmitting={isPlacingOrder}
        onClose={() => setOrderListing(null)}
        onSubmit={handlePlaceOrder}
      />
      {agreementsState.modal}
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
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 115, // Space for the floating bottom navigation bar
  },

  /* 1. Header */
  header: {
    marginTop: 6,
    marginBottom: 16,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  subtitleText: {
    fontSize: 12.5,
    color: '#4B6350',
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  titleText: {
    fontSize: 34,
    fontWeight: '700',
    color: '#162F1B',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    letterSpacing: 0.2,
  },
  marketplaceTabs: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#E8E5DB',
    padding: 4,
    borderRadius: 16,
    marginBottom: 16,
  },
  marketplaceTabsDark: { backgroundColor: '#18271C' },
  marketplaceTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  marketplaceTabActive: { backgroundColor: '#3E6142' },
  marketplaceTabText: { fontSize: 11.5, fontWeight: '700', color: '#526B56', textAlign: 'center' },
  marketplaceTabTextDark: { color: '#A8C2AA' },
  marketplaceTabTextActive: { color: '#FFFFFF' },
  marketSectionHeading: { marginBottom: 14 },
  marketSectionTitle: { fontSize: 19, fontWeight: '800', color: '#162F1B' },
  marketSectionSubtitle: { fontSize: 12.5, color: '#65796A', lineHeight: 18, marginTop: 3 },
  agreementsSection: { marginTop: 8 },

  /* 2. Search Bar */
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 25,
    height: 50,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#EAE6DC',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
    marginBottom: 16,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: '#1A3320',
    fontWeight: '400',
  },

  /* 3. Category Filter Tabs */
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  filterPill: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: '#3E6142', // Rich forest green matching the screenshot's active pill
    shadowColor: '#3E6142',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  filterPillInactive: {
    backgroundColor: '#FAF7F1',
    borderWidth: 1,
    borderColor: '#D8D1C3',
  },
  filterText: {
    fontSize: 13,
    letterSpacing: 0.1,
  },
  filterTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterTextInactive: {
    color: '#283C2A',
    fontWeight: '500',
  },

  /* 4. Count and Traced Status Row */
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  countText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#223825',
    textDecorationLine: 'underline',
  },
  tracedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tracedText: {
    fontSize: 12.5,
    color: '#5B6F5E',
    fontWeight: '500',
  },

  /* Loading State */
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#5B6F5E',
    fontWeight: '500',
  },

  /* Empty State */
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#263B29',
    marginTop: 12,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#6E8071',
    textAlign: 'center',
    marginBottom: 20,
  },
  resetButton: {
    backgroundColor: '#3E6142',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  resetButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },

  /* Dark Mode Overrides */
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  subtitleTextDark: {
    color: '#98B39B',
  },
  titleTextDark: {
    color: '#F0F5F1',
  },
  searchContainerDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  searchInputDark: {
    color: '#F0F5F1',
  },
  filterPillInactiveDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  filterTextInactiveDark: {
    color: '#98B39B',
  },
  countTextDark: {
    color: '#F0F5F1',
  },
  tracedTextDark: {
    color: '#98B39B',
  },
  loadingTextDark: {
    color: '#98B39B',
  },
  emptyTitleDark: {
    color: '#F0F5F1',
  },
  emptySubtitleDark: {
    color: '#98B39B',
  },
  resetButtonDark: {
    backgroundColor: '#2E6930',
  },
});
