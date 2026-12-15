import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../src/hooks/useAuth';
import { supabase } from '../../src/lib/supabase';
import {
  BuybackAgreement,
  BuybackAgreementStatus,
  contractsService,
} from '../../src/services/contracts.service';
import { useDarkMode } from '../../src/store/uiStore';
import { cancellationService, CancellationRequest } from '../../src/services/cancellation.service';
import { CancellationControl } from '../../src/components/buyback/CancellationControl';

type FarmerAgreementFilter = 'All' | 'Pending' | 'Active' | 'Fulfilled' | 'Rejected';

const FILTER_TABS: FarmerAgreementFilter[] = [
  'All',
  'Pending',
  'Active',
  'Fulfilled',
  'Rejected',
];

const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

function BuybackProjects({ isDark }: { isDark: boolean }) {
  const [projects, setProjects] = useState<Awaited<ReturnType<typeof contractsService.getActiveBuybackProjects>>>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const request = React.useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const rows = await contractsService.getActiveBuybackProjects();
      if (id !== request.current) return;
      setProjects(rows);
      setFailed(false);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { request.current++; };
  }, [refresh]));

  const title = [styles.headerTitle, isDark && styles.headerTitleDark];
  const detail = [styles.headerSubtitle, isDark && styles.headerSubtitleDark];
  return (
    <FlatList
      data={projects}
      keyExtractor={(item) => item.id}
      refreshing={loading}
      onRefresh={refresh}
      contentContainerStyle={styles.projectList}
      ListHeaderComponent={failed && !loading ? (
        <TouchableOpacity accessibilityRole="button" onPress={refresh} style={styles.card}>
          <Text style={styles.filterText}>Could not load projects. Tap to retry.</Text>
        </TouchableOpacity>
      ) : undefined}
      ListEmptyComponent={!loading && !failed ? (
        <View style={[styles.card, isDark && styles.cardDark]}>
          <Text style={title}>No active projects</Text>
          <Text style={detail}>New supplier projects will appear here. Pull down to refresh.</Text>
        </View>
      ) : undefined}
      renderItem={({ item }) => {
        const remaining = Math.max(0, item.maxFarmers - item.enrolledFarmers);
        return (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityHint="View supplier details"
            style={[styles.card, isDark && styles.cardDark, styles.projectCard]}
            onPress={() => router.push({
              pathname: '/(farmer)/suppliers/[supplierId]',
              params: { supplierId: item.supplierId },
            })}
          >
            <Text style={detail}>{item.supplierName} · {item.programCode}</Text>
            <Text style={title}>{item.cropName}</Text>
            <Text style={[styles.projectPrice, isDark && styles.headerTitleDark]}>
              LKR {item.buybackPrice.toLocaleString()}/{item.unit}
            </Text>
            {item.expectedVolumeKg > 0 && <Text style={detail}>Target volume · {item.expectedVolumeKg.toLocaleString()} kg</Text>}
            {item.includedInputs.length > 0 && <Text style={detail}>Supplied inputs · {item.includedInputs.join(', ')}</Text>}
            <View style={styles.projectFooter}>
              <Text style={detail}>{remaining ? `${remaining} of ${item.maxFarmers} slots open` : 'Full'}</Text>
              <Text style={[styles.filterText, isDark && styles.headerTitleDark]}>View supplier →</Text>
            </View>
          </TouchableOpacity>
        );
      }}
    />
  );
}

