import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ImageBackground,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { useDarkMode } from '@/store/uiStore';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { supabase } from '@/lib/supabase';
import { adminService, AdminUserItem } from '@/services/admin.service';

interface OverviewStats {
  farmers: number;
  buyers: number;
  suppliers: number;
  records: number;
  pendingVerifications: number;
  recordsToday: number;
  activeJourneys: number;
  activeContracts: number;
  harvestsListed: number;
}

interface RecentRecordRow {
  id: string;
  traceId: string;
  activityLabel: string;
  farmerName: string;
  cropName: string;
  timeLabel: string;
  photoUrl?: string | null;
  isCorrection: boolean;
}

function formatActivityLabel(raw?: string | null, isCorrection?: boolean): string {
  if (isCorrection) return 'Correction Record';
  if (!raw) return 'Cultivation Record';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatTime(dateStr?: string): string {
  if (!dateStr) return 'Recent';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function AdminOverviewScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<OverviewStats>({
    farmers: 0,
    buyers: 0,
    suppliers: 0,
    records: 0,
    pendingVerifications: 0,
    recordsToday: 0,
    activeJourneys: 0,
    activeContracts: 0,
    harvestsListed: 0,
  });
  const [pendingUsers, setPendingUsers] = useState<AdminUserItem[]>([]);
  const [recentRecords, setRecentRecords] = useState<RecentRecordRow[]>([]);

  const loadOverview = useCallback(async () => {
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const [
        usersList,
        pendingReqs,
        recordsCountRes,
        recordsTodayRes,
        activeHarvestsRes,
        buybackContractsRes,
        listedHarvestsRes,
        recentRecordsRes,
      ] = await Promise.all([
        adminService.getUsers('all', undefined, 500),
        adminService.getVerificationRequests('pending'),
        supabase.from('cultivation_records').select('id', { count: 'exact', head: true }),
        supabase
          .from('cultivation_records')
          .select('id', { count: 'exact', head: true })
          .gte('recorded_at', todayStart.toISOString()),
        supabase.from('harvests').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase
          .from('buyback_agreements')
          .select('id', { count: 'exact', head: true })
          .in('status', ['active', 'matched', 'in_progress', 'pending']),
        supabase
          .from('harvest_listings')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true),
        supabase
          .from('cultivation_records')
          .select(
            'id, trace_id, activity_type, photo_url, recorded_at, is_correction, farmer:profiles!cultivation_records_farmer_id_fkey(full_name, farm_name), harvest:harvests(crop_name)'
          )
          .order('recorded_at', { ascending: false })
          .limit(3),
      ]);

      const farmers = usersList.filter((u) => u.role === 'farmer').length;
      const buyers = usersList.filter((u) => u.role === 'buyer').length;
      const suppliers = usersList.filter((u) => u.role === 'supplier').length;
      const unverified = usersList.filter((u) => u.role !== 'admin' && !u.isVerified);

      setStats({
        farmers,
        buyers,
        suppliers,
        records: recordsCountRes.count ?? 0,
        pendingVerifications:
          pendingReqs.length > 0 ? pendingReqs.length : unverified.length,
        recordsToday: recordsTodayRes.count ?? 0,
        activeJourneys: activeHarvestsRes.count ?? 0,
        activeContracts: buybackContractsRes.count ?? 0,
        harvestsListed: listedHarvestsRes.count ?? 0,
      });

      setPendingUsers(unverified.slice(0, 3));

      if (!recentRecordsRes.error && Array.isArray(recentRecordsRes.data)) {
        setRecentRecords(
          recentRecordsRes.data.map((row: any) => ({
            id: row.id,
            traceId: row.trace_id || 'TR-LOG',
            activityLabel: formatActivityLabel(row.activity_type, row.is_correction),
            farmerName: row.farmer?.farm_name || row.farmer?.full_name || 'Farmer',
            cropName: row.harvest?.crop_name || 'Crop',
            timeLabel: formatTime(row.recorded_at),
            photoUrl: row.photo_url,
            isCorrection: Boolean(row.is_correction),
          }))
        );
      }
    } catch (err) {
      console.warn('[AdminOverview] Failed to load live overview:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const onRefresh = () => {
    setRefreshing(true);
    loadOverview();
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0E1710' : '#F8F5F0' }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 110,
          },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={[styles.shieldBadge, { backgroundColor: isDark ? '#1C3122' : '#E8F5E9' }]}>
              <MaterialCommunityIcons
                name="shield-check-outline"
                size={22}
                color={theme.primary}
              />
            </View>
            <View style={styles.headerTitleGroup}>
              <Text style={[styles.subHeaderSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Admin Panel
              </Text>
              <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>
                TraceRoot Admin
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.bellButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
            activeOpacity={0.7}
            onPress={() => router.replace('/(admin)/users' as any)}
            accessibilityLabel="Pending verifications"
          >
            <Feather
              name="bell"
              size={18}
              color={isDark ? '#F0F5F1' : '#16301A'}
            />
            {stats.pendingVerifications > 0 && <View style={styles.bellDot} />}
          </TouchableOpacity>
        </View>

        {/* Hero Card with Paddy Field Background & Live Stats */}
        <View style={styles.heroCardContainer}>
          <ImageBackground
            source={require('@/assets/images/farm_card_bg.jpg')}
            style={styles.heroCardBackground}
            imageStyle={styles.heroCardImage}
          >
            <LinearGradient
              colors={['rgba(16, 40, 22, 0.55)', 'rgba(10, 25, 14, 0.88)']}
              style={styles.heroGradient}
            >
              <View style={styles.heroTopRow}>
                <View style={styles.heroPillLeft}>
                  <MaterialCommunityIcons name="leaf" size={14} color="#7CD958" />
                  <Text style={styles.heroPillLeftText}>Platform monitoring</Text>
                </View>

                <View style={styles.heroPillRight}>
                  <View style={styles.liveHeroDot} />
                  <Text style={styles.heroPillRightText}>Live</Text>
                </View>
              </View>

              <View style={styles.heroTaglineBlock}>
                <Text style={styles.heroTaglineMain}>
                  Every record, rooted in{' '}
                  <Text style={styles.heroTaglineItalic}>trust</Text>
                </Text>
              </View>

              {/* Live Stats Bar */}
              <View style={styles.heroStatsBar}>
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="account" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{loading ? '—' : stats.farmers}</Text>
                  <Text style={styles.statLabel}>Farmers</Text>
                </View>

                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="basket" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{loading ? '—' : stats.buyers}</Text>
                  <Text style={styles.statLabel}>Buyers</Text>
                </View>

                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="storefront-outline" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{loading ? '—' : stats.suppliers}</Text>
                  <Text style={styles.statLabel}>Suppliers</Text>
                </View>

                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="file-document-outline" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{loading ? '—' : stats.records}</Text>
                  <Text style={styles.statLabel}>Records</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        <Text style={[styles.disclaimerText, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
          Connected to Supabase. Pull down anytime to refresh live statistics.
        </Text>

        {/* Verification Alert Banner */}
        <TouchableOpacity
          style={[
            styles.alertBanner,
            { backgroundColor: isDark ? '#233827' : '#1E3523' },
          ]}
          activeOpacity={0.85}
          onPress={() => router.replace('/(admin)/users' as any)}
        >
          <View style={styles.alertLeft}>
            <View style={styles.alertIconCircle}>
              <MaterialCommunityIcons name="account-group" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.alertTextGroup}>
              <Text style={styles.alertTitle}>Verification Governance</Text>
              <Text style={styles.alertSubtitle}>
                {stats.pendingVerifications > 0
                  ? `${stats.pendingVerifications} accounts awaiting verification`
                  : 'All member verifications are up to date'}
              </Text>
            </View>
          </View>
          <Feather name="arrow-up-right" size={20} color="#A6C0A1" />
        </TouchableOpacity>

        {/* Management Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
            Management
          </Text>

          <View style={styles.managementGrid}>
            <TouchableOpacity
              style={[styles.managementButton, styles.managementButtonSelected]}
              activeOpacity={0.8}
              onPress={() => router.replace('/(admin)/users' as any)}
              accessibilityRole="button"
              accessibilityLabel="Farmers management"
            >
              <View style={styles.managementIconWrapSelected}>
                <MaterialCommunityIcons name="account-cowboy-hat" size={22} color="#FFFFFF" />
              </View>
              <Text style={styles.managementTextSelected}>Farmers</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.managementButton,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
              activeOpacity={0.8}
              onPress={() => router.replace('/(admin)/users' as any)}
              accessibilityRole="button"
              accessibilityLabel="Buyers management"
            >
              <View style={[styles.managementIconWrap, { backgroundColor: isDark ? '#253A2A' : '#F1F4F1' }]}>
                <MaterialCommunityIcons
                  name="basket-outline"
                  size={20}
                  color={isDark ? '#A2BBA6' : '#2C5E3D'}
                />
              </View>
              <Text style={[styles.managementText, { color: isDark ? '#A2BBA6' : '#2C5E3D' }]}>
                Buyers
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.managementButton,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
              activeOpacity={0.8}
              onPress={() => router.replace('/(admin)/users' as any)}
              accessibilityRole="button"
              accessibilityLabel="Suppliers management"
            >
              <View style={[styles.managementIconWrap, { backgroundColor: isDark ? '#253A2A' : '#F1F4F1' }]}>
                <MaterialCommunityIcons
                  name="storefront-outline"
                  size={20}
                  color={isDark ? '#A2BBA6' : '#2C5E3D'}
                />
              </View>
              <Text style={[styles.managementText, { color: isDark ? '#A2BBA6' : '#2C5E3D' }]}>
                Suppliers
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.managementButton,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
              activeOpacity={0.8}
              onPress={() => router.replace('/(admin)/reports' as any)}
              accessibilityRole="button"
              accessibilityLabel="Reports management"
            >
              <View style={[styles.managementIconWrap, { backgroundColor: isDark ? '#253A2A' : '#F1F4F1' }]}>
                <MaterialCommunityIcons
                  name="chart-bar"
                  size={20}
                  color={isDark ? '#A2BBA6' : '#2C5E3D'}
                />
              </View>
              <Text style={[styles.managementText, { color: isDark ? '#A2BBA6' : '#2C5E3D' }]}>
                Reports
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Pending Verification Section */}
        <View style={styles.sectionContainer}>
          <View style={styles.pendingHeaderRow}>
            <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
              Pending Verification
            </Text>
            <TouchableOpacity
              onPress={() => router.replace('/(admin)/users' as any)}
              accessibilityLabel="See all pending verifications"
            >
              <View style={styles.seeAllPill}>
                <Text style={styles.seeAllText}>See All</Text>
                <Feather name="chevron-right" size={14} color="#6B7E6C" />
              </View>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : pendingUsers.length === 0 ? (
            <View
              style={[
                styles.emptyStateCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={36}
                color={theme.primary}
              />
              <Text style={[styles.emptyStateTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                All Caught Up
              </Text>
              <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                No pending user verifications at the moment.
              </Text>
            </View>
          ) : (
            <View style={{ gap: spacing.xs }}>
              {pendingUsers.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.recordCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
                  activeOpacity={0.8}
                  onPress={() => router.replace('/(admin)/users' as any)}
                >
                  <View style={[styles.pendingAvatar, { backgroundColor: isDark ? '#283D2C' : '#E6EAE5' }]}>
                    <Text style={[styles.pendingAvatarText, { color: isDark ? '#F0F5F1' : '#2D4432' }]}>
                      {item.fullName.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.recordInfo}>
                    <Text style={[styles.recordTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]} numberOfLines={1}>
                      {item.fullName}
                    </Text>
                    <Text style={[styles.recordSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]} numberOfLines={1}>
                      {item.role.charAt(0).toUpperCase() + item.role.slice(1)} • {item.district || 'Sri Lanka'}
                    </Text>
                  </View>
                  <View style={[styles.traceBadge, styles.traceBadgeOrange]}>
                    <Text style={[styles.traceBadgeText, styles.traceBadgeTextOrange]}>Review</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Live Connection Badge */}
        <View style={styles.liveNoticeBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveNoticeText}>Connected to Supabase • Live Records</Text>
        </View>

        {/* 1. Recent Records Section */}
        <View style={styles.sectionContainer}>
          <View style={styles.pendingHeaderRow}>
            <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
              Recent Records
            </Text>
            <TouchableOpacity
              onPress={() => router.replace('/(admin)/records' as any)}
              accessibilityLabel="See all recent records"
            >
              <View style={styles.seeAllPill}>
                <Text style={styles.seeAllText}>See All</Text>
                <Feather name="chevron-right" size={14} color="#6B7E6C" />
              </View>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : recentRecords.length === 0 ? (
            <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
              <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                No cultivation records logged yet.
              </Text>
            </View>
          ) : (
            <View style={styles.timelineContainer}>
              <View
                style={[
                  styles.timelineLine,
                  { backgroundColor: isDark ? '#283D2C' : '#DDE3DA' },
                ]}
              />

              {recentRecords.map((rec) => (
                <View key={rec.id} style={styles.timelineRow}>
                  <View
                    style={[
                      styles.timelineNode,
                      { backgroundColor: rec.isCorrection ? '#E66926' : '#2E7D32' },
                    ]}
                  />
                  <TouchableOpacity
                    style={[
                      styles.recordCard,
                      { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
                    ]}
                    activeOpacity={0.85}
                    onPress={() => router.replace('/(admin)/records' as any)}
                  >
                    <Image
                      source={
                        rec.photoUrl && rec.photoUrl.startsWith('http')
                          ? { uri: rec.photoUrl }
                          : require('@/assets/images/auth_sprouts.jpg')
                      }
                      style={styles.recordThumbnail}
                    />
                    <View style={styles.recordInfo}>
                      <Text
                        style={[styles.recordTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}
                        numberOfLines={1}
                      >
                        {rec.activityLabel}
                      </Text>
                      <Text
                        style={[styles.recordSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]}
                        numberOfLines={1}
                      >
                        {rec.farmerName} • {rec.cropName} • {rec.timeLabel}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.traceBadge,
                        rec.isCorrection ? styles.traceBadgeOrange : styles.traceBadgeGreen,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={rec.isCorrection ? 'alert-circle-outline' : 'map-marker-outline'}
                        size={11}
                        color={rec.isCorrection ? '#C45A1A' : '#3E6B47'}
                      />
                      <Text
                        style={[
                          styles.traceBadgeText,
                          rec.isCorrection ? styles.traceBadgeTextOrange : styles.traceBadgeTextGreen,
                        ]}
                      >
                        {rec.traceId}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* 2. Platform Activity Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
            Platform Activity
          </Text>

          <View style={styles.activityGrid}>
            <View
              style={[
                styles.activityCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.activityIconCircle, { backgroundColor: isDark ? '#233827' : '#E8F5E9' }]}>
                <MaterialCommunityIcons name="file-document-outline" size={18} color="#2E7D32" />
              </View>
              <Text style={[styles.activityNumber, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {loading ? '—' : stats.recordsToday}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Records Today
              </Text>
            </View>

            <View
              style={[
                styles.activityCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.activityIconCircle, { backgroundColor: isDark ? '#233827' : '#EAF2EB' }]}>
                <MaterialCommunityIcons name="sprout-outline" size={18} color="#3A6E46" />
              </View>
              <Text style={[styles.activityNumber, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {loading ? '—' : stats.activeJourneys}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Active Journeys
              </Text>
            </View>

            <View
              style={[
                styles.activityCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.activityIconCircle, { backgroundColor: isDark ? '#3A2710' : '#F6EFE6' }]}>
                <MaterialCommunityIcons name="shield-check-outline" size={18} color="#9C7752" />
              </View>
              <Text style={[styles.activityNumber, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {loading ? '—' : stats.activeContracts}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Contracts Active
              </Text>
            </View>

            <View
              style={[
                styles.activityCard,
                { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.activityIconCircle, { backgroundColor: isDark ? '#3A251B' : '#FCEFE9' }]}>
                <MaterialCommunityIcons name="basket-outline" size={18} color="#D96F43" />
              </View>
              <Text style={[styles.activityNumber, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {loading ? '—' : stats.harvestsListed}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Harvests Listed
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <AdminTabBar activeTab="overview" />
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
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  shieldBadge: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleGroup: {
    justifyContent: 'center',
  },
  subHeaderSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 2,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#E66926',
  },
  heroCardContainer: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
    marginBottom: spacing.xs,
  },
  heroCardBackground: {
    width: '100%',
    minHeight: 200,
  },
  heroCardImage: {
    borderRadius: radius.lg,
  },
  heroGradient: {
    padding: spacing.md,
    borderRadius: radius.lg,
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  heroPillLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  heroPillLeftText: {
    color: '#E8F5E9',
    fontSize: 12,
    fontWeight: '500',
  },
  heroPillRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  liveHeroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#7CD958',
  },
  heroPillRightText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  heroTaglineBlock: {
    marginVertical: spacing.sm,
  },
  heroTaglineMain: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 30,
    letterSpacing: -0.2,
  },
  heroTaglineItalic: {
    fontStyle: 'italic',
    color: '#F4D068',
    fontWeight: '800',
  },
  heroStatsBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(14, 30, 18, 0.65)',
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    justifyContent: 'space-around',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  statColumn: {
    alignItems: 'center',
    flex: 1,
  },
  statNumber: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  statLabel: {
    color: '#A6C0A1',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  disclaimerText: {
    fontSize: 11,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    marginBottom: spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  alertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  alertIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E66926',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTextGroup: {
    flex: 1,
  },
  alertTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  alertSubtitle: {
    color: '#A6C0A1',
    fontSize: 11,
    fontWeight: '400',
    marginTop: 1,
  },
  sectionContainer: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  managementGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  managementButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  managementButtonSelected: {
    backgroundColor: '#1E3523',
  },
  managementIconWrapSelected: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  managementIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  managementTextSelected: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  managementText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pendingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  seeAllPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    gap: 2,
  },
  seeAllText: {
    fontSize: 12,
    color: '#6B7E6C',
    fontWeight: '500',
  },
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  emptyStateTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  emptyStateSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  pendingAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  pendingAvatarText: {
    fontSize: 13,
    fontWeight: '700',
  },
  liveNoticeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E7EFE7',
    borderWidth: 1,
    borderColor: '#CFDEC0',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    marginBottom: spacing.md,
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
  timelineContainer: {
    position: 'relative',
    paddingLeft: 4,
  },
  timelineLine: {
    position: 'absolute',
    left: 10,
    top: 24,
    bottom: 24,
    width: 2,
    borderRadius: 1,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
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
    padding: 10,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  recordThumbnail: {
    width: 44,
    height: 44,
    borderRadius: 12,
    marginRight: 10,
  },
  recordInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  recordTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
    marginBottom: 2,
  },
  recordSubtext: {
    fontSize: 11,
    fontWeight: '400',
  },
  traceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginLeft: 6,
  },
  traceBadgeOrange: {
    backgroundColor: '#FDF1EB',
  },
  traceBadgeGreen: {
    backgroundColor: '#EEF4EF',
  },
  traceBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  traceBadgeTextOrange: {
    color: '#C45A1A',
  },
  traceBadgeTextGreen: {
    color: '#3E6B47',
  },
  activityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activityCard: {
    width: '48%',
    padding: 16,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
    marginBottom: 4,
  },
  activityIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  activityNumber: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  activityLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
});