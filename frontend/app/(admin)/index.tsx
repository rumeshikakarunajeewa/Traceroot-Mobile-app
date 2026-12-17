import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ImageBackground,
  RefreshControl,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { useAdminOverview } from '@/hooks/useAdminOverview';
import { useAuth } from '@/store/authStore';
import { usePendingCancellations } from '@/hooks/usePendingCancellations';

/** Shows "—" until the first snapshot arrives, then a grouped number. */
function formatCount(value: number | undefined): string {
  return value === undefined ? '—' : value.toLocaleString();
}

export default function AdminOverviewScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;
  const { data, isRefreshing, isLive, error, refresh } = useAdminOverview();
  const { signOut } = useAuth();
  const stats = data?.stats;
  const pendingCancellations = usePendingCancellations();
  const attentionCount =
    (stats?.pendingVerifications ?? 0) + (stats?.openDisputes ?? 0) + (pendingCancellations ?? 0);
  const needsAttention = attentionCount > 0;
  const activityDays = data?.activityAnalysis?.dailyRecords ?? [];
  const peakActivity = activityDays.reduce(
    (peak, day) => (day.records > peak.records ? day : peak),
    { date: '', records: 0, corrections: 0 }
  );
  const maxDailyRecords = Math.max(...activityDays.map((day) => day.records), 1);
  const weeklyCorrections = activityDays.reduce((total, day) => total + day.corrections, 0);

  const performLogout = async () => {
    try {
      const { error: signOutError } = await signOut();
      if (signOutError) throw new Error(signOutError);
      router.replace('/(auth)/login' as any);
    } catch (logoutError) {
      const message =
        logoutError instanceof Error ? logoutError.message : 'Could not log out. Please try again.';
      Alert.alert('Logout failed', message);
    }
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Are you sure you want to log out?')) {
        void performLogout();
      }
      return;
    }

    Alert.alert('Log out?', 'Are you sure you want to log out of the admin account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: () => void performLogout(),
      },
    ]);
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
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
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

          <View style={styles.headerActions}>
            {/* Bell: dot only when something needs admin attention */}
            <View
              style={[styles.bellButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
              accessibilityLabel={
                needsAttention
                  ? `${attentionCount} items need attention`
                  : 'No items need attention'
              }
            >
              <Feather
                name="bell"
                size={18}
                color={isDark ? '#F0F5F1' : '#16301A'}
              />
              {needsAttention && <View style={styles.bellDot} />}
            </View>

            <TouchableOpacity
              style={[styles.logoutButton, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
              activeOpacity={0.7}
              onPress={handleLogout}
              accessibilityRole="button"
              accessibilityLabel="Log out of admin account"
            >
              <Feather name="log-out" size={18} color={isDark ? '#F0F5F1' : '#16301A'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero Card with Paddy Field Background & Option B ("—") Stats */}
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
              {/* Badge & Status pill */}
              <View style={styles.heroTopRow}>
                <View style={styles.heroPillLeft}>
                  <MaterialCommunityIcons name="leaf" size={14} color="#7CD958" />
                  <Text style={styles.heroPillLeftText}>Platform monitoring</Text>
                </View>

                {/* Realtime connection status */}
                <View style={styles.heroPillRight}>
                  <View style={[styles.neutralDot, isLive && styles.liveDot]} />
                  <Text style={styles.heroPillRightText}>{isLive ? 'Live' : 'Connecting…'}</Text>
                </View>
              </View>

              {/* Tagline */}
              <View style={styles.heroTaglineBlock}>
                <Text style={styles.heroTaglineMain}>
                  Every record, rooted in{' '}
                  <Text style={styles.heroTaglineItalic}>trust</Text>
                </Text>
              </View>

              {/* Stats Bar */}
              <View style={styles.heroStatsBar}>
                {/* Farmers */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="account" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{formatCount(stats?.farmers)}</Text>
                  <Text style={styles.statLabel}>Farmers</Text>
                </View>

                {/* Buyers */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="basket" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{formatCount(stats?.buyers)}</Text>
                  <Text style={styles.statLabel}>Buyers</Text>
                </View>

                {/* Suppliers */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="storefront-outline" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{formatCount(stats?.suppliers)}</Text>
                  <Text style={styles.statLabel}>Suppliers</Text>
                </View>

                {/* Records */}
                <View style={styles.statColumn}>
                  <MaterialCommunityIcons name="file-document-outline" size={16} color="#A6C0A1" />
                  <Text style={styles.statNumber}>{formatCount(stats?.records)}</Text>
                  <Text style={styles.statLabel}>Records</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        {/* Buy-back cancellation requests waiting for admin approval */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.push('/(admin)/cancellations' as any)}
          style={[
            styles.cancelCard,
            { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
            (pendingCancellations ?? 0) > 0 && styles.cancelCardAlert,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Cancellation requests, ${pendingCancellations ?? 0} waiting for approval`}
        >
          <View
            style={[
              styles.cancelIcon,
              { backgroundColor: (pendingCancellations ?? 0) > 0 ? '#FEF3C7' : isDark ? '#233827' : '#E8F5E9' },
            ]}
          >
            <MaterialCommunityIcons
              name="file-cancel-outline"
              size={20}
              color={(pendingCancellations ?? 0) > 0 ? '#B45309' : '#2E7D32'}
            />
          </View>
          <View style={styles.cancelInfo}>
            <Text style={[styles.cancelTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
              Cancellation requests
            </Text>
            <Text style={[styles.cancelSub, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
              {pendingCancellations === undefined
                ? 'Checking…'
                : pendingCancellations > 0
                  ? `${pendingCancellations} waiting for your approval`
                  : 'Nothing waiting · project and agreement requests appear here'}
            </Text>
          </View>
          {(pendingCancellations ?? 0) > 0 && (
            <View style={styles.cancelCount}>
              <Text style={styles.cancelCountText}>{pendingCancellations}</Text>
            </View>
          )}
          <Feather name="chevron-right" size={18} color={isDark ? '#A2BBA6' : '#6B7E6C'} />
        </TouchableOpacity>

        {/* 2. Platform Activity Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
            Platform Activity
          </Text>

          <View style={styles.activityGrid}>
            {/* Card 1: Records Today */}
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
                {formatCount(stats?.recordsToday)}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Records Today
              </Text>
            </View>

            {/* Card 2: Active Journeys */}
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
                {formatCount(stats?.activeJourneys)}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Active Journeys
              </Text>
            </View>

            {/* Card 3: Active Projects */}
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
                {formatCount(stats?.activeProjects)}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Active Projects
              </Text>
            </View>

            {/* Card 4: Harvests Listed */}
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
                {formatCount(stats?.listedHarvests)}
              </Text>
              <Text style={[styles.activityLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Harvests Listed
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.activityAnalysisCard,
              { backgroundColor: isDark ? '#18271C' : '#FFFFFF' },
            ]}
          >
            <View style={styles.analysisHeader}>
              <View>
                <Text style={[styles.analysisTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                  Crop activity · Last 7 days
                </Text>
                <Text style={[styles.analysisSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                  {formatCount(data?.activityAnalysis?.totalRecords)} records ·{' '}
                  {data?.activityAnalysis
                    ? `${weeklyCorrections.toLocaleString()} corrections`
                    : 'correction analysis unavailable'}
                </Text>
              </View>
              <View style={[styles.analysisLiveBadge, { backgroundColor: isDark ? '#233827' : '#E8F5E9' }]}>
                <View style={[styles.analysisLiveDot, isLive && styles.analysisLiveDotConnected]} />
                <Text style={[styles.analysisLiveText, { color: isDark ? '#A2BBA6' : '#3A6E46' }]}>
                  {isLive ? 'LIVE' : 'SYNCING'}
                </Text>
              </View>
            </View>

            {activityDays.length > 0 ? (
              <>
                <View style={styles.chartContainer}>
                  {activityDays.map((day) => {
                    const barHeight = day.records === 0
                      ? 2
                      : Math.max(6, (day.records / maxDailyRecords) * 76);
                    const correctionHeight = day.records === 0
                      ? 0
                      : (day.corrections / day.records) * barHeight;
                    const dayDate = new Date(`${day.date}T12:00:00`);

                    return (
                      <View key={day.date} style={styles.chartDay}>
                        <Text style={[styles.chartCount, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                          {day.records}
                        </Text>
                        <View style={[styles.chartTrack, { backgroundColor: isDark ? '#253A2A' : '#EEF2ED' }]}>
                          <View style={[styles.chartBar, { height: barHeight }]}>
                            {day.corrections > 0 && (
                              <View style={[styles.chartCorrectionBar, { height: correctionHeight }]} />
                            )}
                          </View>
                        </View>
                        <Text style={[styles.chartDayLabel, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                          {Number.isNaN(dayDate.getTime())
                            ? '—'
                            : dayDate.toLocaleDateString([], { weekday: 'short' })}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <View style={styles.chartLegend}>
                  <View style={styles.chartLegendItem}>
                    <View style={styles.chartLegendDot} />
                    <Text style={[styles.chartLegendText, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                      Records
                    </Text>
                  </View>
                  <View style={styles.chartLegendItem}>
                    <View style={[styles.chartLegendDot, styles.chartLegendCorrectionDot]} />
                    <Text style={[styles.chartLegendText, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                      Corrections
                    </Text>
                  </View>
                </View>
              </>
            ) : (
              <Text style={[styles.analysisSubtitle, styles.analysisEmpty, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                {data?.activityAnalysisError
                  ? 'Daily analysis is unavailable. The live platform counters remain active.'
                  : 'Activity analysis is loading.'}
              </Text>
            )}

            <View style={[styles.analysisFooter, { borderTopColor: isDark ? '#2A3B2D' : '#E8EEE7' }]}>
              <Text style={[styles.analysisFooterText, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                Busiest day
              </Text>
              <Text style={[styles.analysisFooterValue, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                {peakActivity.records > 0
                  ? `${new Date(`${peakActivity.date}T12:00:00`).toLocaleDateString([], {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })} · ${peakActivity.records} records`
                  : 'No records this week'}
              </Text>
            </View>
          </View>
        </View>
        {error && (
          <Text style={styles.overviewError}>
            Could not refresh platform counters: {error}
          </Text>
        )}
      </ScrollView>

      {/* 5-Tab Floating Shell (Decorative with Overview active) */}
      <AdminTabBar activeTab="overview" />
    </View>
  );
}

const styles = StyleSheet.create({
  cancelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    marginBottom: spacing.lg,
    borderWidth: 1.5,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  cancelCardAlert: {
    borderColor: '#F59E0B',
  },
  cancelIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelInfo: {
    flex: 1,
  },
  cancelTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  cancelSub: {
    fontSize: 12,
    marginTop: 2,
  },
  cancelCount: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    backgroundColor: '#E66926',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelCountText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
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
  logoutButton: {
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
    marginBottom: spacing.lg,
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
  neutralDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#A6C0A1',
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
  sectionContainer: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  liveDot: {
    backgroundColor: '#7CD958',
  },

  // Platform Activity Grid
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
  activityAnalysisCard: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  analysisHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  analysisTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  analysisSubtitle: {
    fontSize: 11,
    marginTop: 4,
  },
  analysisLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  analysisLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#A6C0A1',
  },
  analysisLiveDotConnected: {
    backgroundColor: '#2E7D32',
  },
  analysisLiveText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  chartContainer: {
    height: 120,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: spacing.md,
  },
  chartDay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  chartCount: {
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 5,
  },
  chartTrack: {
    width: '70%',
    height: 80,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBar: {
    width: '100%',
    backgroundColor: '#3A8D4B',
    borderRadius: 6,
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  chartCorrectionBar: {
    width: '100%',
    backgroundColor: '#E68A28',
  },
  chartDayLabel: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 5,
  },
  chartLegend: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  chartLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chartLegendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#3A8D4B',
  },
  chartLegendCorrectionDot: {
    backgroundColor: '#E68A28',
  },
  chartLegendText: {
    fontSize: 10,
  },
  analysisEmpty: {
    marginTop: spacing.md,
  },
  overviewError: {
    color: '#D97706',
    fontSize: 12,
    marginBottom: spacing.md,
  },
  analysisFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  analysisFooterText: {
    fontSize: 11,
  },
  analysisFooterValue: {
    fontSize: 11,
    fontWeight: '700',
  },
});
