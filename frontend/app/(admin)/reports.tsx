<<<<<<< HEAD
import React, { useState, useEffect, useCallback, useMemo } from 'react';
=======
import React, { useState } from 'react';
>>>>>>> origin/main
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ImageBackground,
  TouchableOpacity,
  Alert,
<<<<<<< HEAD
  ActivityIndicator,
  RefreshControl,
  Share,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
=======
  RefreshControl,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
>>>>>>> origin/main
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
<<<<<<< HEAD
import { supabase } from '@/lib/supabase';

type PeriodFilterOption = 'This week' | 'This month' | 'This season';

const PERIOD_OPTIONS: PeriodFilterOption[] = ['This week', 'This month', 'This season'];
const CHART_MAX_HEIGHT = 105;
const CROP_COLORS = ['#D96528', '#52734D', '#9BB796', '#8D6238', '#1E3523'];

interface RawRecord {
  id: string;
  recorded_at: string;
  integrity_hash: string | null;
  farmer_id: string;
}

interface RawHarvest {
  id: string;
  crop_name: string;
  farmer_id: string;
  status: string;
}

interface RawOrder {
  id: string;
  total_price: number | null;
  status: string;
  created_at: string;
}

interface RawFarmerProfile {
  id: string;
  role: string;
  district: string | null;
  is_verified: boolean;
}

