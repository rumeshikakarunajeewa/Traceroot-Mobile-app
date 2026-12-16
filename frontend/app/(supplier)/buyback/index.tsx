import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SupplierProjectApplications } from '../../../src/components/supplier/SupplierProjectApplications';
import {
  BuybackProgram,
  BuybackProjectApplication,
  contractsService,
} from '../../../src/services/contracts.service';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';
import { getBuybackProgramImageSource } from '../../../src/utils/buybackCoverImages';

type MainSegment = 'programs' | 'active';

const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

function getInputChipIcon(label: string): keyof typeof MaterialCommunityIcons.glyphMap {
  const lower = label.toLowerCase();
  if (lower.includes('seed')) return 'seed-outline';
  if (lower.includes('npk') || lower.includes('fert')) return 'sack';
  if (lower.includes('pest') || lower.includes('fungi') || lower.includes('bio')) {
    return 'spray-bottle';
  }
  return 'package-variant-closed';
}

function formatExpectedWeight(totalKg: number): string {
  if (totalKg <= 0) return '0kg';
  if (totalKg >= 1000) {
    const tons = (totalKg / 1000).toFixed(1).replace(/\.0$/, '');
    return `${tons}t`;
  }
  return `${Math.round(totalKg)}kg`;
}

export default function SupplierBuybackScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const userId = user?.id;

  const [segment, setSegment] = useState<MainSegment>('programs');
  const [programs, setPrograms] = useState<BuybackProgram[]>([]);
  const [projectApplications, setProjectApplications] = useState<BuybackProjectApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!userId) {
        setPrograms([]);
        setProjectApplications([]);
        setIsLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        if (isRefresh) setRefreshing(true);
        else setIsLoading(true);
        setLoadError(null);

        const [programRows, applicationRows] = await Promise.all([
          contractsService.getSupplierPrograms(userId),
          contractsService.getSupplierBuybackProjectApplications(userId),
        ]);

        setPrograms(programRows);
        setProjectApplications(applicationRows);
      } catch (err) {
        console.warn('[SupplierBuyback] Error loading buyback data:', err);
        setLoadError(err instanceof Error ? err.message : 'Unable to load buy-back data.');
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [userId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  useEffect(() => {
    if (!userId) return;

    const unsubPrograms = contractsService.subscribeToPrograms(userId, () => {
      void loadData(true);
    });
    const unsubApplications = contractsService.subscribeToProjectApplications(userId, () => {
      void loadData(true);
    });

    return () => {
      unsubPrograms();
      unsubApplications();
    };
  }, [userId, loadData]);

  const onRefresh = () => {
    void loadData(true);
  };

  // Hero stats summarize live projects and farmer applications.
  const heroStats = useMemo(() => {
    const activePrograms = programs.filter((p) => p.status === 'active');
    const totalFarmers = new Set(projectApplications.map((application) => application.farmerId)).size;
    const expectedKg = programs
      .filter((p) => p.status !== 'closed')
      .reduce((sum, p) => sum + (p.expectedVolumeKg || 0), 0);

    return {
      activeCount: activePrograms.length,
      totalFarmers,
      expectedLabel: formatExpectedWeight(expectedKg),
    };
  }, [programs, projectApplications]);

  // ── Program Navigation & Publish Actions ─────────────────────────

  const openCreateProgramScreen = () => {
    try {
      navigation.navigate('buyback/new', { programId: undefined });
    } catch {
      router.push('/buyback/new' as any);
    }
  };

  const openEditProgramScreen = (program: BuybackProgram) => {
    try {
      navigation.navigate('buyback/new', { programId: program.id });
    } catch {
      router.push({
        pathname: '/buyback/new' as any,
        params: { programId: program.id },
      });
    }
  };

  const handleBackToDashboard = () => {
    try {
      navigation.navigate('index');
    } catch {
      router.back();
    }
  };

  const handlePublishDraftProgram = async (program: BuybackProgram) => {
    if (!userId) return;
    const res = await contractsService.updateBuybackProgram(program.id, userId, {
      status: 'active',
    });
    if (res.success && res.program) {
      setPrograms((prev) =>
        prev.map((p) => (p.id === res.program!.id ? res.program! : p))
      );
      Alert.alert(
        'Program Published',
        `${program.cropName} (${program.programCode}) is now visible to farmers. Farmers can apply to join this project.`
      );
    } else {
      Alert.alert('Publish Failed', res.error || 'Could not publish this draft program.');
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#4ADE80' : '#1E462C'}
            colors={['#1E462C']}
          />
        }
      >
        {/* ── 1. Top Header Bar ───────────────────────────────────── */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleBackToDashboard}
            accessibilityLabel="Back to Supplier Dashboard"
            style={[styles.circleBackBtn, isDark && styles.circleBackBtnDark]}
          >
            <MaterialCommunityIcons
              name="chevron-left"
              size={22}
              color={isDark ? '#E8F3EA' : '#243628'}
            />
          </TouchableOpacity>

          <View style={styles.headerTitleBlock}>
            <View style={styles.eyebrowRow}>
              <Text style={[styles.eyebrowText, isDark && styles.eyebrowTextDark]}>
                Seed-to-harvest projects
              </Text>
              <MaterialCommunityIcons
                name="sprout"
                size={13}
                color={isDark ? '#4ADE80' : '#4C8B4F'}
              />
            </View>

            <View style={styles.mainTitleLine}>
              <View style={styles.highlightWordWrap}>
                <View
                  style={[
                    styles.titleHighlighter,
                    isDark && styles.titleHighlighterDark,
                  ]}
                />
                <Text style={[styles.screenTitle, isDark && styles.screenTitleDark]}>
                  Buy-Back
                </Text>
              </View>
              <Text style={[styles.screenTitle, isDark && styles.screenTitleDark]}>
                {' '}
                Programs
              </Text>
            </View>
          </View>
        </View>

        {/* ── 2. Hero Promise Card ────────────────────────────────── */}
        <ImageBackground
          source={require('../../../assets/images/supplier_shelf_banner.jpg')}
          style={styles.heroCard}
          imageStyle={styles.heroCardImage}
          resizeMode="cover"
        >
          <LinearGradient
            colors={[
              'rgba(18, 42, 24, 0.52)',
              'rgba(14, 34, 20, 0.76)',
              'rgba(10, 28, 15, 0.90)',
            ]}
            style={styles.heroGradient}
          >
            <View style={styles.heroTopTag}>
              <MaterialCommunityIcons
                name="map-marker-radius-outline"
                size={13}
                color="rgba(255,255,255,0.88)"
              />
              <Text style={styles.heroTopTagText}>Guaranteed purchase</Text>
            </View>

            <Text style={styles.heroHeadline}>
              You plant the promise,{' '}
              <Text style={styles.heroHeadlineItalic}>
                they{'\n'}grow the crop
              </Text>
            </Text>

            {/* Frosted 3-Column Metrics Pill */}
            <View style={styles.heroStatsGlass}>
              <View style={styles.heroStatCol}>
                <MaterialCommunityIcons
                  name="sprout-outline"
                  size={15}
                  color="rgba(255,255,255,0.85)"
                />
                <Text style={styles.heroStatValue}>{heroStats.activeCount}</Text>
                <Text style={styles.heroStatLabel}>Active</Text>
              </View>

              <View style={styles.heroStatDivider} />

              <View style={styles.heroStatCol}>
                <MaterialCommunityIcons
                  name="account-cowboy-hat-outline"
                  size={15}
                  color="rgba(255,255,255,0.85)"
                />
                <Text style={styles.heroStatValue}>{heroStats.totalFarmers}</Text>
                <Text style={styles.heroStatLabel}>Farmers</Text>
              </View>

              <View style={styles.heroStatDivider} />

              <View style={styles.heroStatCol}>
                <MaterialCommunityIcons
                  name="basket-outline"
                  size={15}
                  color="rgba(255,255,255,0.85)"
                />
                <Text style={styles.heroStatValue}>{heroStats.expectedLabel}</Text>
                <Text style={styles.heroStatLabel}>Expected</Text>
              </View>
            </View>
          </LinearGradient>
        </ImageBackground>

        {/* ── 3. Programs | Applications Segmented Toggle ────────── */}
        <View style={[styles.segmentTrack, isDark && styles.segmentTrackDark]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setSegment('programs')}
            style={[
              styles.segmentPill,
              segment === 'programs' && styles.segmentPillActive,
              segment === 'programs' && isDark && styles.segmentPillActiveDark,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                isDark && styles.segmentTextDark,
                segment === 'programs' && styles.segmentTextActive,
              ]}
            >
              Programs
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setSegment('active')}
            style={[
              styles.segmentPill,
              segment === 'active' && styles.segmentPillActive,
              segment === 'active' && isDark && styles.segmentPillActiveDark,
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                styles.segmentText,
                isDark && styles.segmentTextDark,
                segment === 'active' && styles.segmentTextActive,
              ]}
            >
              Applications{projectApplications.length > 0 ? ` (${projectApplications.length})` : ''}
            </Text>
          </TouchableOpacity>
        </View>

        {loadError && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => void loadData(true)}
            style={[styles.emptyCard, isDark && styles.emptyCardDark]}
          >
            <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
              Buy-back data unavailable
            </Text>
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
              {loadError} Tap to retry.
            </Text>
          </TouchableOpacity>
        )}

        {/* ── 4. Section Header ───────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, isDark && styles.sectionTitleDark]}>
            {segment === 'programs' ? 'Your Programs' : 'Farmer Applications'}
          </Text>

          {segment === 'programs' && (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={openCreateProgramScreen}
              style={[styles.newPillBtn, isDark && styles.newPillBtnDark]}
            >
              <Text style={[styles.newPillText, isDark && styles.newPillTextDark]}>
                New
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={15}
                color={isDark ? '#E8F3EA' : '#2E3F31'}
              />
            </TouchableOpacity>
          )}
        </View>

        {/* ── 5. Content List ─────────────────────────────────────── */}
        {isLoading && !refreshing ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={isDark ? '#4ADE80' : '#1E462C'} size="large" />
          </View>
        ) : segment === 'programs' ? (
          programs.length > 0 ? (
            programs.map((program) => {
              const isDraft = program.status === 'draft';
              const isClosed = program.status === 'closed';
              const maxFarmers = Math.max(1, program.maxFarmers || 1);
              const progressPct = Math.min(
                100,
                Math.round(((program.reservedFarmers || 0) / maxFarmers) * 100)
              );
              return (
                <TouchableOpacity
                  key={program.id}
                  activeOpacity={0.92}
                  onPress={() => openEditProgramScreen(program)}
                  style={[styles.programCard, isDark && styles.programCardDark]}
                >
                  {/* Visual Crop Banner */}
                  <ImageBackground
                    source={getBuybackProgramImageSource(program)}
                    style={styles.programBanner}
                    resizeMode="cover"
                  >
                    <LinearGradient
                      colors={[
                        'rgba(10, 22, 13, 0.24)',
                        'rgba(10, 24, 14, 0.56)',
                        'rgba(8, 22, 12, 0.84)',
                      ]}
                      style={styles.programBannerGradient}
                    >
                      <View style={styles.programBannerTop}>
                        <View style={styles.statusChip}>
                          <View
                            style={[
                              styles.statusDot,
                              {
                                backgroundColor: isDraft
                                  ? '#D97706'
                                  : isClosed
                                    ? '#6B7280'
                                    : '#22A047',
                              },
                            ]}
                          />
                          <Text style={styles.statusChipText}>
                            {isDraft ? 'Draft' : isClosed ? 'Closed' : 'Active'}
                          </Text>
                        </View>

                        <Text style={styles.programCodeText}>{program.programCode}</Text>
                      </View>

                      <View style={styles.programBannerBottom}>
                        <Text style={styles.programCropTitle} numberOfLines={1}>
                          {program.cropName}
                        </Text>

                        <View style={styles.programPriceRow}>
                          <Text style={styles.programPriceValue}>
                            LKR {program.buybackPrice}
                          </Text>
                          <Text style={styles.programPriceUnit}> /{program.unit}</Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </ImageBackground>

                  {/* Card Body: Input Chips + Progress + Edit/Publish */}
                  <View style={styles.programCardBody}>
                    <View style={styles.inputChipsRow}>
                      {program.includedInputs.map((inputTag, idx) => (
                        <View
                          key={`${program.id}-${inputTag}-${idx}`}
                          style={[styles.inputTagChip, isDark && styles.inputTagChipDark]}
                        >
                          <MaterialCommunityIcons
                            name={getInputChipIcon(inputTag)}
                            size={12}
                            color={isDark ? '#9CC4A1' : '#586A5A'}
                          />
                          <Text
                            style={[styles.inputTagText, isDark && styles.inputTagTextDark]}
                          >
                            {inputTag}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={styles.programFooterRow}>
                      <View style={styles.progressCol}>
                        <View style={styles.farmerCountRow}>
                          <MaterialCommunityIcons
                            name="account-cowboy-hat-outline"
                            size={13}
                            color={isDark ? '#98B39B' : '#5E6B60'}
                          />
                          <Text
                            style={[styles.farmerCountText, isDark && styles.farmerCountTextDark]}
                          >
                            {program.reservedFarmers} of {program.maxFarmers} slots reserved
                          </Text>
                        </View>

                        <View
                          style={[styles.progressTrack, isDark && styles.progressTrackDark]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              isDark && styles.progressFillDark,
                              { width: `${progressPct}%` },
                            ]}
                          />
                        </View>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={() => {
                          if (isDraft) void handlePublishDraftProgram(program);
                          else openEditProgramScreen(program);
                        }}
                        style={[styles.cardActionBtn, isDark && styles.cardActionBtnDark]}
                      >
                        <Text
                          style={[styles.cardActionText, isDark && styles.cardActionTextDark]}
                        >
                          {isDraft ? 'Publish' : 'Edit'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={[styles.emptyCard, isDark && styles.emptyCardDark]}>
              <MaterialCommunityIcons
                name="sprout-outline"
                size={42}
                color={isDark ? '#4ADE80' : '#2D5E3A'}
              />
              <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
                No buy-back programs yet
              </Text>
              <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
                Launch a seed-to-harvest buy-back program with guaranteed pricing and input
                packages for partner farmers.
              </Text>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={openCreateProgramScreen}
                style={styles.emptyPrimaryBtn}
              >
                <Text style={styles.emptyPrimaryBtnText}>Create Buy-Back Program</Text>
              </TouchableOpacity>
            </View>
          )
        ) : (
          <SupplierProjectApplications
            programs={programs}
            applications={projectApplications}
            isDark={isDark}
            onViewPrograms={() => setSegment('programs')}
          />
        )}
      </ScrollView>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB',
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  container: {
    flex: 1,
    paddingHorizontal: 18,
  },
  scrollContent: {
    paddingTop: 10,
    paddingBottom: 112,
  },

  // ── Header ───────────────────────────────────────────────────────
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    gap: 12,
  },
  circleBackBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E6E1D5',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  circleBackBtnDark: {
    backgroundColor: '#16271A',
    borderColor: '#273E2C',
  },
  headerTitleBlock: {
    flex: 1,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  eyebrowText: {
    fontSize: 12.5,
    color: '#6B776D',
    fontWeight: '500',
  },
  eyebrowTextDark: {
    color: '#9CB39F',
  },
  mainTitleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
  },
  highlightWordWrap: {
    position: 'relative',
    justifyContent: 'flex-end',
  },
  titleHighlighter: {
    position: 'absolute',
    left: -2,
    right: -2,
    bottom: 2,
    height: 11,
    backgroundColor: '#DCE8DB',
    borderRadius: 3,
  },
  titleHighlighterDark: {
    backgroundColor: 'rgba(74, 222, 128, 0.22)',
  },
  screenTitle: {
    fontSize: 25,
    fontWeight: '600',
    color: '#1C3122',
    fontFamily: SERIF_FONT,
    letterSpacing: -0.2,
  },
  screenTitleDark: {
    color: '#F0F5F1',
  },

  // ── Hero Card ────────────────────────────────────────────────────
  heroCard: {
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#0E2414',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  heroCardImage: {
    borderRadius: 22,
  },
  heroGradient: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
  },
  heroTopTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  heroTopTagText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '500',
  },
  heroHeadline: {
    fontSize: 23,
    lineHeight: 29,
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
    fontWeight: '500',
    marginBottom: 18,
  },
  heroHeadlineItalic: {
    fontStyle: 'italic',
  },
  heroStatsGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 16,
    paddingVertical: 12,
  },
  heroStatCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  heroStatValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
    marginTop: 1,
  },
  heroStatLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.78)',
    fontWeight: '500',
  },
  heroStatDivider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },

  // ── Segmented Toggle ─────────────────────────────────────────────
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 4,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#EBE6DB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  segmentTrackDark: {
    backgroundColor: '#16271A',
    borderColor: '#253B2A',
  },
  segmentPill: {
    flex: 1,
    paddingHorizontal: 4,
    height: 38,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillActive: {
    backgroundColor: '#1E462C',
  },
  segmentPillActiveDark: {
    backgroundColor: '#2E6D43',
  },
  segmentText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#6C7A6E',
  },
  segmentTextDark: {
    color: '#98B39B',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },

  // ── Section Header ───────────────────────────────────────────────
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#1D3322',
  },
  sectionTitleDark: {
    color: '#F0F5F1',
  },
  newPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F4',
    borderWidth: 1,
    borderColor: '#DFDAD0',
    borderRadius: 16,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 5,
    gap: 2,
  },
  newPillBtnDark: {
    backgroundColor: '#16271A',
    borderColor: '#2A422F',
  },
  newPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2B3E2E',
  },
  newPillTextDark: {
    color: '#E8F3EA',
  },

  loadingState: {
    paddingVertical: 48,
    alignItems: 'center',
  },

  // ── Program Cards ────────────────────────────────────────────────
  programCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginBottom: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ECE7DC',
    shadowColor: '#1B2D1F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  programCardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  programBanner: {
    height: 112,
    width: '100%',
  },
  programBannerGradient: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  programBannerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(247, 245, 240, 0.92)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 5,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#1F3424',
  },
  programCodeText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
  },
  programBannerBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 10,
  },
  programCropTitle: {
    flex: 1,
    fontSize: 21,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
  },
  programPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  programPriceValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
  },
  programPriceUnit: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
  },
  programCardBody: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  inputChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  inputTagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF2EC',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  inputTagChipDark: {
    backgroundColor: '#213426',
  },
  inputTagText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#4F6252',
  },
  inputTagTextDark: {
    color: '#B5CDB8',
  },
  programFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressCol: {
    flex: 1,
    marginRight: 14,
  },
  farmerCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  farmerCountText: {
    fontSize: 12.5,
    color: '#5B685D',
    fontWeight: '500',
  },
  farmerCountTextDark: {
    color: '#9CB39F',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ECE8DF',
    overflow: 'hidden',
  },
  progressTrackDark: {
    backgroundColor: '#263B2A',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B6239',
    borderRadius: 3,
  },
  progressFillDark: {
    backgroundColor: '#4ADE80',
  },
  cardActionBtn: {
    backgroundColor: '#F3F1EA',
    borderWidth: 1,
    borderColor: '#DDD7CB',
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  cardActionBtnDark: {
    backgroundColor: '#213526',
    borderColor: '#334E39',
  },
  cardActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2B3E2E',
  },
  cardActionTextDark: {
    color: '#E8F3EA',
  },

  // ── Empty States ─────────────────────────────────────────────────
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 32,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  emptyCardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C3723',
    marginTop: 10,
  },
  emptyTitleDark: {
    color: '#F0F5F1',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#6B7E6F',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 16,
  },
  emptySubtitleDark: {
    color: '#95A997',
  },
  emptyPrimaryBtn: {
    backgroundColor: '#1E462C',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  emptyPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },

});
