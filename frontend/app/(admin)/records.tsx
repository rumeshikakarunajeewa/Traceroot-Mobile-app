import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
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
}

export default function AdminRecordsScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

  const [searchQuery, setSearchQuery] = useState('');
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
    setSearchQuery('');
    setSelectedFilter('All');
  };

  const filteredRecords = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();

    return records.filter((record) => {
      if (selectedFilter === 'Original' && record.isCorrection) return false;
      if (selectedFilter === 'Correction' && !record.isCorrection) return false;
      if (!trimmed) return true;
      return [
        record.traceId,
        record.farmerName,
        record.cropName,
        record.activityType,
        record.stage,
      ].some((value) => value.toLowerCase().includes(trimmed));
    });
  }, [records, searchQuery, selectedFilter]);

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
  const hasFilters = searchQuery.trim().length > 0 || selectedFilter !== 'All';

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
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadRecords(true)}
            tintColor={theme.primary}
          />
        }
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

          {/* Decorative Action Button */}
          <TouchableOpacity
            style={[styles.leafCircleButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
            activeOpacity={0.7}
            disabled={true}
            accessibilityLabel="Cultivation reports"
          >
            <MaterialCommunityIcons
              name="chart-timeline-variant"
              size={18}
              color={theme.primary}
            />
          </TouchableOpacity>
        </View>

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
        <View style={[styles.immutabilityBanner, { backgroundColor: isDark ? '#1C3122' : '#1E3523' }]}>
          <View style={styles.immutabilityIconCircle}>
            <MaterialCommunityIcons name="shield-lock-outline" size={18} color="#FFFFFF" />
          </View>
          <Text style={styles.immutabilityBannerText}>
            Records can&apos;t be edited or deleted. Mistakes are fixed with{' '}
            <Text style={styles.immutabilityHighlight}>linked correction records</Text>.
          </Text>
        </View>

        {/* Activity Ledger Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
            Activity ledger
          </Text>

          {/* Search Input Bar */}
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

          {/* Filter Chips Bar */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRowContainer}
          >
            {RECORD_FILTERS.map((filter) => {
              const isSelected = selectedFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  activeOpacity={0.8}
                  onPress={() => setSelectedFilter(filter)}
                  style={[
                    styles.filterChip,
                    isSelected
                      ? styles.filterChipSelected
                      : [styles.filterChipUnselected, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }],
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Filter by ${filter}`}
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
                      {filter}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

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
                  ? `No cultivation entries matched${searchQuery.trim() ? ` "${searchQuery.trim()}"` : ''}${
                      selectedFilter !== 'All' ? ` in ${selectedFilter.toLowerCase()} records` : ''
                    }.`
                  : 'Farmer activities will appear here when they are recorded.'}
              </Text>
              {hasFilters && (
                <TouchableOpacity
                  style={styles.resetButton}
                  onPress={handleClearFilters}
                  accessibilityLabel="Clear search and filters"
                >
                  <Text style={styles.resetButtonText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* 5-Tab Floating Shell with Records Active */}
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
  recordThumbnailPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 12,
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
  errorNotice: {
    color: '#D97706',
    fontSize: 12,
    marginBottom: spacing.sm,
  },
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
});
