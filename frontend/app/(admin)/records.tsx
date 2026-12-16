<<<<<<< HEAD
import React, { useState, useMemo, useCallback, useEffect } from 'react';
=======
import React, { useCallback, useMemo, useRef, useState } from 'react';
>>>>>>> origin/main
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
<<<<<<< HEAD
  ImageBackground,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { supabase } from '@/lib/supabase';

interface LedgerRecordItem {
  id: string;
  traceId: string;
  type: 'Original' | 'Correction';
  isFlagged: boolean;
  title: string;
  stage: string;
  crop: string;
  farmer: string;
  location: string;
  notes?: string;
  integrityHash: string;
  time: string;
  recordedAt: string;
  dateGroup: 'TODAY' | 'YESTERDAY' | 'EARLIER';
  photoUrl?: string | null;
  nodeColor: 'orange' | 'green';
}

type RecordFilterOption = 'All' | 'Original' | 'Correction' | 'Flagged';

function formatActivityTitle(raw?: string | null, isCorrection?: boolean): string {
  if (isCorrection) return 'Correction Record';
  if (!raw) return 'Cultivation Record';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getDateGroup(dateStr?: string): 'TODAY' | 'YESTERDAY' | 'EARLIER' {
  if (!dateStr) return 'EARLIER';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'EARLIER';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  const itemTime = d.getTime();

  if (itemTime >= todayStart) return 'TODAY';
  if (itemTime >= yesterdayStart) return 'YESTERDAY';
  return 'EARLIER';
}

function formatTimeOrDate(dateStr?: string, group?: 'TODAY' | 'YESTERDAY' | 'EARLIER'): string {
  if (!dateStr) return 'Recent';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Recent';
  if (group === 'EARLIER') {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
=======
  Image,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { adminService } from '@/services/admin.service';
import type { TraceabilityAuditItem } from '@/services/admin.service';

type RecordFilterOption = 'All' | 'Original' | 'Correction';

const RECORD_FILTERS: RecordFilterOption[] = ['All', 'Original', 'Correction'];
const RECORDS_LIMIT = 100;

interface RecordDayGroup {
  key: string;
  label: string;
  records: TraceabilityAuditItem[];
}

function localDayKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatActivity(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDayLabel(key: string): string {
  if (key === 'unknown') return 'DATE UNAVAILABLE';
  const todayKey = localDayKey(new Date().toISOString());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === todayKey) return 'TODAY';
  if (key === localDayKey(yesterday.toISOString())) return 'YESTERDAY';

  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).toUpperCase();
>>>>>>> origin/main
}

export default function AdminRecordsScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

<<<<<<< HEAD
  const [records, setRecords] = useState<LedgerRecordItem[]>([]);
  const [totalSeasonCount, setTotalSeasonCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<RecordFilterOption>('All');

  const loadRecords = useCallback(async () => {
    try {
      const [recordsRes, countRes] = await Promise.all([
        supabase
          .from('cultivation_records')
          .select(
            'id, trace_id, stage, activity_type, notes, photo_url, location_name, recorded_at, is_correction, integrity_hash, farmer:profiles!cultivation_records_farmer_id_fkey(full_name, farm_name), harvest:harvests(crop_name)'
          )
          .order('recorded_at', { ascending: false })
          .limit(100),
        supabase
          .from('cultivation_records')
          .select('id', { count: 'exact', head: true }),
      ]);

      if (!recordsRes.error && Array.isArray(recordsRes.data)) {
        const mapped: LedgerRecordItem[] = recordsRes.data.map((row: any) => {
          const isCorrection = Boolean(row.is_correction);
          const hash = String(row.integrity_hash || '').trim();
          const hasValidHash = hash.length >= 8 && hash !== 'UNHASHED_LEGACY';
          const dateGroup = getDateGroup(row.recorded_at);

          return {
            id: row.id,
            traceId: row.trace_id || 'TR-LOG',
            type: isCorrection ? 'Correction' : 'Original',
            isFlagged: !hasValidHash,
            title: formatActivityTitle(row.activity_type, isCorrection),
            stage: row.stage ? formatActivityTitle(row.stage, false) : 'Cultivation',
            crop: row.harvest?.crop_name || 'Crop',
            farmer: row.farmer?.farm_name || row.farmer?.full_name || 'Farmer',
            location: row.location_name || 'Farm Plot',
            notes: row.notes || undefined,
            integrityHash: hash || 'MISSING',
            time: formatTimeOrDate(row.recorded_at, dateGroup),
            recordedAt: row.recorded_at,
            dateGroup,
            photoUrl: row.photo_url,
            nodeColor: isCorrection || !hasValidHash ? 'orange' : 'green',
          };
        });

        setRecords(mapped);
        setTotalSeasonCount(countRes.count ?? mapped.length);
      }
    } catch (err) {
      console.warn('[AdminRecords] Failed to load cultivation records:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRecords();
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedFilter('All');
  };

  const handleInspectRecord = (item: LedgerRecordItem) => {
    Alert.alert(
      `${item.traceId} • ${item.title}`,
      [
        `Crop: ${item.crop}`,
        `Stage: ${item.stage}`,
        `Farmer: ${item.farmer}`,
        `Location: ${item.location}`,
        item.notes ? `Notes: ${item.notes}` : null,
        `Integrity Hash: ${item.integrityHash.slice(0, 18)}...`,
      ]
        .filter(Boolean)
        .join('\n')
    );
  };

  const { todayCount, correctionsCount, flaggedCount, verifiedPct } = useMemo(() => {
    const todayTotal = records.filter((r) => r.dateGroup === 'TODAY').length;
    const correctionsTotal = records.filter((r) => r.type === 'Correction').length;
    const flaggedTotal = records.filter((r) => r.isFlagged).length;
    const pct =
      records.length === 0
        ? '100%'
        : `${(((records.length - flaggedTotal) / records.length) * 100).toFixed(1)}%`;

    return {
      todayCount: todayTotal,
      correctionsCount: correctionsTotal,
      flaggedCount: flaggedTotal,
      verifiedPct: pct,
    };
  }, [records]);

  const recordFilters: { label: RecordFilterOption; count?: number }[] = [
    { label: 'All' },
    { label: 'Original' },
    { label: 'Correction' },
    { label: 'Flagged', count: flaggedCount > 0 ? flaggedCount : undefined },
  ];

  const filteredRecords = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();

    return records.filter((rec) => {
      if (selectedFilter === 'Original' && rec.type !== 'Original') return false;
      if (selectedFilter === 'Correction' && rec.type !== 'Correction') return false;
      if (selectedFilter === 'Flagged' && !rec.isFlagged) return false;

      if (!trimmed) return true;
      const matchesTraceId = rec.traceId.toLowerCase().includes(trimmed);
      const matchesFarmer = rec.farmer.toLowerCase().includes(trimmed);
      const matchesCrop = rec.crop.toLowerCase().includes(trimmed);
      const matchesTitle = rec.title.toLowerCase().includes(trimmed);

      return matchesTraceId || matchesFarmer || matchesCrop || matchesTitle;
    });
  }, [records, searchQuery, selectedFilter]);

  const todayRecords = useMemo(
    () => filteredRecords.filter((r) => r.dateGroup === 'TODAY'),
    [filteredRecords]
  );
  const yesterdayRecords = useMemo(
    () => filteredRecords.filter((r) => r.dateGroup === 'YESTERDAY'),
    [filteredRecords]
  );
  const earlierRecords = useMemo(
    () => filteredRecords.filter((r) => r.dateGroup === 'EARLIER'),
    [filteredRecords]
  );

  const renderRecordGroup = (
    groupTitle: string,
    iconName: keyof typeof MaterialCommunityIcons.glyphMap,
    iconColor: string,
    items: LedgerRecordItem[]
  ) => {
    if (items.length === 0) return null;
    return (
      <View style={styles.dateGroupBlock}>
        <View style={styles.dateGroupHeaderRow}>
          <MaterialCommunityIcons name={iconName} size={13} color={iconColor} />
          <Text style={[styles.dateGroupHeaderText, { color: isDark ? '#A2BBA6' : '#8B9B8E' }]}>
            {groupTitle}
          </Text>
          <View style={[styles.dateGroupRule, { backgroundColor: isDark ? '#283D2C' : '#E2E7E0' }]} />
        </View>

        <View style={styles.timelineList}>
          <View
            style={[
              styles.timelineConnectingLine,
              { backgroundColor: isDark ? '#283D2C' : '#DDE3DA' },
            ]}
          />

          {items.map((item) => (
            <View key={item.id} style={styles.recordTimelineRow}>
              <View
                style={[
                  styles.timelineNode,
                  {
                    backgroundColor:
                      item.nodeColor === 'orange' ? '#E66926' : '#2E7D32',
                  },
                ]}
              />

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handleInspectRecord(item)}
                style={[
                  styles.recordCard,
                  { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                ]}
                accessibilityLabel={`${item.title}, ${item.crop}, ${item.farmer}`}
              >
                <View style={styles.thumbnailWrapper}>
                  <Image
                    source={
                      item.photoUrl && item.photoUrl.startsWith('http')
                        ? { uri: item.photoUrl }
                        : require('@/assets/images/auth_sprouts.jpg')
                    }
                    style={styles.recordThumbnail}
                  />
                  <View style={styles.thumbnailCameraPill}>
                    <Feather name="camera" size={10} color="#FFFFFF" />
                  </View>
                </View>

                <View style={styles.recordInfoCol}>
                  <View style={styles.recordMetaTopRow}>
                    <Text style={[styles.traceIdText, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                      {item.traceId}
                    </Text>
                    <View
                      style={[
                        styles.typeBadge,
                        item.type === 'Correction'
                          ? styles.typeBadgeCorrection
                          : styles.typeBadgeOriginal,
                      ]}
                    >
                      {item.type === 'Correction' ? (
                        <MaterialCommunityIcons
                          name="gas-station-outline"
                          size={10}
                          color="#C45A1A"
                        />
                      ) : (
                        <MaterialCommunityIcons
                          name="check-circle-outline"
                          size={10}
                          color="#3E6B47"
                        />
                      )}
                      <Text
                        style={[
                          styles.typeBadgeText,
                          item.type === 'Correction'
                            ? styles.typeBadgeTextCorrection
                            : styles.typeBadgeTextOriginal,
                        ]}
                      >
                        {item.type}
                      </Text>
                    </View>
                  </View>

                  <Text
                    style={[styles.recordTitleText, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>

                  <Text
                    style={[styles.recordSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}
                    numberOfLines={1}
                  >
                    {item.crop} • {item.farmer} • {item.time}
                  </Text>
                </View>

                <View style={styles.recordRightCol}>
                  {item.isFlagged && (
                    <View style={styles.flaggedIconCircle}>
                      <Feather name="bell" size={12} color="#E66926" />
                    </View>
                  )}
                  <Feather
                    name="chevron-right"
                    size={16}
                    color={isDark ? '#738C77' : '#94A396'}
                  />
                </View>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </View>
    );
  };
=======
  const [selectedFilter, setSelectedFilter] = useState<RecordFilterOption>('All');
  const [records, setRecords] = useState<TraceabilityAuditItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadRecords = useCallback(async (refresh = false) => {
    const currentRequestId = ++requestId.current;
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const result = await adminService.getTraceabilityAuditRecords(undefined, RECORDS_LIMIT);
      if (requestId.current === currentRequestId) {
        setRecords(result);
        setError(null);
      }
    } catch (loadError) {
      if (requestId.current === currentRequestId) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load crop activities.');
      }
    } finally {
      if (requestId.current === currentRequestId) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let refreshTimer: ReturnType<typeof setTimeout> | null = null;

      void loadRecords();

      const unsubscribe = adminService.subscribeToTraceabilityRecordChanges(() => {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          if (active) void loadRecords();
        }, 500);
      });

      return () => {
        active = false;
        if (refreshTimer) clearTimeout(refreshTimer);
        requestId.current += 1;
        unsubscribe();
      };
    }, [loadRecords])
  );

  const handleClearFilters = () => {
    setSelectedFilter('All');
  };

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      if (selectedFilter === 'Original' && record.isCorrection) return false;
      if (selectedFilter === 'Correction' && !record.isCorrection) return false;
      return true;
    });
  }, [records, selectedFilter]);

  const dayGroups = useMemo(() => {
    const groups = new Map<string, RecordDayGroup>();
    filteredRecords.forEach((record) => {
      const key = localDayKey(record.recordedAt);
      const group = groups.get(key);
      if (group) {
        group.records.push(record);
      } else {
        groups.set(key, { key, label: formatDayLabel(key), records: [record] });
      }
    });
    return Array.from(groups.values());
  }, [filteredRecords]);

  const todayCount = records.filter(
    (record) => localDayKey(record.recordedAt) === localDayKey(new Date().toISOString())
  ).length;
  const correctionCount = records.filter((record) => record.isCorrection).length;
  const hasFilters = selectedFilter !== 'All';
>>>>>>> origin/main

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0E1710' : '#F8F5F0' }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 120,
          },
        ]}
<<<<<<< HEAD
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
=======
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadRecords(true)}
            tintColor={theme.primary}
          />
        }