function formatLkrCompact(amount: number): string {
  if (amount <= 0) return 'LKR 0';
  if (amount >= 1_000_000) return `LKR ${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `LKR ${(amount / 1_000).toFixed(1)}k`;
  return `LKR ${Math.round(amount)}`;
}

function isValidHash(hash: string | null): boolean {
  const clean = String(hash || '').trim();
  return clean.length >= 8 && clean !== 'UNHASHED_LEGACY';
=======
import { useAdminReports } from '@/hooks/useAdminReports';
import { COMPLIANCE_FOLLOW_UP, ReportPeriod } from '@/services/adminReports.service';
import { GeneratedSystemReport, systemReportService } from '@/services/systemReport.service';

const PERIOD_OPTIONS: { key: ReportPeriod; label: string }[] = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'season', label: 'This season' },
];

const CHART_MAX_HEIGHT = 105;

/** Crop mix colours, in order of share; "Other" always uses the last one. */
const CROP_COLORS = ['#D96528', '#52734D', '#9BB796', '#8D6238'];
const OTHER_CROP_COLOR = '#1E3523';

function formatLkr(value: number): string {
  if (value >= 1_000_000) return `LKR ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `LKR ${(value / 1_000).toFixed(1)}K`;
  return `LKR ${Math.round(value).toLocaleString()}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
>>>>>>> origin/main
}

export default function AdminReportsScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

<<<<<<< HEAD
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodFilterOption>('This month');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [records, setRecords] = useState<RawRecord[]>([]);
  const [harvests, setHarvests] = useState<RawHarvest[]>([]);
  const [orders, setOrders] = useState<RawOrder[]>([]);
  const [profiles, setProfiles] = useState<RawFarmerProfile[]>([]);

  const loadReportsData = useCallback(async () => {
    try {
      const [recRes, harvRes, ordRes, profRes] = await Promise.all([
        supabase
          .from('cultivation_records')
          .select('id, recorded_at, integrity_hash, farmer_id'),
        supabase
          .from('harvests')
          .select('id, crop_name, farmer_id, status'),
        supabase
          .from('orders')
          .select('id, total_price, status, created_at'),
        supabase
          .from('profiles')
          .select('id, role, district, is_verified'),
      ]);

      if (!recRes.error && recRes.data) setRecords(recRes.data as RawRecord[]);
      if (!harvRes.error && harvRes.data) setHarvests(harvRes.data as RawHarvest[]);
      if (!ordRes.error && ordRes.data) setOrders(ordRes.data as RawOrder[]);
      if (!profRes.error && profRes.data) setProfiles(profRes.data as RawFarmerProfile[]);
    } catch (err) {
      console.warn('[AdminReports] Failed to load analytics:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReportsData();
  }, [loadReportsData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadReportsData();
  };

  const periodCutoffMs = useMemo(() => {
    const now = Date.now();
    if (selectedPeriod === 'This week') return now - 7 * 24 * 60 * 60 * 1000;
    if (selectedPeriod === 'This month') return now - 30 * 24 * 60 * 60 * 1000;
    return 0; // 'This season' includes all records
  }, [selectedPeriod]);

  const filteredRecords = useMemo(() => {
    if (periodCutoffMs === 0) return records;
    return records.filter((r) => new Date(r.recorded_at).getTime() >= periodCutoffMs);
  }, [records, periodCutoffMs]);

  const filteredOrders = useMemo(() => {
    if (periodCutoffMs === 0) return orders;
    return orders.filter((o) => new Date(o.created_at).getTime() >= periodCutoffMs);
  }, [orders, periodCutoffMs]);

  const { recordsCaptured, tradeValueLabel, activeFarms, compliancePct } = useMemo(() => {
    const validTradeOrders = filteredOrders.filter(
      (o) => o.status !== 'declined' && o.status !== 'cancelled'
    );
    const tradeSum = validTradeOrders.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0);

    const farmerSet = new Set<string>();
    harvests.forEach((h) => farmerSet.add(h.farmer_id));
    if (farmerSet.size === 0) {
      profiles.filter((p) => p.role === 'farmer').forEach((p) => farmerSet.add(p.id));
    }

    const validCount = filteredRecords.filter((r) => isValidHash(r.integrity_hash)).length;
    const compPct =
      filteredRecords.length === 0
        ? 100
        : Math.round((validCount / filteredRecords.length) * 100);

    return {
      recordsCaptured: filteredRecords.length,
      tradeValueLabel: formatLkrCompact(tradeSum),
      activeFarms: farmerSet.size,
      compliancePct: compPct,
    };
  }, [filteredRecords, filteredOrders, harvests, profiles]);

  // 4-bucket activity chart for selected period
  const activityBars = useMemo(() => {
    const now = Date.now();
    const spanDays = selectedPeriod === 'This week' ? 7 : selectedPeriod === 'This month' ? 28 : 90;
    const bucketMs = (spanDays / 4) * 24 * 60 * 60 * 1000;
    const labels =
      selectedPeriod === 'This week'
        ? ['D1-2', 'D3-4', 'D5-6', 'Now']
        : ['W1', 'W2', 'W3', 'W4'];

    const counts = [0, 0, 0, 0];
    filteredRecords.forEach((r) => {
      const t = new Date(r.recorded_at).getTime();
      const age = now - t;
      if (age < 0) {
        counts[3]++;
      } else {
        const idxFromEnd = Math.floor(age / bucketMs);
        const bucketIdx = Math.max(0, Math.min(3, 3 - idxFromEnd));
        counts[bucketIdx]++;
      }
    });

    const maxVal = Math.max(...counts);
    return labels.map((label, i) => ({
      label,
      value: counts[i],
      isHighlight: maxVal > 0 && counts[i] === maxVal,
    }));
  }, [filteredRecords, selectedPeriod]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...activityBars.map((b) => b.value)),
    [activityBars]
  );

  const busiestBar = useMemo(() => {
    return activityBars.reduce((best, cur) => (cur.value >= best.value ? cur : best), activityBars[0]);
  }, [activityBars]);

  // Crop mix computed from harvests
  const cropMixItems = useMemo(() => {
    if (harvests.length === 0) return [];
    const countsMap: Record<string, number> = {};
    harvests.forEach((h) => {
      const name = (h.crop_name || 'Other').trim();
      countsMap[name] = (countsMap[name] || 0) + 1;
    });

    const sorted = Object.entries(countsMap).sort((a, b) => b[1] - a[1]);
    const top4 = sorted.slice(0, 4);
    const otherCount = sorted.slice(4).reduce((acc, [, c]) => acc + c, 0);
    const combined = otherCount > 0 ? [...top4, ['Other', otherCount] as [string, number]] : top4;
    const total = harvests.length;

    return combined.map(([name, count], idx) => ({
      name,
      count,
      pct: Math.max(1, Math.round((count / total) * 100)),
      color: CROP_COLORS[idx % CROP_COLORS.length],
    }));
  }, [harvests]);

  // Compliance by region computed from farmer profiles + cultivation records
  const regionStats = useMemo(() => {
    const farmers = profiles.filter((p) => p.role === 'farmer');
    if (farmers.length === 0) return [];

    const regionMap: Record<string, { farms: number; farmerIds: Set<string> }> = {};
    farmers.forEach((f) => {
      const region = (f.district || 'General / Unassigned').trim();
      if (!regionMap[region]) {
        regionMap[region] = { farms: 0, farmerIds: new Set() };
      }
      regionMap[region].farms++;
      regionMap[region].farmerIds.add(f.id);
    });

    return Object.entries(regionMap)
      .map(([region, info]) => {
        const regionRecords = records.filter((r) => info.farmerIds.has(r.farmer_id));
        let pct = 100;
        if (regionRecords.length > 0) {
          const valid = regionRecords.filter((r) => isValidHash(r.integrity_hash)).length;
          pct = Math.round((valid / regionRecords.length) * 100);
        } else {
          const verifiedFarms = farmers.filter(
            (f) => info.farmerIds.has(f.id) && f.is_verified
          ).length;
          pct = Math.round((verifiedFarms / info.farms) * 100);
        }
        return {
          region,
          farms: info.farms,
          pct,
          needsFollowUp: pct < 90,
        };
      })
      .sort((a, b) => b.farms - a.farms);
  }, [profiles, records]);

  const handleExport = async (reportName: string) => {
    try {
      const summaryText = [
        `TraceRoot Admin Report — ${reportName}`,
        `Period: ${selectedPeriod}`,
        `Generated: ${new Date().toLocaleString()}`,
        `--------------------------------`,
        `Records Captured: ${recordsCaptured}`,
        `Trade Value: ${tradeValueLabel}`,
        `Active Farms: ${activeFarms}`,
        `Compliance Rate: ${compliancePct}%`,
        `Total Registered Users: ${profiles.length}`,
        cropMixItems.length > 0
          ? `Top Crops: ${cropMixItems.map((c) => `${c.name} (${c.pct}%)`).join(', ')}`
          : null,
      ]
        .filter(Boolean)
        .join('\n');

      await Share.share({
        title: reportName,
        message: summaryText,
      });
    } catch (err: any) {
      Alert.alert('Export Error', err?.message || 'Unable to share report.');
    }
  };

  const handleGenerateCustomReport = () => {
    handleExport(`Full Platform Summary (${selectedPeriod})`);
=======
  const [selectedPeriod, setSelectedPeriod] = useState<ReportPeriod>('month');
  const [busyAction, setBusyAction] = useState<'generate' | 'share' | 'download' | null>(null);
  const [generatedReport, setGeneratedReport] = useState<GeneratedSystemReport | null>(null);
  const { data, isLoading, isRefreshing, isLive, error, refresh } = useAdminReports(selectedPeriod);

  const textMain = isDark ? '#F0F5F1' : '#16301A';
  const textMuted = isDark ? '#A2BBA6' : '#738275';
  const cardBg = isDark ? '#18271C' : '#FFFFFF';

  const periodLabel = data?.periodLabel ?? '';
  const maxBucket = Math.max(1, ...(data?.activity.map((b) => b.records) ?? [0]));
  const busiest = data?.activity.reduce(
    (best, b) => (b.records > best.records ? b : best),
    { label: '', records: 0, corrections: 0 }
  );

  const changeText =
    data?.changePercent === null || data?.changePercent === undefined
      ? data && data.records > 0
        ? 'first activity vs previous period'
        : 'no records yet this period'
      : `${data.changePercent >= 0 ? '+' : ''}${data.changePercent}% vs previous period`;

  const isBusy = busyAction !== null;

  const handleGenerateSystemReport = async () => {
    if (isBusy) return;
    setBusyAction('generate');
    try {
      const report = await systemReportService.generate(selectedPeriod);
      setGeneratedReport(report);
    } catch (err: any) {
      console.warn('[AdminReports] system report failed:', err);
      Alert.alert(
        'Report not generated',
        err?.message || 'Could not generate the full system report. Check your connection and try again.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareReport = async () => {
    if (!generatedReport || isBusy) return;
    setBusyAction('share');
    try {
      await systemReportService.share(generatedReport);
    } catch (err: any) {
      console.warn('[AdminReports] share failed:', err);
      Alert.alert('Could not share report', err?.message || 'Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadReport = async () => {
    if (!generatedReport || isBusy) return;
    setBusyAction('download');
    try {
      const saved = await systemReportService.download(generatedReport);
      if (saved && Platform.OS !== 'ios') {
        Alert.alert('Report downloaded', `${generatedReport.fileName} was saved to ${saved.location}.`);
      }
    } catch (err: any) {
      console.warn('[AdminReports] download failed:', err);
      Alert.alert('Could not download report', err?.message || 'Please try again.');
    } finally {
      setBusyAction(null);
    }
>>>>>>> origin/main
  };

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
=======
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
>>>>>>> origin/main
      >
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.subHeaderRow}>
<<<<<<< HEAD
              <MaterialCommunityIcons
                name="leaf"
                size={14}
                color={isDark ? '#A2BBA6' : '#6B7E6C'}
              />
              <Text style={[styles.subHeaderSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Platform insights
              </Text>
            </View>
            <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>
              Reports
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.chartCircleButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
            activeOpacity={0.7}
            onPress={onRefresh}
            accessibilityLabel="Refresh reports analytics"
          >
            <MaterialCommunityIcons
              name="chart-box-outline"
              size={18}
              color={theme.primary}
            />
=======
              <MaterialCommunityIcons name="leaf" size={14} color={textMuted} />
              <Text style={[styles.subHeaderSubtitle, { color: textMuted }]}>Platform insights</Text>
            </View>
            <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>Reports</Text>
          </View>

          <TouchableOpacity
            style={[styles.chartCircleButton, { backgroundColor: cardBg }]}
            activeOpacity={0.7}
            onPress={refresh}
            accessibilityRole="button"
            accessibilityLabel="Refresh reports"
          >
            <MaterialCommunityIcons name="chart-box-outline" size={18} color={theme.primary} />
>>>>>>> origin/main
          </TouchableOpacity>
        </View>

        {/* Period Buttons Row */}
        <View style={styles.periodRowContainer}>
          {PERIOD_OPTIONS.map((period) => {
<<<<<<< HEAD
            const isSelected = selectedPeriod === period;
            return (
              <TouchableOpacity
                key={period}
                activeOpacity={0.8}
                onPress={() => setSelectedPeriod(period)}
=======
            const isSelected = selectedPeriod === period.key;
            return (
              <TouchableOpacity
                key={period.key}
                activeOpacity={0.8}
                onPress={() => setSelectedPeriod(period.key)}
>>>>>>> origin/main
                style={[
                  styles.periodChip,
                  isSelected
                    ? styles.periodChipSelected
<<<<<<< HEAD
                    : [styles.periodChipUnselected, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }],
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Select period: ${period}`}
=======
                    : [styles.periodChipUnselected, { backgroundColor: cardBg }],
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Select period: ${period.label}`}
>>>>>>> origin/main
              >
                <Text
                  style={[
                    styles.periodChipText,
                    isSelected
                      ? styles.periodChipTextSelected
                      : [styles.periodChipTextUnselected, { color: isDark ? '#A2BBA6' : '#5C6E60' }],
                  ]}
                >
<<<<<<< HEAD
                  {period}
=======
                  {period.label}
>>>>>>> origin/main
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

<<<<<<< HEAD
        {/* Live Connection Banner */}
        <View style={styles.liveNoticeBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveNoticeText}>Connected to Supabase • Live Analytics</Text>
        </View>

        {loading ? (
          <View style={[styles.unavailablePeriodCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.unavailableSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C', marginTop: 12 }]}>
              Calculating live analytics from Supabase...
=======
        {/* Live status */}
        <View style={[styles.liveBadge, { backgroundColor: isDark ? '#1C3122' : '#E8F5E9' }]}>
          <View style={[styles.liveDot, isLive && styles.liveDotConnected]} />
          <Text style={[styles.liveBadgeText, { color: isDark ? '#A2BBA6' : '#2E5E3A' }]}>
            {isLive ? 'Live' : 'Connecting…'}
            {periodLabel ? ` · ${periodLabel}` : ''}
            {data ? ` · updated ${formatTime(data.generatedAt)}` : ''}
          </Text>
        </View>

        {error && (
          <View style={styles.errorBanner}>
            <MaterialCommunityIcons name="alert-circle-outline" size={14} color="#C45A1A" />
            <Text style={styles.errorText}>
              {data ? 'Could not refresh: ' : 'Could not load report: '}
              {error}
            </Text>
          </View>
        )}

        {!data ? (
          <View style={[styles.unavailablePeriodCard, { backgroundColor: cardBg }]}>
            {isLoading ? (
              <ActivityIndicator color={theme.primary} />
            ) : (
              <MaterialCommunityIcons name="cloud-alert-outline" size={36} color="#C45A1A" />
            )}
            <Text style={[styles.unavailableTitle, { color: textMain }]}>
              {isLoading ? 'Loading live report…' : 'Report unavailable'}
            </Text>
            <Text style={[styles.unavailableSubtitle, { color: textMuted }]}>
              {isLoading ? 'Gathering records, crops and regions.' : 'Pull down to try again.'}
>>>>>>> origin/main
            </Text>
          </View>
        ) : (
          <>
<<<<<<< HEAD
            {/* 1. Farm-Image Summary Hero Card */}
=======
            {/* 1. Summary Hero Card */}
>>>>>>> origin/main
            <View style={styles.heroCardContainer}>
              <ImageBackground
                source={require('@/assets/images/auth_sprouts.jpg')}
                style={styles.heroCardBackground}
                imageStyle={styles.heroCardImage}
              >
                <LinearGradient
                  colors={['rgba(16, 40, 22, 0.45)', 'rgba(10, 25, 14, 0.88)']}
                  style={styles.heroGradient}
                >
                  <View style={styles.heroTopRow}>
<<<<<<< HEAD
                    <Text style={styles.summaryMetricLabel}>Records captured</Text>
                    <View style={styles.summaryMetricRow}>
                      <Text style={styles.summaryCountNumber}>{recordsCaptured}</Text>
                      <Text style={styles.summaryCountSubtext}>{selectedPeriod}</Text>
=======
                    <Text style={styles.summaryMetricLabel}>Records captured · {periodLabel}</Text>
                    <View style={styles.summaryMetricRow}>
                      <Text style={styles.summaryCountNumber}>{data.records.toLocaleString()}</Text>
                      <Text style={styles.summaryCountSubtext}>{changeText}</Text>
>>>>>>> origin/main
                    </View>
                  </View>

                  <View style={styles.summaryShelf}>
                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="basket-outline" size={15} color="#A6C0A1" />
<<<<<<< HEAD
                      <Text style={styles.shelfStatNumber}>{tradeValueLabel}</Text>
                      <Text style={styles.shelfStatLabel}>Trade value</Text>
                    </View>

                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="sprout" size={15} color="#A6C0A1" />
                      <Text style={styles.shelfStatNumber}>{activeFarms}</Text>
                      <Text style={styles.shelfStatLabel}>Active farms</Text>
                    </View>

                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="shield-check-outline" size={15} color="#A6C0A1" />
                      <Text style={styles.shelfStatNumber}>{compliancePct}%</Text>
=======
                      <Text style={styles.shelfStatNumber}>{formatLkr(data.tradeValue)}</Text>
                      <Text style={styles.shelfStatLabel}>Trade value</Text>
                    </View>
                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="sprout" size={15} color="#A6C0A1" />
                      <Text style={styles.shelfStatNumber}>{data.activeFarms.toLocaleString()}</Text>
                      <Text style={styles.shelfStatLabel}>Active farms</Text>
                    </View>
                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="shield-check-outline" size={15} color="#A6C0A1" />
                      <Text style={styles.shelfStatNumber}>
                        {data.compliance === null ? '—' : `${data.compliance}%`}
                      </Text>
>>>>>>> origin/main
                      <Text style={styles.shelfStatLabel}>Compliance</Text>
                    </View>
                  </View>
                </LinearGradient>
              </ImageBackground>
            </View>

<<<<<<< HEAD
            {/* 2. "Record activity" Bar Chart Card */}
            <View
              style={[
                styles.activityCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <View style={styles.activityTopRow}>
                <Text style={[styles.activityTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                  Record activity
                </Text>
                <View style={styles.growthBadgePill}>
                  <MaterialCommunityIcons name="leaf" size={12} color="#2E7D32" />
                  <Text style={styles.growthBadgeText}>{compliancePct}% valid</Text>
                </View>
              </View>

              <View style={styles.busiestRow}>
                <Text style={[styles.busiestPrefix, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                  Busiest:{' '}
                </Text>
                <View style={styles.busiestUnderlineWrap}>
                  <Text style={[styles.busiestHighlight, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                    {busiestBar.label} · {busiestBar.value} records
=======
            {/* 2. Record activity */}
            <View style={[styles.activityCard, { backgroundColor: cardBg }]}>
              <View style={styles.activityTopRow}>
                <Text style={[styles.activityTitle, { color: textMain }]}>Record activity</Text>
                {data.changePercent !== null && (
                  <View
                    style={[
                      styles.growthBadgePill,
                      data.changePercent < 0 && styles.declineBadgePill,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={data.changePercent < 0 ? 'trending-down' : 'leaf'}
                      size={12}
                      color={data.changePercent < 0 ? '#C45A1A' : '#2E7D32'}
                    />
                    <Text
                      style={[styles.growthBadgeText, data.changePercent < 0 && styles.declineBadgeText]}
                    >
                      {data.changePercent >= 0 ? '+' : ''}
                      {data.changePercent}%
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.busiestRow}>
                <Text style={[styles.busiestPrefix, { color: textMuted }]}>
                  {busiest && busiest.records > 0 ? 'Busiest: ' : ''}
                </Text>
                <View style={busiest && busiest.records > 0 ? styles.busiestUnderlineWrap : undefined}>
                  <Text style={[styles.busiestHighlight, { color: textMain }]}>
                    {busiest && busiest.records > 0
                      ? `${busiest.label} · ${busiest.records} record${busiest.records === 1 ? '' : 's'}`
                      : 'No records captured in this period yet'}
>>>>>>> origin/main
                  </Text>
                </View>
              </View>

              <View style={styles.chartContainer}>
<<<<<<< HEAD
                {activityBars.map((item) => {
                  const rawHeight = Math.round((item.value / maxBarValue) * CHART_MAX_HEIGHT);
                  const barHeight = Math.max(6, rawHeight);

                  return (
                    <View key={item.label} style={styles.barColumn}>
                      <Text
                        style={[
                          styles.barValueText,
                          item.isHighlight ? styles.barValueHighlight : { color: isDark ? '#A2BBA6' : '#738275' },
                        ]}
                      >
                        {item.value}
                      </Text>

=======
                {data.activity.map((item) => {
                  const isHighlight = !!busiest && busiest.records > 0 && item.label === busiest.label;
                  const barHeight =
                    item.records === 0 ? 3 : Math.max(6, Math.round((item.records / maxBucket) * CHART_MAX_HEIGHT));
                  const correctionHeight =
                    item.records === 0 ? 0 : Math.round((item.corrections / item.records) * barHeight);

                  return (
                    <View
                      key={item.label}
                      style={styles.barColumn}
                      accessible
                      accessibilityLabel={`${item.label}: ${item.records} records, ${item.corrections} corrections`}
                    >
                      <Text
                        style={[
                          styles.barValueText,
                          isHighlight ? styles.barValueHighlight : { color: textMuted },
                        ]}
                      >
                        {item.records}
                      </Text>
>>>>>>> origin/main
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { height: barHeight },
<<<<<<< HEAD
                            item.isHighlight ? styles.barFillHighlight : styles.barFillNormal,
                          ]}
                        />
                      </View>

                      <Text style={[styles.barWeekLabel, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                        {item.label}
                      </Text>
=======
                            isHighlight ? styles.barFillHighlight : styles.barFillNormal,
                            item.records === 0 && { backgroundColor: isDark ? '#283D2C' : '#E5EAE3' },
                          ]}
                        >
                          {correctionHeight > 0 && (
                            <View style={[styles.barCorrection, { height: correctionHeight }]} />
                          )}
                        </View>
                      </View>
                      <Text style={[styles.barWeekLabel, { color: textMuted }]}>{item.label}</Text>
>>>>>>> origin/main
                    </View>
                  );
                })}
              </View>
<<<<<<< HEAD
            </View>

            {/* 3. "Crop mix" Section */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                Crop mix
              </Text>

              <View
                style={[
                  styles.cropMixCard,
                  { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                ]}
              >
                {cropMixItems.length === 0 ? (
                  <Text style={[styles.unavailableSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                    No harvest crop cycles logged yet.
=======

              <Text style={[styles.cardFootnote, { color: textMuted }]}>
                {data.corrections > 0
                  ? `${data.corrections} correction${data.corrections === 1 ? '' : 's'} (darker top of bar) · `
                  : ''}
                {data.previousRecords.toLocaleString()} records in the previous period
              </Text>
            </View>

            {/* 3. Crop mix */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: textMain }]}>Crop mix</Text>

              <View style={[styles.cropMixCard, { backgroundColor: cardBg }]}>
                {data.cropMix.length === 0 ? (
                  <Text style={[styles.emptyText, { color: textMuted }]}>
                    No crop journeys in the field during this period.
>>>>>>> origin/main
                  </Text>
                ) : (
                  <>
                    <View style={styles.stackedBarTrack}>
<<<<<<< HEAD
                      {cropMixItems.map((crop, idx) => (
                        <React.Fragment key={crop.name}>
                          {idx > 0 && <View style={styles.segmentGap} />}
                          <View
                            style={[
                              styles.stackedSegment,
                              { flex: crop.pct, backgroundColor: crop.color },
=======
                      {data.cropMix.map((item, i) => (
                        <React.Fragment key={item.crop}>
                          {i > 0 && <View style={styles.segmentGap} />}
                          <View
                            style={[
                              styles.stackedSegment,
                              {
                                flex: item.journeys,
                                backgroundColor:
                                  item.crop === 'Other' ? OTHER_CROP_COLOR : CROP_COLORS[i % CROP_COLORS.length],
                              },
>>>>>>> origin/main
                            ]}
                          />
                        </React.Fragment>
                      ))}
                    </View>

<<<<<<< HEAD
                    <View style={styles.legendContainer}>
                      <View style={styles.legendColumn}>
                        {cropMixItems
                          .filter((_, i) => i % 2 === 0)
                          .map((crop) => (
                            <View key={crop.name} style={styles.legendItemRow}>
                              <View style={styles.legendLabelWrap}>
                                <View style={[styles.legendDot, { backgroundColor: crop.color }]} />
                                <Text style={[styles.legendCropName, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                                  {crop.name}
                                </Text>
                              </View>
                              <Text style={[styles.legendPercentage, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                                {crop.pct}%
                              </Text>
                            </View>
                          ))}
                      </View>

                      <View style={styles.legendColumn}>
                        {cropMixItems
                          .filter((_, i) => i % 2 === 1)
                          .map((crop) => (
                            <View key={crop.name} style={styles.legendItemRow}>
                              <View style={styles.legendLabelWrap}>
                                <View style={[styles.legendDot, { backgroundColor: crop.color }]} />
                                <Text style={[styles.legendCropName, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                                  {crop.name}
                                </Text>
                              </View>
                              <Text style={[styles.legendPercentage, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                                {crop.pct}%
                              </Text>
                            </View>
                          ))}
                      </View>
                    </View>
=======
                    <View style={styles.legendGrid}>
                      {data.cropMix.map((item, i) => (
                        <View key={item.crop} style={styles.legendGridItem}>
                          <View style={styles.legendLabelWrap}>
                            <View
                              style={[
                                styles.legendDot,
                                {
                                  backgroundColor:
                                    item.crop === 'Other' ? OTHER_CROP_COLOR : CROP_COLORS[i % CROP_COLORS.length],
                                },
                              ]}
                            />
                            <Text style={[styles.legendCropName, { color: textMain }]} numberOfLines={1}>
                              {item.crop}
                            </Text>
                          </View>
                          <Text style={[styles.legendPercentage, { color: textMuted }]}>
                            {item.percent}% · {item.journeys}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <Text style={[styles.cardFootnote, { color: textMuted }]}>
                      Share of {data.cropJourneys} crop journey{data.cropJourneys === 1 ? '' : 's'} in the field
                    </Text>
>>>>>>> origin/main
                  </>
                )}
              </View>
            </View>

<<<<<<< HEAD
            {/* 4. "Compliance by region" Section */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                Compliance by region
              </Text>

              {regionStats.length === 0 ? (
                <View style={[styles.unavailablePeriodCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
                  <Text style={[styles.unavailableSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                    No farmer regional data found yet.
                  </Text>
                </View>
              ) : (
                <View style={styles.regionCardsList}>
                  {regionStats.map((item) => (
                    <View
                      key={item.region}
                      style={[
                        styles.regionCard,
                        { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                      ]}
                    >
                      <View style={[styles.regionIconCircle, { backgroundColor: isDark ? '#233827' : '#E8F5E9' }]}>
                        <MaterialCommunityIcons name="map-marker-outline" size={18} color="#2E7D32" />
                      </View>

                      <View style={styles.regionInfoCol}>
                        <View style={styles.regionHeaderRow}>
                          <Text style={[styles.regionNameText, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                            {item.region}
                          </Text>
                          <Text
                            style={[
                              styles.regionPercentageText,
                              item.needsFollowUp
                                ? { color: '#E66926' }
                                : { color: isDark ? '#A2BBA6' : '#738275' },
                            ]}
                          >
                            {item.pct}%
                          </Text>
                        </View>

                        <View style={[styles.progressTrack, { backgroundColor: isDark ? '#283D2C' : '#E5EAE3' }]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${item.pct}%`,
                                backgroundColor: item.needsFollowUp ? '#E66926' : '#5D7C49',
                              },
                            ]}
                          />
                        </View>

                        <View style={styles.regionFollowUpRow}>
                          <Text style={[styles.regionFarmsText, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                            {item.farms} {item.farms === 1 ? 'farm' : 'farms'}
                          </Text>
                          {item.needsFollowUp && (
                            <Text style={styles.needsFollowUpText}>needs follow-up</Text>
                          )}
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* 5. "Ready to export" Section */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                Ready to export
              </Text>

              <View style={styles.exportCardsList}>
                <View
                  style={[
                    styles.exportCard,
                    { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                  ]}
                >
                  <View style={styles.exportIconSquare}>
                    <MaterialCommunityIcons name="shield-check-outline" size={20} color="#FFFFFF" />
                  </View>

                  <View style={styles.exportInfoCol}>
                    <Text
                      style={[styles.exportTitleText, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                      numberOfLines={1}
                    >
                      Traceability compliance
                    </Text>
                    <Text style={[styles.exportSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                      Live Summary • {compliancePct}% verified
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.exportButton}
                    activeOpacity={0.8}
                    onPress={() => handleExport('Traceability compliance')}
                    accessibilityRole="button"
                    accessibilityLabel="Export Traceability compliance report"
                  >
                    <Feather name="share-2" size={13} color="#FFFFFF" />
                    <Text style={styles.exportButtonText}>Export</Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.exportCard,
                    { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                  ]}
                >
                  <View style={styles.exportIconSquare}>
                    <MaterialCommunityIcons name="basket-outline" size={20} color="#FFFFFF" />
                  </View>

                  <View style={styles.exportInfoCol}>
                    <Text
                      style={[styles.exportTitleText, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                      numberOfLines={1}
                    >
                      Harvest & trade summary
                    </Text>
                    <Text style={[styles.exportSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                      Live Summary • {tradeValueLabel}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.exportButton}
                    activeOpacity={0.8}
                    onPress={() => handleExport('Harvest & trade summary')}
                    accessibilityRole="button"
                    accessibilityLabel="Export Harvest & trade summary report"
                  >
                    <Feather name="share-2" size={13} color="#FFFFFF" />
                    <Text style={styles.exportButtonText}>Export</Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.exportCard,
                    { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                  ]}
                >
                  <View style={styles.exportIconSquare}>
                    <MaterialCommunityIcons name="account-group-outline" size={20} color="#FFFFFF" />
                  </View>

                  <View style={styles.exportInfoCol}>
                    <Text
                      style={[styles.exportTitleText, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                      numberOfLines={1}
                    >
                      User growth report
                    </Text>
                    <Text style={[styles.exportSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                      Live Summary • {profiles.length} total users
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.exportButton}
                    activeOpacity={0.8}
                    onPress={() => handleExport('User growth report')}
                    accessibilityRole="button"
                    accessibilityLabel="Export User growth report"
                  >
                    <Feather name="share-2" size={13} color="#FFFFFF" />
                    <Text style={styles.exportButtonText}>Export</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* 6. "Generate custom report" Full-Width Action Button */}
            <TouchableOpacity
              style={styles.customReportButton}
              activeOpacity={0.85}
              onPress={handleGenerateCustomReport}
              accessibilityRole="button"
              accessibilityLabel="Generate custom report"
            >
              <MaterialCommunityIcons name="file-document-edit-outline" size={18} color="#FFFFFF" />
              <Text style={styles.customReportButtonText}>
                Generate custom report
              </Text>
            </TouchableOpacity>
=======
            {/* 4. Compliance by region */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: textMain }]}>Compliance by region</Text>
              <Text style={[styles.sectionSubtitle, { color: textMuted }]}>
                Records with photo evidence and a valid integrity seal
              </Text>

              <View style={styles.regionCardsList}>
                {data.regions.length === 0 ? (
                  <View style={[styles.regionCard, { backgroundColor: cardBg }]}>
                    <Text style={[styles.emptyText, { color: textMuted }]}>
                      No farms with crops or records in this period.
                    </Text>
                  </View>
                ) : (
                  data.regions.map((region) => {
                    const needsFollowUp =
                      region.compliance !== null && region.compliance < COMPLIANCE_FOLLOW_UP;
                    const accent = needsFollowUp ? '#E66926' : '#5D7C49';
                    return (
                      <View key={region.region} style={[styles.regionCard, { backgroundColor: cardBg }]}>
                        <View
                          style={[
                            styles.regionIconCircle,
                            { backgroundColor: needsFollowUp ? (isDark ? '#3A251B' : '#FCEFE9') : isDark ? '#233827' : '#E8F5E9' },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name="map-marker-outline"
                            size={18}
                            color={needsFollowUp ? '#E66926' : '#2E7D32'}
                          />
                        </View>

                        <View style={styles.regionInfoCol}>
                          <View style={styles.regionHeaderRow}>
                            <Text style={[styles.regionNameText, { color: textMain }]} numberOfLines={1}>
                              {region.region}
                            </Text>
                            <Text
                              style={[
                                styles.regionPercentageText,
                                { color: needsFollowUp ? '#E66926' : textMuted },
                              ]}
                            >
                              {region.compliance === null ? 'No records' : `${region.compliance}%`}
                            </Text>
                          </View>

                          <View style={[styles.progressTrack, { backgroundColor: isDark ? '#283D2C' : '#E5EAE3' }]}>
                            <View
                              style={[
                                styles.progressFill,
                                { width: `${region.compliance ?? 0}%`, backgroundColor: accent },
                              ]}
                            />
                          </View>

                          <View style={styles.regionFollowUpRow}>
                            <Text style={[styles.regionFarmsText, { color: textMuted }]}>
                              {region.farms} farm{region.farms === 1 ? '' : 's'} · {region.records} record
                              {region.records === 1 ? '' : 's'}
                            </Text>
                            {needsFollowUp && (
                              <Text style={styles.needsFollowUpText}>
                                needs follow-up · {region.missingEvidence} missing evidence
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </View>

            {/* 6. Generate full system report (PDF) */}
            <TouchableOpacity
              style={[styles.customReportButton, isBusy && styles.customReportButtonBusy]}
              activeOpacity={0.85}
              onPress={handleGenerateSystemReport}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityState={{ busy: busyAction === 'generate', disabled: isBusy }}
              accessibilityLabel={`Generate full system report for ${periodLabel || 'the selected period'}`}
            >
              {busyAction === 'generate' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <MaterialCommunityIcons name="file-document-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.customReportButtonText}>
                {busyAction === 'generate'
                  ? 'Generating report…'
                  : generatedReport
                    ? 'Generate new full system report'
                    : 'Generate full system report'}
              </Text>
            </TouchableOpacity>
            <Text style={[styles.reportButtonHint, { color: textMuted }]}>
              {Platform.OS === 'web' ? 'Report' : 'PDF'} with platform overview, {periodLabel || 'period'} activity,
              crop mix, regional compliance, role pipelines, buyback projects and governance.
            </Text>

            {generatedReport && (
              <View style={[styles.readyCard, { backgroundColor: cardBg }]}>
                <View style={styles.readyHeader}>
                  <View style={[styles.readyIcon, { backgroundColor: isDark ? '#233827' : '#E8F5E9' }]}>
                    <MaterialCommunityIcons
                      name={Platform.OS === 'web' ? 'file-document-outline' : 'file-pdf-box'}
                      size={22}
                      color="#2E7D32"
                    />
                  </View>
                  <View style={styles.readyInfo}>
                    <Text style={[styles.readyTitle, { color: textMain }]}>Report ready</Text>
                    <Text style={[styles.readySub, { color: textMuted }]} numberOfLines={1}>
                      {generatedReport.fileName}
                    </Text>
                    <Text style={[styles.readySub, { color: textMuted }]}>
                      {generatedReport.periodLabel} · {formatTime(generatedReport.generatedAt)}
                      {generatedReport.pages ? ` · ${generatedReport.pages} page${generatedReport.pages === 1 ? '' : 's'}` : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.readyActions}>
                  <TouchableOpacity
                    style={[styles.readyButton, styles.readyButtonPrimary, isBusy && styles.customReportButtonBusy]}
                    activeOpacity={0.85}
                    onPress={handleShareReport}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel="Share report"
                  >
                    {busyAction === 'share' ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <MaterialCommunityIcons name="share-variant-outline" size={17} color="#FFFFFF" />
                    )}
                    <Text style={styles.readyButtonPrimaryText}>Share</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.readyButton,
                      { borderColor: isDark ? '#3A5A40' : '#2E5E3A' },
                      isBusy && styles.customReportButtonBusy,
                    ]}
                    activeOpacity={0.85}
                    onPress={handleDownloadReport}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel="Download report"
                  >
                    {busyAction === 'download' ? (
                      <ActivityIndicator size="small" color={isDark ? '#A2BBA6' : '#2E5E3A'} />
                    ) : (
                      <MaterialCommunityIcons name="download-outline" size={17} color={isDark ? '#A2BBA6' : '#2E5E3A'} />
                    )}
                    <Text style={[styles.readyButtonText, { color: isDark ? '#CFE3D2' : '#2E5E3A' }]}>Download</Text>
                  </TouchableOpacity>
                </View>

                {Platform.OS !== 'web' && (
                  <Text style={[styles.readyHint, { color: textMuted }]}>
                    {Platform.OS === 'android'
                      ? 'Download asks for a folder (e.g. Downloads) and saves the PDF there.'
                      : 'Download opens the share sheet — choose “Save to Files”.'}
                  </Text>
                )}
              </View>
            )}
>>>>>>> origin/main
          </>
        )}
      </ScrollView>

<<<<<<< HEAD
=======
      {/* 5-Tab Floating Shell with Reports Active */}
>>>>>>> origin/main
      <AdminTabBar activeTab="reports" />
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
  chartCircleButton: {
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
  periodRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: spacing.sm,
  },
  periodChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodChipSelected: {
    backgroundColor: '#2E5E3A',
  },
  periodChipUnselected: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  periodChipText: {
    fontSize: 12,
  },
  periodChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  periodChipTextUnselected: {
    fontWeight: '600',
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
    marginVertical: spacing.xs,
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
    marginVertical: spacing.sm,
  },
  heroCardBackground: {
    width: '100%',
    minHeight: 185,
  },
  heroCardImage: {
    borderRadius: 22,
  },
  heroGradient: {
    padding: spacing.md,
    borderRadius: 22,
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTopRow: {
    marginBottom: spacing.sm,
  },
  summaryMetricLabel: {
    color: '#E8F5E9',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  summaryMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  summaryCountNumber: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: -1,
  },
  summaryCountSubtext: {
    color: '#F4D068',
    fontSize: 13,
    fontWeight: '700',
    fontStyle: 'italic',
  },
  summaryShelf: {
    flexDirection: 'row',
    backgroundColor: 'rgba(16, 38, 22, 0.65)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  shelfStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  shelfStatNumber: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  shelfStatLabel: {
    color: '#A6C0A1',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  activityCard: {
    borderRadius: 22,
    padding: 16,
    marginVertical: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  activityTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  activityTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  growthBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF5EF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  growthBadgeText: {
    color: '#2E7D32',
    fontSize: 11,
    fontWeight: '700',
  },
  busiestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  busiestPrefix: {
    fontSize: 12,
    fontWeight: '500',
  },
  busiestUnderlineWrap: {
    borderBottomWidth: 1,
    borderBottomColor: '#A6C0A1',
    borderStyle: 'dashed',
  },
  busiestHighlight: {
    fontSize: 12,
    fontWeight: '700',
  },
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 10,
    paddingHorizontal: 8,
    height: 160,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
    marginHorizontal: 5,
  },
  barValueText: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  barValueHighlight: {
    color: '#E66926',
    fontWeight: '800',
  },
  barTrack: {
    width: '100%',
    height: 110,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '100%',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  barFillNormal: {
    backgroundColor: '#6B9071',
  },
  barFillHighlight: {
    backgroundColor: '#E68A28',
  },
  barWeekLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 8,
  },
<<<<<<< HEAD
=======

  // Crop Mix Section
>>>>>>> origin/main
  cropMixCard: {
    borderRadius: 22,
    padding: 16,
    marginTop: spacing.xs,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  stackedBarTrack: {
    flexDirection: 'row',
    height: 14,
    borderRadius: 7,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  stackedSegment: {
    height: '100%',
  },
  segmentGap: {
    width: 2,
  },
<<<<<<< HEAD
  legendContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  legendColumn: {
    flex: 1,
    gap: 10,
  },
  legendItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: spacing.sm,
  },
=======
>>>>>>> origin/main
  legendLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendCropName: {
    fontSize: 12,
    fontWeight: '600',
  },
  legendPercentage: {
    fontSize: 12,
    fontWeight: '500',
  },
<<<<<<< HEAD
=======

  // Compliance by Region Section
>>>>>>> origin/main
  regionCardsList: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  regionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  regionIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  regionInfoCol: {
    flex: 1,
  },
  regionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  regionNameText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  regionPercentageText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  regionFarmsText: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  regionFollowUpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  needsFollowUpText: {
    color: '#E66926',
    fontSize: 11,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
<<<<<<< HEAD
  exportCardsList: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  exportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  exportIconSquare: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#1E3523',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  exportInfoCol: {
    flex: 1,
  },
  exportTitleText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  exportSubtext: {
    fontSize: 11,
    fontWeight: '500',
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E3523',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  exportButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
=======

  // Custom Report Action Button
>>>>>>> origin/main
  customReportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E3523',
    height: 52,
    borderRadius: radius.full,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
<<<<<<< HEAD
=======
  customReportButtonBusy: {
    opacity: 0.75,
  },
  reportButtonHint: {
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  readyCard: {
    borderRadius: 20,
    padding: 14,
    marginBottom: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  readyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  readyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  readyInfo: {
    flex: 1,
  },
  readyTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 2,
  },
  readySub: {
    fontSize: 11,
    fontWeight: '500',
  },
  readyActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  readyButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  readyButtonPrimary: {
    backgroundColor: '#1E3523',
    borderColor: '#1E3523',
  },
  readyButtonPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  readyButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  readyHint: {
    fontSize: 11,
    marginTop: 10,
    textAlign: 'center',
  },
>>>>>>> origin/main
  customReportButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
<<<<<<< HEAD
=======

>>>>>>> origin/main
  unavailablePeriodCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: 22,
    marginVertical: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
<<<<<<< HEAD
=======
  unavailableTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: spacing.sm,
    marginBottom: 4,
  },
>>>>>>> origin/main
  unavailableSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  sectionContainer: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: spacing.xs,
  },
<<<<<<< HEAD
});
=======
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    marginVertical: spacing.xs,
    alignSelf: 'flex-start',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#A6C0A1',
  },
  liveDotConnected: {
    backgroundColor: '#2E7D32',
  },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(196, 90, 26, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    marginVertical: spacing.xs,
  },
  errorText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#C45A1A',
  },
  declineBadgePill: {
    backgroundColor: '#FCEFE9',
  },
  declineBadgeText: {
    color: '#C45A1A',
  },
  barCorrection: {
    width: '100%',
    backgroundColor: '#8D4F1E',
    opacity: 0.85,
  },
  cardFootnote: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: spacing.sm,
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  legendGridItem: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: spacing.sm,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginBottom: spacing.xs,
  },
  emptyText: {
    flex: 1,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});
>>>>>>> origin/main