export default function FarmerBuybacksScreen() {
  const [isDark] = useDarkMode();
  const { farmerId } = useAuth();
  const params = useLocalSearchParams<{ filter?: string; tab?: string }>();
  const showProjects = params.tab !== 'agreements';

  const initialFilter: FarmerAgreementFilter = useMemo(() => {
    const raw = typeof params.filter === 'string' ? params.filter : '';
    return FILTER_TABS.includes(raw as FarmerAgreementFilter)
      ? (raw as FarmerAgreementFilter)
      : 'All';
  }, [params.filter]);

  const [agreements, setAgreements] = useState<BuybackAgreement[]>([]);
  const [resolvedFarmerId, setResolvedFarmerId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FarmerAgreementFilter>(initialFilter);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [cancelRequests, setCancelRequests] = useState<Record<string, CancellationRequest>>({});

  const loadAgreements = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setLoadError(null);

        let uid = farmerId;
        if (!uid || uid === 'farmer-1') {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user?.id) {
            uid = session.user.id;
          }
        }

        if (!uid || uid === 'farmer-1') {
          setAgreements([]);
          setLoadError('Please sign in with a farmer account to view your buyback agreements.');
          return;
        }

        setResolvedFarmerId(uid);
        const { agreements: rows, error } =
          await contractsService.getFarmerBuybacksWithResult(uid);
        if (error) {
          setLoadError(error);
        }
        setAgreements(rows);
        setCancelRequests(
          await cancellationService.getLatestRequests(
            'agreement',
            rows.filter((a) => a.status === 'active' || a.status === 'cancelled').map((a) => a.id)
          )
        );
      } catch (err: any) {
        console.warn('[FarmerBuybacks] Error loading buyback agreements:', err);
        setLoadError(err?.message || 'Unable to load buyback agreements.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [farmerId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadAgreements();
    }, [loadAgreements])
  );

  useEffect(() => {
    if (!resolvedFarmerId) return;

    const unsubscribe = contractsService.subscribeToBuybacks(resolvedFarmerId, () => {
      void loadAgreements(true);
    });
    // Cancellation requests and the admin's decision update the list live.
    const unsubscribeRequests = cancellationService.subscribe(() => {
      void loadAgreements(true);
    });
    return () => {
      unsubscribe();
      unsubscribeRequests();
    };
  }, [resolvedFarmerId, loadAgreements]);

  const onRefresh = () => {
    void loadAgreements(true);
  };

  const pendingCount = useMemo(
    () => agreements.filter((a) => a.status === 'pending').length,
    [agreements]
  );

  const filteredAgreements = useMemo(() => {
    if (activeFilter === 'All') {
      // Keep new/pending offers surfaced first when viewing All
      return [...agreements].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }
    if (activeFilter === 'Pending') {
      return agreements.filter((a) => a.status === 'pending');
    }
    if (activeFilter === 'Active') {
      return agreements.filter((a) => a.status === 'active');
    }
    if (activeFilter === 'Fulfilled') {
      return agreements.filter((a) => a.status === 'fulfilled');
    }
    return agreements.filter(
      (a) => a.status === 'rejected' || a.status === 'cancelled'
    );
  }, [agreements, activeFilter]);

  const handleOpenSupplierView = (agreement: BuybackAgreement) => {
    if (!agreement.supplierId) {
      Alert.alert(
        'Supplier Unavailable',
        'Supplier details for this buyback agreement are currently unavailable.'
      );
      return;
    }

    router.push({
      pathname: '/(farmer)/suppliers/[supplierId]',
      params: {
        supplierId: agreement.supplierId,
        agreementId: agreement.id,
      },
    } as any);
  };

  const handleAcceptAgreement = (agreement: BuybackAgreement) => {
    if (agreement.status !== 'pending' || !resolvedFarmerId) return;

    Alert.alert(
      'Accept Buyback Agreement',
      `Accept ${agreement.agreementCode} (${agreement.cropName}, ${agreement.targetQuantity} ${agreement.unit} at LKR ${agreement.agreedPrice}/${agreement.unit})?\n\nOnce accepted, this agreement cannot be rejected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Accept',
          onPress: async () => {
            setUpdatingId(agreement.id);
            try {
              const res = await contractsService.respondToBuybackAgreement(
                agreement.id,
                resolvedFarmerId,
                'accept'
              );
              if (res.success && res.status) {
                setAgreements((prev) =>
                  prev.map((item) =>
                    item.id === agreement.id
                      ? { ...item, status: res.status as BuybackAgreementStatus }
                      : item
                  )
                );
                Alert.alert(
                  'Agreement Accepted',
                  `${agreement.agreementCode} is now active.`
                );
              } else {
                Alert.alert(
                  'Unable to Accept',
                  res.error || 'Could not accept this buyback agreement.'
                );
              }
            } finally {
              setUpdatingId(null);
            }
          },
        },
      ]
    );
  };

  const handleRejectAgreement = (agreement: BuybackAgreement) => {
    if (agreement.status !== 'pending' || !resolvedFarmerId) {
      Alert.alert(
        'Cannot Reject',
        'This buyback agreement has already been accepted and can no longer be rejected.'
      );
      return;
    }

    Alert.alert(
      'Reject Buyback Agreement',
      `Are you sure you want to reject agreement ${agreement.agreementCode} from ${agreement.supplierName}?`,
      [
        { text: 'Keep Pending', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            setUpdatingId(agreement.id);
            try {
              const res = await contractsService.respondToBuybackAgreement(
                agreement.id,
                resolvedFarmerId,
                'reject'
              );
              if (res.success && res.status) {
                setAgreements((prev) =>
                  prev.map((item) =>
                    item.id === agreement.id
                      ? { ...item, status: res.status as BuybackAgreementStatus }
                      : item
                  )
                );
                Alert.alert(
                  'Agreement Rejected',
                  `${agreement.agreementCode} has been declined.`
                );
              } else {
                Alert.alert(
                  'Unable to Reject',
                  res.error || 'Could not reject this buyback agreement.'
                );
              }
            } finally {
              setUpdatingId(null);
            }
          },
        },
      ]
    );
  };

  const getBadgeStyle = (status: BuybackAgreementStatus) => {
    switch (status) {
      case 'active':
        return {
          bg: isDark ? '#10351D' : '#DCFCE7',
          text: isDark ? '#4ADE80' : '#15803D',
          label: 'Active',
        };
      case 'fulfilled':
        return {
          bg: isDark ? '#0D294A' : '#DBEAFE',
          text: isDark ? '#60A5FA' : '#1E40AF',
          label: 'Fulfilled',
        };
      case 'rejected':
      case 'cancelled':
        return {
          bg: isDark ? '#3F1518' : '#FEE2E2',
          text: isDark ? '#F87171' : '#B91C1C',
          label: 'Rejected',
        };
      case 'pending':
      default:
        return {
          bg: isDark ? '#3B2C0A' : '#FEF3C7',
          text: isDark ? '#FBBF24' : '#B45309',
          label: 'Pending',
        };
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header */}
      <View style={[styles.header, isDark && styles.headerDark]}>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(farmer)')}
          style={[styles.backButton, isDark && styles.backButtonDark]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={20} color={isDark ? '#E8F5E9' : '#1C3723'} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
            Buyback projects &amp; agreements
          </Text>
          <Text style={[styles.headerSubtitle, isDark && styles.headerSubtitleDark]}>
            {showProjects ? 'Active supplier projects' : pendingCount > 0
              ? `${pendingCount} new offer${pendingCount > 1 ? 's' : ''} awaiting your response`
              : agreements.length > 0
                ? `${agreements.length} supplier buyback agreement${agreements.length === 1 ? '' : 's'}`
                : 'Guaranteed supplier harvest contracts'}
          </Text>
        </View>
      </View>

      <View style={styles.sectionTabs}>
        {(['projects', 'agreements'] as const).map((tab) => {
          const selected = showProjects === (tab === 'projects');
          return (
            <TouchableOpacity
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => router.setParams({ tab })}
              style={[styles.filterChip, styles.sectionTab, isDark && styles.filterChipDark,
                selected && styles.filterChipActive, selected && isDark && styles.filterChipActiveDark]}
            >
              <Text style={[styles.filterText, isDark && styles.filterTextDark, selected && styles.filterTextActive]}>
                {tab === 'projects' ? 'Projects' : pendingCount ? `Agreements (${pendingCount})` : 'Agreements'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {showProjects ? <BuybackProjects isDark={isDark} /> : <>
      {/* Filter Chips */}
      <View style={styles.filtersWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersList}
        >
          {FILTER_TABS.map((tab) => {
            const isSelected = activeFilter === tab;
            return (
              <TouchableOpacity
                key={tab}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                onPress={() => setActiveFilter(tab)}
                style={[
                  styles.filterChip,
                  isDark && styles.filterChipDark,
                  isSelected && styles.filterChipActive,
                  isSelected && isDark && styles.filterChipActiveDark,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    isDark && styles.filterTextDark,
                    isSelected && styles.filterTextActive,
                  ]}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* List */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#4ADE80' : '#255D35'}
            colors={['#255D35']}
          />
        }
      >
        {loading && !refreshing ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={isDark ? '#4ADE80' : '#255D35'} />
            <Text style={[styles.loadingText, isDark && styles.loadingTextDark]}>
              Loading buyback agreements...
            </Text>
          </View>
        ) : loadError && agreements.length === 0 ? (
          <View style={styles.centerBox}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={48}
              color={isDark ? '#F87171' : '#B91C1C'}
            />
            <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
              Unable to load agreements
            </Text>
            <Text style={[styles.emptySub, isDark && styles.emptySubDark]}>
              {loadError}
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => void loadAgreements()}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : filteredAgreements.length > 0 ? (
          filteredAgreements.map((agreement) => {
            const badge = getBadgeStyle(agreement.status);
            const isPending = agreement.status === 'pending';
            const isAccepted =
              agreement.status === 'active' || agreement.status === 'fulfilled';
            const isBusy = updatingId === agreement.id;

            const webKeyProps: Record<string, any> =
              Platform.OS === 'web'
                ? {
                    onKeyDown: (e: any) => {
                      if (e?.key === 'Enter' || e?.key === ' ') {
                        e.preventDefault?.();
                        handleOpenSupplierView(agreement);
                      }
                    },
                  }
                : {};

            return (
              <Pressable
                key={agreement.id}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`${agreement.agreementCode}, ${agreement.cropName}, Supplier ${agreement.supplierName}, status ${badge.label}`}
                accessibilityHint="Opens the supplier page for the issuer of this agreement"
                onPress={() => handleOpenSupplierView(agreement)}
                {...webKeyProps}
                style={({ pressed }) => [
                  styles.card,
                  isDark && styles.cardDark,
                  isPending && styles.cardPendingHighlight,
                  isPending && isDark && styles.cardPendingHighlightDark,
                  pressed && styles.cardPressed,
                ]}
              >
                <View style={styles.cardTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.codeText, isDark && styles.codeTextDark]}>
                      {agreement.agreementCode}
                    </Text>
                    <Text style={[styles.cropTitle, isDark && styles.cropTitleDark]}>
                      {agreement.cropName}
                    </Text>
                  </View>

                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.text }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                {/* Supplier Row */}
                <View style={styles.supplierRow}>
                  {agreement.supplierAvatar ? (
                    <Image
                      source={{ uri: agreement.supplierAvatar }}
                      style={styles.supplierAvatar}
                    />
                  ) : (
                    <View
                      style={[
                        styles.supplierAvatarFallback,
                        isDark && styles.supplierAvatarFallbackDark,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="storefront-outline"
                        size={16}
                        color={isDark ? '#4ADE80' : '#255D35'}
                      />
                    </View>
                  )}

                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.supplierName, isDark && styles.supplierNameDark]}
                      numberOfLines={1}
                    >
                      Supplier: {agreement.supplierName}
                      {agreement.supplierDistrict ? ` (${agreement.supplierDistrict})` : ''}
                    </Text>
                    <Text style={[styles.supplierSub, isDark && styles.supplierSubDark]}>
                      Tap card to view supplier & terms
                    </Text>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Chat with ${agreement.supplierName}`}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      router.push({
                        pathname: '/(farmer)/messages/[userId]',
                        params: {
                          userId: agreement.supplierId,
                          name: agreement.supplierName,
                          category: 'Request',
                          role: 'supplier',
                          avatar: agreement.supplierAvatar || '',
                        },
                      } as any);
                    }}
                    style={[styles.chatBtn, isDark && styles.chatBtnDark]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={15}
                      color={isDark ? '#4ADE80' : '#255D35'}
                    />
                    <Text style={[styles.chatBtnText, isDark && styles.chatBtnTextDark]}>
                      Chat
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Contract Metrics */}
                <View style={[styles.metricsBox, isDark && styles.metricsBoxDark]}>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                      Target Volume
                    </Text>
                    <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                      {agreement.targetQuantity} {agreement.unit}
                    </Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                      Agreed Price
                    </Text>
                    <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                      LKR {agreement.agreedPrice}/{agreement.unit}
                    </Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                      Commitment
                    </Text>
                    <Text style={[styles.metricHighlight, isDark && styles.metricHighlightDark]}>
                      LKR {agreement.totalCommitment.toLocaleString()}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardFooterMeta}>
                  {agreement.deadline ? (
                    <Text style={[styles.metaNote, isDark && styles.metaNoteDark]}>
                      Harvest Target: {agreement.deadline}
                    </Text>
                  ) : (
                    <Text style={[styles.metaNote, isDark && styles.metaNoteDark]}>
                      Issued {new Date(agreement.createdAt).toLocaleDateString()}
                    </Text>
                  )}
                  <View style={styles.viewSupplierLink}>
                    <Text style={[styles.viewSupplierText, isDark && styles.viewSupplierTextDark]}>
                      View Supplier
                    </Text>
                    <Feather
                      name="chevron-right"
                      size={14}
                      color={isDark ? '#4ADE80' : '#1E462C'}
                    />
                  </View>
                </View>

                {!!agreement.notes && (
                  <View style={[styles.notesBox, isDark && styles.notesBoxDark]}>
                    <Text style={[styles.notesText, isDark && styles.notesTextDark]}>
                      {agreement.notes}
                    </Text>
                  </View>
                )}

                {/* Pending Actions OR Accepted Lock Indicator */}
                {isPending && (
                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      disabled={isBusy}
                      activeOpacity={0.82}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleRejectAgreement(agreement);
                      }}
                      style={[styles.rejectBtn, isDark && styles.rejectBtnDark]}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#DC2626" />
                      ) : (
                        <>
                          <Feather name="x-circle" size={16} color="#DC2626" />
                          <Text style={styles.rejectBtnText}>Reject</Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={isBusy}
                      activeOpacity={0.85}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleAcceptAgreement(agreement);
                      }}
                      style={styles.acceptBtn}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Feather name="check-circle" size={16} color="#FFFFFF" />
                          <Text style={styles.acceptBtnText}>Accept</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}

                {isAccepted && (
                  <View style={[styles.lockedBanner, isDark && styles.lockedBannerDark]}>
                    <MaterialCommunityIcons
                      name="lock-check-outline"
                      size={16}
                      color={isDark ? '#4ADE80' : '#15803D'}
                    />
                    <Text style={[styles.lockedText, isDark && styles.lockedTextDark]}>
                      {agreement.status === 'active'
                        ? 'Accepted • Cancelling needs admin approval'
                        : 'Accepted • Cannot be rejected once confirmed'}
                    </Text>
                  </View>
                )}

                {(agreement.status === 'active' ||
                  (agreement.status === 'cancelled' &&
                    cancelRequests[agreement.id]?.status === 'approved')) && (
                  <CancellationControl
                    targetType="agreement"
                    targetId={agreement.id}
                    targetLabel={`agreement ${agreement.agreementCode} with ${agreement.supplierName}`}
                    request={cancelRequests[agreement.id]}
                    currentUserId={resolvedFarmerId}
                    isDark={isDark}
                    compact
                    onChanged={() => void loadAgreements(true)}
                  />
                )}
              </Pressable>
            );
          })
        ) : (
          <View style={styles.centerBox}>
            <MaterialCommunityIcons
              name="handshake-outline"
              size={52}
              color={isDark ? '#4ADE80' : '#8A9E8D'}
            />
            <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
              No buyback agreements yet
            </Text>
            <Text style={[styles.emptySub, isDark && styles.emptySubDark]}>
              {activeFilter === 'All'
                ? 'Buyback harvest agreements offered to you by suppliers will appear here.'
                : `No ${activeFilter.toLowerCase()} buyback agreements found.`}
            </Text>
          </View>
        )}
      </ScrollView>
      </>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sectionTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  sectionTab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  projectList: { padding: 16, paddingBottom: 100 },
  projectCard: { gap: 6 },
  projectPrice: { fontWeight: '700', color: '#21623D', fontSize: 16 },
  projectFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB',
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0DCD0',
    backgroundColor: '#FFFFFF',
  },
  headerDark: {
    backgroundColor: '#162219',
    borderBottomColor: '#1E2F23',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F0EFEA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonDark: {
    backgroundColor: '#203324',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: SERIF_FONT,
  },
  headerTitleDark: {
    color: '#E8F5E9',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#667569',
    marginTop: 1,
  },
  headerSubtitleDark: {
    color: '#9CB3A0',
  },
  filtersWrapper: {
    paddingVertical: 12,
  },
  filtersList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#E8E4DA',
  },
  filterChipDark: {
    backgroundColor: '#1A2B1E',
  },
  filterChipActive: {
    backgroundColor: '#1E462C',
  },
  filterChipActiveDark: {
    backgroundColor: '#2E6D43',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#465848',
  },
  filterTextDark: {
    color: '#98B39B',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13.5,
    color: '#5F7162',
  },
  loadingTextDark: {
    color: '#98B39B',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C3723',
    marginTop: 12,
  },
  emptyTitleDark: {
    color: '#F0F5F1',
  },
  emptySub: {
    fontSize: 13,
    color: '#6B7E6F',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  emptySubDark: {
    color: '#95A997',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EAE5D9',
    shadowColor: '#162A19',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  cardPendingHighlight: {
    borderColor: '#EBD38A',
    backgroundColor: '#FFFDF7',
  },
  cardPendingHighlightDark: {
    borderColor: '#665018',
    backgroundColor: '#1D291C',
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.992 }],
  },
  retryBtn: {
    marginTop: 14,
    backgroundColor: '#1E462C',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 16,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  cardFooterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 4,
  },
  viewSupplierLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewSupplierText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E462C',
  },
  viewSupplierTextDark: {
    color: '#4ADE80',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 10,
  },
  codeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7E6F',
  },
  codeTextDark: {
    color: '#95A997',
  },
  cropTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: SERIF_FONT,
    marginTop: 2,
  },
  cropTitleDark: {
    color: '#F0F5F1',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  supplierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  supplierAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  supplierAvatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E8F5EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  supplierAvatarFallbackDark: {
    backgroundColor: '#213526',
  },
  supplierName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1E3524',
  },
  supplierNameDark: {
    color: '#E8F5E9',
  },
  supplierSub: {
    fontSize: 11.5,
    color: '#6B7E6F',
  },
  supplierSubDark: {
    color: '#95A997',
  },
  chatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EBF5EC',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chatBtnDark: {
    backgroundColor: '#213526',
  },
  chatBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#255D35',
  },
  chatBtnTextDark: {
    color: '#4ADE80',
  },
  metricsBox: {
    flexDirection: 'row',
    backgroundColor: '#F7F5EE',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  metricsBoxDark: {
    backgroundColor: '#1E2F22',
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 10.5,
    color: '#6B7E6F',
    marginBottom: 2,
  },
  metricLabelDark: {
    color: '#95A997',
  },
  metricVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1C3723',
  },
  metricValDark: {
    color: '#F0F5F1',
  },
  metricHighlight: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E462C',
  },
  metricHighlightDark: {
    color: '#4ADE80',
  },
  metaNote: {
    fontSize: 12,
    color: '#5F7162',
    marginTop: 2,
    marginBottom: 6,
  },
  metaNoteDark: {
    color: '#98B39B',
  },
  notesBox: {
    backgroundColor: '#F7F5EE',
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  notesBoxDark: {
    backgroundColor: '#1E2F22',
  },
  notesText: {
    fontSize: 12.5,
    color: '#3A4F3E',
    lineHeight: 18,
  },
  notesTextDark: {
    color: '#C3D7C6',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    paddingVertical: 11,
  },
  rejectBtnDark: {
    backgroundColor: '#3A171A',
    borderColor: '#7F1D1D',
  },
  rejectBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
  },
  acceptBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E4D2B',
    borderRadius: 14,
    paddingVertical: 11,
  },
  acceptBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  lockedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#ECFDF3',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginTop: 12,
  },
  lockedBannerDark: {
    backgroundColor: '#13311E',
    borderColor: '#235A36',
  },
  lockedText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#15803D',
  },
  lockedTextDark: {
    color: '#4ADE80',
  },
});