>>>>>>> origin/main
      >
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.subHeaderRow}>
              <MaterialCommunityIcons
                name="shield-check-outline"
                size={14}
                color={isDark ? '#A2BBA6' : '#6B7E6C'}
              />
              <Text style={[styles.subHeaderSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Immutable cultivation audit
              </Text>
            </View>
            <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>
              Records
            </Text>
          </View>

<<<<<<< HEAD
          <TouchableOpacity
            style={[styles.leafCircleButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
            activeOpacity={0.7}
            onPress={() => router.replace('/(admin)/reports' as any)}
=======
          {/* Decorative Action Button */}
          <TouchableOpacity
            style={[styles.leafCircleButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
            activeOpacity={0.7}
            disabled={true}
>>>>>>> origin/main
            accessibilityLabel="Cultivation reports"
          >
            <MaterialCommunityIcons
              name="chart-timeline-variant"
              size={18}
              color={theme.primary}
            />
          </TouchableOpacity>
        </View>

<<<<<<< HEAD
        {/* Live Connection Notice Banner */}
        <View style={styles.liveNoticeBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveNoticeText}>Connected to Supabase • Live Ledger</Text>
        </View>

        {/* Hero Card: Cultivation Records Summary */}
        <View style={styles.heroCardContainer}>
          <ImageBackground
            source={require('@/assets/images/orders_summary_bg.jpg')}
            style={styles.heroCardBackground}
            imageStyle={styles.heroCardImage}
          >
            <LinearGradient
              colors={['rgba(16, 40, 22, 0.45)', 'rgba(10, 25, 14, 0.88)']}
              style={styles.heroGradient}
            >
              <View style={styles.heroTopRow}>
                <View>
                  <Text style={styles.recordsMetricLabel}>Records this season</Text>
                  <View style={styles.recordsMetricRow}>
                    <Text style={styles.recordsCountNumber}>
                      {loading ? '—' : totalSeasonCount.toLocaleString()}
                    </Text>
                    <Text style={styles.recordsCountSubtext}>
                      +{todayCount} today
                    </Text>
                  </View>
                </View>

                <View style={styles.chainStatusPill}>
                  <View
                    style={[
                      styles.chainDot,
                      flaggedCount > 0 && { backgroundColor: '#F59E0B' },
                    ]}
                  />
                  <Text style={styles.chainStatusText}>
                    {flaggedCount > 0 ? `${flaggedCount} flagged` : 'Chain intact'}
                  </Text>
                </View>
              </View>

              <View style={styles.recordsShelf}>
                <View style={styles.recordStatCol}>
                  <MaterialCommunityIcons name="shield-check" size={15} color="#A6C0A1" />
                  <Text style={styles.recordStatNumber}>{loading ? '—' : verifiedPct}</Text>
                  <Text style={styles.recordStatLabel}>Verified</Text>
                </View>

                <View style={styles.recordStatCol}>
                  <MaterialCommunityIcons name="file-document-edit-outline" size={15} color="#A6C0A1" />
                  <Text style={styles.recordStatNumber}>{loading ? '—' : correctionsCount}</Text>
                  <Text style={styles.recordStatLabel}>Corrections</Text>
                </View>

                <View style={styles.recordStatCol}>
                  <MaterialCommunityIcons name="bell-ring-outline" size={15} color="#A6C0A1" />
                  <Text style={styles.recordStatNumber}>{loading ? '—' : flaggedCount}</Text>
                  <Text style={styles.recordStatLabel}>Flagged</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        {/* Immutability Banner */}
        <View style={[styles.immutabilityBanner, { backgroundColor: isDark ? '#1C3122' : '#1E3523' }]}>
=======
        {/* Live crop-activity summary */}
        <View style={styles.heroCardContainer}>
          <LinearGradient
            colors={['#214B2C', '#102816']}
            style={styles.heroGradient}
          >
            <View style={styles.heroTopRow}>
              <View>
                <Text style={styles.recordsMetricLabel}>Recent crop activities</Text>
                <View style={styles.recordsMetricRow}>
                  <Text style={styles.recordsCountNumber}>
                    {isLoading && records.length === 0 ? '—' : records.length.toLocaleString()}
                  </Text>
                  <Text style={styles.recordsCountSubtext}>latest records</Text>
                </View>
              </View>

              {isRefreshing && <ActivityIndicator color="#FFFFFF" />}
            </View>

            <View style={styles.recordsShelf}>
              <View style={styles.recordStatCol}>
                <MaterialCommunityIcons name="calendar-today" size={15} color="#A6C0A1" />
                <Text style={styles.recordStatNumber}>{todayCount.toLocaleString()}</Text>
                <Text style={styles.recordStatLabel}>Today</Text>
              </View>
              <View style={styles.recordStatCol}>
                <MaterialCommunityIcons name="file-document-edit-outline" size={15} color="#A6C0A1" />
                <Text style={styles.recordStatNumber}>{correctionCount.toLocaleString()}</Text>
                <Text style={styles.recordStatLabel}>Corrections</Text>
              </View>
              <View style={styles.recordStatCol}>
                <MaterialCommunityIcons name="sprout-outline" size={15} color="#A6C0A1" />
                <Text style={styles.recordStatNumber}>{filteredRecords.length.toLocaleString()}</Text>
                <Text style={styles.recordStatLabel}>Shown</Text>
              </View>
            </View>
          </LinearGradient>
        </View>

        {/* Immutability Banner (Records cannot be edited or deleted) */}
        {/* <View style={[styles.immutabilityBanner, { backgroundColor: isDark ? '#1C3122' : '#1E3523' }]}>
>>>>>>> origin/main
          <View style={styles.immutabilityIconCircle}>
            <MaterialCommunityIcons name="shield-lock-outline" size={18} color="#FFFFFF" />
          </View>
          <Text style={styles.immutabilityBannerText}>
            Records can&apos;t be edited or deleted. Mistakes are fixed with{' '}
            <Text style={styles.immutabilityHighlight}>linked correction records</Text>.
          </Text>
<<<<<<< HEAD
        </View>

        {/* Activity Ledger Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
            Activity ledger
          </Text>

          <View
            style={[
              styles.searchBarWrapper,
              { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
            ]}
          >
            <Feather
              name="search"
              size={18}
              color={isDark ? '#A2BBA6' : '#88A38E'}
              style={styles.searchIcon}
            />
            <TextInput
              style={[
                styles.searchInput,
                { color: isDark ? '#F0F5F1' : '#16301A' },
              ]}
              placeholder="Search ID, farmer, crop..."
              placeholderTextColor={isDark ? '#738C77' : '#94A396'}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Clear search input"
              >
                <Feather
                  name="x"
                  size={16}
                  color={isDark ? '#A2BBA6' : '#88A38E'}
                />
              </TouchableOpacity>
            )}
          </View>

=======
        </View> */}

        {/* Activity Ledger Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }, { marginBottom: spacing.sm },{marginTop: spacing.md}]}>
            Activity ledger
          </Text>

          {/* Filter Chips Bar */}
>>>>>>> origin/main
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRowContainer}
          >
<<<<<<< HEAD
            {recordFilters.map((filter) => {
              const isSelected = selectedFilter === filter.label;
              return (
                <TouchableOpacity
                  key={filter.label}
                  activeOpacity={0.8}
                  onPress={() => setSelectedFilter(filter.label)}
=======
            {RECORD_FILTERS.map((filter) => {
              const isSelected = selectedFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  activeOpacity={0.8}
                  onPress={() => setSelectedFilter(filter)}
>>>>>>> origin/main
                  style={[
                    styles.filterChip,
                    isSelected
                      ? styles.filterChipSelected
                      : [styles.filterChipUnselected, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }],
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
<<<<<<< HEAD
                  accessibilityLabel={`Filter by ${filter.label}`}
=======
                  accessibilityLabel={`Filter by ${filter}`}
>>>>>>> origin/main
                >
                  <View style={styles.filterChipContent}>
                    <Text
                      style={[
                        styles.filterChipText,
                        isSelected
                          ? styles.filterChipTextSelected
                          : [styles.filterChipTextUnselected, { color: isDark ? '#A2BBA6' : '#5C6E60' }],
                      ]}
                    >
<<<<<<< HEAD
                      {filter.label}
                    </Text>
                    {filter.count !== undefined && (
                      <View style={styles.filterCountBadge}>
                        <Text style={styles.filterCountBadgeText}>{filter.count}</Text>
                      </View>
                    )}
=======
                      {filter}
                    </Text>
>>>>>>> origin/main
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

<<<<<<< HEAD
          {loading ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <ActivityIndicator size="small" color={theme.primary} />
              <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C', marginTop: 10, marginBottom: 0 }]}>
                Loading cultivation records from Supabase...
              </Text>
            </View>
          ) : filteredRecords.length > 0 ? (
            <View style={styles.timelineWrapper}>
              {renderRecordGroup('TODAY', 'white-balance-sunny', '#E68A28', todayRecords)}
              {renderRecordGroup('YESTERDAY', 'weather-sunset', '#8B9B8E', yesterdayRecords)}
              {renderRecordGroup('EARLIER', 'calendar-clock', '#8B9B8E', earlierRecords)}
            </View>
          ) : (
            <View
              style={[
                styles.emptyStateCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <MaterialCommunityIcons
                name="file-search-outline"
                size={38}
                color={isDark ? '#A2BBA6' : '#88A38E'}
              />
              <Text
                style={[
                  styles.emptyStateTitle,
                  { color: isDark ? '#F0F5F1' : '#16301A' },
                ]}
              >
                No Records Found
              </Text>
              <Text
                style={[
                  styles.emptyStateSubtitle,
                  { color: isDark ? '#A2BBA6' : '#6B7E6C' },
                ]}
              >
                No cultivation entries matched &quot;{searchQuery}&quot;
                {selectedFilter !== 'All' ? ` in ${selectedFilter}` : ''}.
              </Text>
              <TouchableOpacity
                style={styles.resetButton}
                onPress={handleClearFilters}
                accessibilityLabel="Clear search and filter"
              >
                <Text style={styles.resetButtonText}>Clear Filters</Text>
              </TouchableOpacity>
            </View>
=======
          {error && records.length > 0 && (
            <Text style={styles.errorNotice}>Could not refresh crop activities: {error}</Text>
          )}

          {isLoading && records.length === 0 ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={[styles.emptyStateTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                Loading crop activities
              </Text>
            </View>
          ) : error && records.length === 0 ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={38}
                color="#D97706"
              />
              <Text style={[styles.emptyStateTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                Couldn&apos;t load records
              </Text>
              <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                {error}
              </Text>
              <TouchableOpacity
                style={styles.resetButton}
                onPress={() => void loadRecords(true)}
                accessibilityRole="button"
                accessibilityLabel="Retry loading crop activities"
              >
                <Text style={styles.resetButtonText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          ) : filteredRecords.length > 0 ? (
            <View style={styles.timelineWrapper}>
              {dayGroups.map((group) => (
                <View key={group.key} style={styles.dateGroupBlock}>
                  <View style={styles.dateGroupHeaderRow}>
                    <MaterialCommunityIcons
                      name={group.key === localDayKey(new Date().toISOString()) ? 'white-balance-sunny' : 'calendar-month-outline'}
                      size={13}
                      color={group.key === localDayKey(new Date().toISOString()) ? '#E68A28' : '#8B9B8E'}
                    />
                    <Text style={[styles.dateGroupHeaderText, { color: isDark ? '#A2BBA6' : '#8B9B8E' }]}>
                      {group.label}
                    </Text>
                    <View
                      style={[
                        styles.dateGroupRule,
                        { backgroundColor: isDark ? '#283D2C' : '#E2E7E0' },
                      ]}
                    />
                  </View>

                  <View style={styles.timelineList}>
                    <View
                      style={[
                        styles.timelineConnectingLine,
                        { backgroundColor: isDark ? '#283D2C' : '#DDE3DA' },
                      ]}
                    />
                    {group.records.map((item) => (
                      <View key={item.id} style={styles.recordTimelineRow}>
                        <View
                          style={[
                            styles.timelineNode,
                            { backgroundColor: item.isCorrection ? '#E66926' : '#2E7D32' },
                          ]}
                        />
                        <View
                          style={[
                            styles.recordCard,
                            { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                          ]}
                        >
                          <View style={styles.thumbnailWrapper}>
                            {item.photoUrl ? (
                              <Image
                                source={{ uri: item.photoUrl }}
                                style={styles.recordThumbnail}
                                accessibilityLabel={`${item.cropName} activity photo`}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.recordThumbnailPlaceholder,
                                  { backgroundColor: isDark ? '#253A2A' : '#EEF5EF' },
                                ]}
                              >
                                <MaterialCommunityIcons
                                  name="sprout-outline"
                                  size={23}
                                  color={isDark ? '#A2BBA6' : '#5C7B61'}
                                />
                              </View>
                            )}
                          </View>

                          <View style={styles.recordInfoCol}>
                            <View style={styles.recordMetaTopRow}>
                              <Text style={[styles.traceIdText, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                                {item.traceId}
                              </Text>
                              <View
                                style={[
                                  styles.typeBadge,
                                  item.isCorrection
                                    ? styles.typeBadgeCorrection
                                    : styles.typeBadgeOriginal,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.typeBadgeText,
                                    item.isCorrection
                                      ? styles.typeBadgeTextCorrection
                                      : styles.typeBadgeTextOriginal,
                                  ]}
                                >
                                  {item.isCorrection ? 'Correction' : formatActivity(item.stage)}
                                </Text>
                              </View>
                            </View>
                            <Text
                              style={[styles.recordTitleText, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                              numberOfLines={1}
                            >
                              {formatActivity(item.activityType || item.stage)}
                            </Text>
                            <Text
                              style={[styles.recordSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}
                              numberOfLines={2}
                            >
                              {item.cropName} • {item.farmerName} •{' '}
                              {new Date(item.recordedAt).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <MaterialCommunityIcons
                name={hasFilters ? 'file-search-outline' : 'sprout-outline'}
                size={38}
                color={isDark ? '#A2BBA6' : '#88A38E'}
              />
              <Text style={[styles.emptyStateTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {hasFilters ? 'No matching records' : 'No crop activities yet'}
              </Text>
              <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                {hasFilters
                  ? `No cultivation entries matched the ${selectedFilter.toLowerCase()} filter.`
                  : 'Farmer activities will appear here when they are recorded.'}
              </Text>
              {hasFilters && (
                <TouchableOpacity
                  style={styles.resetButton}
                  onPress={handleClearFilters}
                  accessibilityLabel="Clear record filter"
                >
                  <Text style={styles.resetButtonText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </View>
>>>>>>> origin/main
          )}
        </View>
      </ScrollView>

<<<<<<< HEAD
=======
      {/* 5-Tab Floating Shell with Records Active */}
>>>>>>> origin/main
      <AdminTabBar activeTab="records" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  headerLeft: {
    justifyContent: 'center',
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  subHeaderSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  leafCircleButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
<<<<<<< HEAD
  liveNoticeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E7EFE7',
    borderWidth: 1,
    borderColor: '#CFDEC0',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    marginVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#2E7D32',
  },
  liveNoticeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3E6646',
  },
=======
>>>>>>> origin/main
  heroCardContainer: {
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
    marginBottom: spacing.sm,
  },
<<<<<<< HEAD
  heroCardBackground: {
    width: '100%',
    minHeight: 185,
  },
  heroCardImage: {
    borderRadius: 22,
  },
=======
>>>>>>> origin/main
  heroGradient: {
    padding: spacing.md,
    borderRadius: 22,
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  recordsMetricLabel: {
    color: '#E8F5E9',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  recordsMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  recordsCountNumber: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -1,
  },
  recordsCountSubtext: {
    color: '#F4D068',
    fontSize: 13,
    fontWeight: '700',
    fontStyle: 'italic',
  },
<<<<<<< HEAD
  chainStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  chainDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#7CD958',
  },
  chainStatusText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
=======
>>>>>>> origin/main
  recordsShelf: {
    flexDirection: 'row',
    backgroundColor: 'rgba(16, 38, 22, 0.65)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  recordStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  recordStatNumber: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  recordStatLabel: {
    color: '#A6C0A1',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  immutabilityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginBottom: spacing.md,
  },
  immutabilityIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  immutabilityBannerText: {
    flex: 1,
    color: '#E8F5E9',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  immutabilityHighlight: {
    fontWeight: '700',
    color: '#FFFFFF',
    textDecorationLine: 'underline',
  },
  sectionContainer: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
<<<<<<< HEAD
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    marginTop: 6,
    marginBottom: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    paddingVertical: 0,
  },
=======
>>>>>>> origin/main
  filterRowContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    marginBottom: spacing.md,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipSelected: {
    backgroundColor: '#2E5E3A',
  },
  filterChipUnselected: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  filterChipContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  filterChipText: {
    fontSize: 12,
  },
  filterChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterChipTextUnselected: {
    fontWeight: '600',
  },
<<<<<<< HEAD
  filterCountBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E66926',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
=======
>>>>>>> origin/main
  timelineWrapper: {
    position: 'relative',
  },
  dateGroupBlock: {
    marginBottom: spacing.md,
  },
  dateGroupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  dateGroupHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  dateGroupRule: {
    flex: 1,
    height: 1,
  },
  timelineList: {
    position: 'relative',
    paddingLeft: 4,
    gap: spacing.sm,
  },
  timelineConnectingLine: {
    position: 'absolute',
    left: 10,
    top: 14,
    bottom: 14,
    width: 2,
    borderRadius: 1,
  },
  recordTimelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timelineNode: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    zIndex: 2,
  },
  recordCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  thumbnailWrapper: {
    position: 'relative',
    marginRight: 10,
  },
  recordThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 12,
  },
<<<<<<< HEAD
  thumbnailCameraPill: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
=======
  recordThumbnailPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 12,
>>>>>>> origin/main
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordInfoCol: {
    flex: 1,
  },
  recordMetaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  traceIdText: {
    fontSize: 10,
    fontWeight: '600',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  typeBadgeCorrection: {
    backgroundColor: '#FDF1EB',
  },
  typeBadgeOriginal: {
    backgroundColor: '#EEF5EF',
  },
  typeBadgeText: {
    fontSize: 9,
    fontWeight: '700',
  },
  typeBadgeTextCorrection: {
    color: '#C45A1A',
  },
  typeBadgeTextOriginal: {
    color: '#3E6B47',
  },
  recordTitleText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  recordSubtext: {
    fontSize: 11,
    fontWeight: '400',
  },
<<<<<<< HEAD
  recordRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 6,
  },
  flaggedIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FDF1EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
=======
>>>>>>> origin/main
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
<<<<<<< HEAD
=======
  errorNotice: {
    color: '#D97706',
    fontSize: 12,
    marginBottom: spacing.sm,
  },
>>>>>>> origin/main
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  emptyStateSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  resetButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
  },
  resetButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2C5E3D',
  },
<<<<<<< HEAD
});
=======
});
>>>>>>> origin/main
