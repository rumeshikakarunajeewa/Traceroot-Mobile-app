import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ImageBackground,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Share,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { adminService } from '@/services/admin.service';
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
}

export default function AdminReportsScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

  const [selectedPeriod, setSelectedPeriod] = useState<ReportPeriod>('month');
  const [busyAction, setBusyAction] = useState<'generate' | 'share' | 'download' | null>(null);
  const [generatedReport, setGeneratedReport] = useState<GeneratedSystemReport | null>(null);
  const [exportingReport, setExportingReport] = useState<string | null>(null);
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

  const isBusy = busyAction !== null || exportingReport !== null;

  const exportOptions = [
    {
      title: 'Traceability compliance',
      icon: 'shield-check-outline',
      subtitle:
        data?.compliance === null || data?.compliance === undefined
          ? 'Compliance data is unavailable'
          : `Live summary · ${data.compliance}% verified`,
    },
    {
      title: 'Harvest & trade summary',
      icon: 'basket-outline',
      subtitle: `Live summary · ${formatLkr(data?.tradeValue ?? 0)}`,
    },
    {
      title: 'User growth report',
      icon: 'account-group-outline',
      subtitle: 'Includes registered-user totals and top crops',
    },
  ] as const;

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
  };

  const handleExport = async (reportName: string) => {
    if (!data || isBusy) return;
    setExportingReport(reportName);
    try {
      if (Platform.OS === 'web') {
        const report = await systemReportService.generate(selectedPeriod);
        await systemReportService.share(report);
        return;
      }

      const members = await adminService.getMembers({ limit: 1 });
      const summaryText = [
        `TraceRoot Admin Report — ${reportName}`,
        `Period: ${data.periodLabel}`,
        `Generated: ${new Date().toLocaleString()}`,
        '--------------------------------',
        `Records Captured: ${data.records}`,
        `Trade Value: ${formatLkr(data.tradeValue)}`,
        `Active Farms: ${data.activeFarms}`,
        `Compliance Rate: ${data.compliance === null ? 'Not available' : `${data.compliance}%`}`,
        `Total Registered Users: ${members.counts.total}`,
        data.cropMix.length > 0
          ? `Top Crops: ${data.cropMix.map((crop) => `${crop.crop} (${crop.percent}%)`).join(', ')}`
          : null,
      ]
        .filter(Boolean)
        .join('\n');

      await Share.share({ title: reportName, message: summaryText });
    } catch (err) {
      console.warn('[AdminReports] export failed:', err);
      Alert.alert(
        'Export Error',
        err instanceof Error ? err.message : 'Unable to share report.'
      );
    } finally {
      setExportingReport(null);
    }
  };

  const handleGenerateCustomReport = () =>
    handleExport(`Full Platform Summary (${selectedPeriod})`);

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
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
      >
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.subHeaderRow}>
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
          </TouchableOpacity>
        </View>

        {/* Period Buttons Row */}
        <View style={styles.periodRowContainer}>
          {PERIOD_OPTIONS.map((period) => {
            const isSelected = selectedPeriod === period.key;
            return (
              <TouchableOpacity
                key={period.key}
                activeOpacity={0.8}
                onPress={() => setSelectedPeriod(period.key)}
                style={[
                  styles.periodChip,
                  isSelected
                    ? styles.periodChipSelected
                    : [styles.periodChipUnselected, { backgroundColor: cardBg }],
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Select period: ${period.label}`}
              >
                <Text
                  style={[
                    styles.periodChipText,
                    isSelected
                      ? styles.periodChipTextSelected
                      : [styles.periodChipTextUnselected, { color: isDark ? '#A2BBA6' : '#5C6E60' }],
                  ]}
                >
                  {period.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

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
            </Text>
          </View>
        ) : (
          <>
            {/* 1. Summary Hero Card */}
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
                    <Text style={styles.summaryMetricLabel}>Records captured · {periodLabel}</Text>
                    <View style={styles.summaryMetricRow}>
                      <Text style={styles.summaryCountNumber}>{data.records.toLocaleString()}</Text>
                      <Text style={styles.summaryCountSubtext}>{changeText}</Text>
                    </View>
                  </View>

                  <View style={styles.summaryShelf}>
                    <View style={styles.shelfStatCol}>
                      <MaterialCommunityIcons name="basket-outline" size={15} color="#A6C0A1" />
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
                      <Text style={styles.shelfStatLabel}>Compliance</Text>
                    </View>
                  </View>
                </LinearGradient>
              </ImageBackground>
            </View>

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
                  </Text>
                </View>
              </View>

              <View style={styles.chartContainer}>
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
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { height: barHeight },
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
                    </View>
                  );
                })}
              </View>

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
                  </Text>
                ) : (
                  <>
                    <View style={styles.stackedBarTrack}>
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
                            ]}
                          />
                        </React.Fragment>
                      ))}
                    </View>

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
                  </>
                )}
              </View>
            </View>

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

            {/* 5. Quick report exports */}
            <View style={styles.sectionContainer}>
              <Text style={[styles.sectionTitle, { color: textMain }]}>Ready to export</Text>
              <View style={styles.exportCardsList}>
                {exportOptions.map((option) => (
                  <View
                    key={option.title}
                    style={[styles.exportCard, { backgroundColor: cardBg }]}
                  >
                    <View style={styles.exportIconSquare}>
                      <MaterialCommunityIcons name={option.icon} size={20} color="#FFFFFF" />
                    </View>
                    <View style={styles.exportInfoCol}>
                      <Text
                        style={[styles.exportTitleText, { color: textMain }]}
                        numberOfLines={1}
                      >
                        {option.title}
                      </Text>
                      <Text style={[styles.exportSubtext, { color: textMuted }]}>
                        {option.subtitle}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.exportButton, isBusy && styles.customReportButtonBusy]}
                      activeOpacity={0.8}
                      onPress={() => handleExport(option.title)}
                      disabled={isBusy}
                      accessibilityRole="button"
                      accessibilityState={{ busy: exportingReport === option.title, disabled: isBusy }}
                      accessibilityLabel={`Export ${option.title} report`}
                    >
                      {exportingReport === option.title ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Feather name="share-2" size={13} color="#FFFFFF" />
                          <Text style={styles.exportButtonText}>Export</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              <TouchableOpacity
                style={[styles.customReportButton, isBusy && styles.customReportButtonBusy]}
                activeOpacity={0.85}
                onPress={handleGenerateCustomReport}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityState={{ busy: exportingReport?.startsWith('Full Platform Summary') ?? false, disabled: isBusy }}
                accessibilityLabel="Generate custom report"
              >
                {exportingReport?.startsWith('Full Platform Summary') ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <MaterialCommunityIcons name="file-document-edit-outline" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.customReportButtonText}>
                  {exportingReport?.startsWith('Full Platform Summary')
                    ? 'Preparing summary…'
                    : 'Generate custom report'}
                </Text>
              </TouchableOpacity>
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
          </>
        )}
      </ScrollView>

      {/* 5-Tab Floating Shell with Reports Active */}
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

  // Crop Mix Section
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

  // Compliance by Region Section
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

  exportCardsList: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  exportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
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
  },
  exportSubtext: {
    fontSize: 11,
    marginTop: 2,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: '#2E5E3A',
  },
  exportButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  // Custom Report Action Button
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
  customReportButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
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
  unavailableTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: spacing.sm,
    marginBottom: 4,
  },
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
