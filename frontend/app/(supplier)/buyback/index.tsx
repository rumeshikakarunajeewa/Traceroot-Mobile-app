import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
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

import { DeadlineCalendarPicker } from '../../../src/components/supplier/DeadlineCalendarPicker';
import {
  BuybackAgreement,
  BuybackProgram,
  BuybackProjectApplication,
  contractsService,
  FarmerOption,
} from '../../../src/services/contracts.service';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';
import { getBuybackProgramImageSource } from '../../../src/utils/buybackCoverImages';

type MainSegment = 'programs' | 'applications' | 'agreements';
type AgreementFilter = 'All' | 'Pending' | 'Active' | 'Fulfilled' | 'Rejected';

type AgreementFormField =
  | 'farmerId'
  | 'cropName'
  | 'targetQuantity'
  | 'agreedPrice'
  | 'deadline'
  | 'notes';

type AgreementFormErrors = Partial<Record<AgreementFormField, string>>;

const AGREEMENT_REGEX = {
  farmerId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  cropName: /^[A-Za-z][A-Za-z0-9\s\-().]{1,59}$/,
  decimalAmount: /^\d+(\.\d{1,2})?$/,
  isoDate: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  notes: /^[A-Za-z0-9\s.,;:'"()\/\-+%&\n\r]{0,400}$/,
};

function sanitizeDecimalInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function isTodayOrFutureIso(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month || dt.getDate() !== day) {
    return false;
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return dt.getTime() >= today.getTime();
}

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
  const [agreements, setAgreements] = useState<BuybackAgreement[]>([]);
  const [projectApplications, setProjectApplications] = useState<BuybackProjectApplication[]>([]);
  const [farmers, setFarmers] = useState<FarmerOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Agreements filter
  const [agreementFilter, setAgreementFilter] = useState<AgreementFilter>('All');

  // Create Agreement Modal State
  const [agreementModalVisible, setAgreementModalVisible] = useState(false);
  const [selectedApplicationId, setSelectedApplicationId] = useState('');
  const [cropName, setCropName] = useState('');
  const [targetQuantity, setTargetQuantity] = useState('');
  const [agreedPrice, setAgreedPrice] = useState('');
  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [programDropdownOpen, setProgramDropdownOpen] = useState(false);
  const [selectedFarmerId, setSelectedFarmerId] = useState('');
  const [farmerDropdownOpen, setFarmerDropdownOpen] = useState(false);
  const [farmerSearchQuery, setFarmerSearchQuery] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [formErrors, setFormErrors] = useState<AgreementFormErrors>({});
  const [isCreatingAgreement, setIsCreatingAgreement] = useState(false);

  const selectedFarmer = useMemo(
    () => farmers.find((f) => f.id === selectedFarmerId) || null,
    [farmers, selectedFarmerId]
  );
  const selectedProgram = useMemo(
    () => programs.find((program) => program.id === selectedProgramId) || null,
    [programs, selectedProgramId]
  );
  const availablePrograms = useMemo(
    () => programs.filter((program) => program.status === 'active'),
    [programs]
  );

  const filteredFarmers = useMemo(() => {
    const q = farmerSearchQuery.toLowerCase().trim();
    if (!q) return farmers;
    return farmers.filter(
      (f) =>
        f.fullName.toLowerCase().includes(q) ||
        (f.farmName && f.farmName.toLowerCase().includes(q)) ||
        (f.district && f.district.toLowerCase().includes(q))
    );
  }, [farmers, farmerSearchQuery]);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!userId) {
        setPrograms([]);
        setAgreements([]);
        setProjectApplications([]);
        setIsLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        if (isRefresh) setRefreshing(true);
        else setIsLoading(true);
        setLoadError(null);

        const [programRows, agreementRows, farmerRows, applicationRows] = await Promise.all([
          contractsService.getSupplierPrograms(userId),
          contractsService.getSupplierBuybacks(userId),
          contractsService.getAvailableFarmers(),
          contractsService.getSupplierBuybackProjectApplications(userId),
        ]);

        setPrograms(programRows);
        setAgreements(agreementRows);
        setFarmers(farmerRows);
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
    const unsubAgreements = contractsService.subscribeToBuybacks(userId, () => {
      void loadData(true);
    });
    const unsubApplications = contractsService.subscribeToProjectApplications(userId, () => {
      void loadData(true);
    });

    return () => {
      unsubPrograms();
      unsubAgreements();
      unsubApplications();
    };
  }, [userId, loadData]);

  const onRefresh = () => {
    void loadData(true);
  };

  // Hero Stats combining live Programs and Agreements
  const heroStats = useMemo(() => {
    const activePrograms = programs.filter((p) => p.status === 'active');
    const activeAgreements = agreements.filter((a) => a.status === 'active');

    const activeCount =
      programs.length > 0 ? activePrograms.length : activeAgreements.length;

    const programFarmers = programs.reduce((sum, p) => sum + (p.enrolledFarmers || 0), 0);
    const agreementFarmers = new Set(
      agreements.filter((a) => a.status !== 'cancelled').map((a) => a.farmerId)
    ).size;
    const totalFarmers = programFarmers > 0 ? programFarmers : agreementFarmers;

    const programExpectedKg = programs
      .filter((p) => p.status !== 'closed')
      .reduce((sum, p) => sum + (p.expectedVolumeKg || 0), 0);
    const agreementExpectedKg = agreements
      .filter((a) => a.status !== 'cancelled')
      .reduce((sum, a) => sum + (a.targetQuantity || 0), 0);
    const expectedKg = programExpectedKg > 0 ? programExpectedKg : agreementExpectedKg;

    return {
      activeCount,
      totalFarmers,
      expectedLabel: formatExpectedWeight(expectedKg),
    };
  }, [programs, agreements]);

  const filteredAgreements = useMemo(() => {
    if (agreementFilter === 'All') return agreements;
    if (agreementFilter === 'Rejected') {
      return agreements.filter(
        (a) => a.status === 'rejected' || a.status === 'cancelled'
      );
    }
    return agreements.filter(
      (a) => a.status.toLowerCase() === agreementFilter.toLowerCase()
    );
  }, [agreements, agreementFilter]);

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
        `${program.cropName} (${program.programCode}) is now visible to farmers. You can send linked agreements from the project card.`
      );
    } else {
      Alert.alert('Publish Failed', res.error || 'Could not publish this draft program.');
    }
  };

  // ── Agreement Modal Helpers ──────────────────────────────────────

  const openCreateAgreementModal = (
    program?: BuybackProgram,
    application?: BuybackProjectApplication
  ) => {
    setSelectedApplicationId(application?.id || '');
    setSelectedProgramId(program?.id || '');
    setProgramDropdownOpen(false);
    setCropName(program?.cropName || '');
    setTargetQuantity(application ? String(application.requestedQuantity) : '');
    setAgreedPrice(program ? String(program.buybackPrice) : '');
    setSelectedFarmerId(application?.farmerId || '');
    setFarmerDropdownOpen(false);
    setFarmerSearchQuery('');
    setDeadline('');
    setNotes(application?.notes || '');
    setFormErrors({});
    setAgreementModalVisible(true);
  };

  const clearFieldError = (field: AgreementFormField) => {
    setFormErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validateAgreementForm = (): boolean => {
    const errors: AgreementFormErrors = {};
    const trimmedFarmer = selectedFarmerId.trim();
    const trimmedCrop = cropName.trim();
    const trimmedQty = targetQuantity.trim();
    const trimmedPrice = agreedPrice.trim();
    const trimmedDeadline = deadline.trim();

    if (!trimmedFarmer || !AGREEMENT_REGEX.farmerId.test(trimmedFarmer)) {
      errors.farmerId = 'Please select a valid partner farmer from the dropdown.';
    }

    if (!trimmedCrop) {
      errors.cropName = 'Crop name is required.';
    } else if (!AGREEMENT_REGEX.cropName.test(trimmedCrop)) {
      errors.cropName =
        'Start with a letter (2-60 chars: letters, numbers, spaces, -, (), .).';
    }

    if (!trimmedQty || !AGREEMENT_REGEX.decimalAmount.test(trimmedQty)) {
      errors.targetQuantity = 'Enter a valid numeric volume (up to 2 decimals).';
    } else {
      const qtyNum = parseFloat(trimmedQty);
      if (qtyNum <= 0 || qtyNum > 100000) {
        errors.targetQuantity = 'Volume must be between 0.01 and 100,000 kg.';
      }
    }

    if (!trimmedPrice || !AGREEMENT_REGEX.decimalAmount.test(trimmedPrice)) {
      errors.agreedPrice = 'Enter a valid price (up to 2 decimals).';
    } else {
      const priceNum = parseFloat(trimmedPrice);
      if (priceNum <= 0 || priceNum > 1000000) {
        errors.agreedPrice = 'Price must be between 0.01 and 1,000,000 LKR.';
      }
    }

    if (!trimmedDeadline) {
      errors.deadline = 'Please select a target harvest date from the calendar.';
    } else if (
      !AGREEMENT_REGEX.isoDate.test(trimmedDeadline) ||
      !isTodayOrFutureIso(trimmedDeadline)
    ) {
      errors.deadline = 'Select a valid calendar date (today or upcoming).';
    }

    if (notes && !AGREEMENT_REGEX.notes.test(notes)) {
      errors.notes = 'Only standard letters, numbers, and punctuation (max 400 chars).';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateAgreement = async () => {
    if (!userId) return;
    if (!validateAgreementForm()) {
      Alert.alert(
        'Check Form Inputs',
        'Please fix the highlighted fields before submitting.'
      );
      return;
    }

    const qty = parseFloat(targetQuantity.trim());
    const price = parseFloat(agreedPrice.trim());

    setIsCreatingAgreement(true);
    try {
      const res = await contractsService.createBuybackAgreement({
        supplierId: userId,
        farmerId: selectedFarmerId.trim(),
        programId: selectedProgramId || undefined,
        cropName: cropName.trim(),
        targetQuantity: qty,
        unit: selectedProgram?.unit || 'kg',
        agreedPrice: price,
        deadline: deadline.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (res.success && res.agreement) {
        setAgreements((prev) => [res.agreement!, ...prev]);
        let applicationUpdateError: string | undefined;
        if (selectedApplicationId) {
          const applicationResult = await contractsService.markBuybackProjectApplicationAgreement(
            selectedApplicationId,
            res.agreement.id
          );
          if (applicationResult.success) {
            setProjectApplications((prev) =>
              prev.map((application) =>
                application.id === selectedApplicationId
                  ? { ...application, status: 'agreement_sent', agreementId: res.agreement!.id }
                  : application
              )
            );
          } else {
            applicationUpdateError = applicationResult.error;
          }
        }
        setAgreementModalVisible(false);
        setSelectedApplicationId('');
        Alert.alert(
          applicationUpdateError ? 'Agreement Created — Application Update Failed' : 'Agreement Created',
          applicationUpdateError
            ? `Agreement ${res.agreement.agreementCode} was created, but the project application could not be marked as processed: ${applicationUpdateError}`
            : `Forward buyback agreement ${res.agreement.agreementCode} has been registered.`
        );
      } else {
        Alert.alert('Creation Failed', res.error || 'Could not save buyback agreement.');
      }
    } catch (e: any) {
      Alert.alert('Error', e.message || 'An unexpected error occurred.');
    } finally {
      setIsCreatingAgreement(false);
    }
  };

  const getAgreementStatusBadge = (status: string) => {
    switch (status.toLowerCase()) {
      case 'active':
        return { bg: '#DCFCE7', text: '#15803D', label: 'Active' };
      case 'fulfilled':
        return { bg: '#DBEAFE', text: '#1E40AF', label: 'Fulfilled' };
      case 'rejected':
        return { bg: '#FEE2E2', text: '#B91C1C', label: 'Rejected' };
      case 'cancelled':
        return { bg: '#FEE2E2', text: '#B91C1C', label: 'Cancelled' };
      case 'pending':
      default:
        return { bg: '#FEF3C7', text: '#B45309', label: 'Pending' };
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
                Seed-to-harvest contracts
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

        {/* ── 3. Programs | Agreements Segmented Toggle ───────────── */}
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
            onPress={() => setSegment('applications')}
            style={[
              styles.segmentPill,
              segment === 'applications' && styles.segmentPillActive,
              segment === 'applications' && isDark && styles.segmentPillActiveDark,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                isDark && styles.segmentTextDark,
                segment === 'applications' && styles.segmentTextActive,
              ]}
            >
              Applications
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setSegment('agreements')}
            style={[
              styles.segmentPill,
              segment === 'agreements' && styles.segmentPillActive,
              segment === 'agreements' && isDark && styles.segmentPillActiveDark,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                isDark && styles.segmentTextDark,
                segment === 'agreements' && styles.segmentTextActive,
              ]}
            >
              Agreements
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
            {segment === 'programs'
              ? 'Your Programs'
              : segment === 'applications'
                ? 'Farmer Applications'
                : 'Your Agreements'}
          </Text>

          {segment !== 'applications' && (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={
                segment === 'programs' ? openCreateProgramScreen : () => openCreateAgreementModal()
              }
              style={[styles.newPillBtn, isDark && styles.newPillBtnDark]}
            >
              <Text style={[styles.newPillText, isDark && styles.newPillTextDark]}>New</Text>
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
              const hasOpenSlots = (program.reservedFarmers || 0) < maxFarmers;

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
                        disabled={!isDraft && !isClosed && !hasOpenSlots}
                        onPress={() => {
                          if (isDraft) void handlePublishDraftProgram(program);
                          else if (isClosed) openEditProgramScreen(program);
                          else openCreateAgreementModal(program);
                        }}
                        style={[styles.cardActionBtn, isDark && styles.cardActionBtnDark]}
                      >
                        <Text
                          style={[styles.cardActionText, isDark && styles.cardActionTextDark]}
                        >
                          {isDraft ? 'Publish' : isClosed ? 'Edit' : hasOpenSlots ? 'Offer' : 'Full'}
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
        ) : segment === 'applications' ? (
            projectApplications.length > 0 ? (
              projectApplications.map((application) => {
                const applicationProgram = programs.find((program) => program.id === application.programId);
                const alreadySent = application.status === 'agreement_sent';
                const applicationBadgeBackground = isDark
                  ? alreadySent
                    ? '#10351D'
                    : '#3B2C0A'
                  : alreadySent
                    ? '#DCFCE7'
                    : '#FEF3C7';
                const applicationBadgeText = isDark
                  ? alreadySent
                    ? '#4ADE80'
                    : '#FBBF24'
                  : alreadySent
                    ? '#15803D'
                    : '#B45309';
                const slotsRemaining = applicationProgram
                  ? Math.max(0, applicationProgram.maxFarmers - applicationProgram.reservedFarmers)
                  : 0;
                return (
                  <View
                    key={application.id}
                    style={[styles.agreementCard, isDark && styles.agreementCardDark]}
                  >
                    <View style={styles.agreementCardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.agreementCode, isDark && styles.agreementCodeDark]}>
                          {application.programCode || 'Buy-back project'}
                        </Text>
                        <Text style={[styles.cropTitle, isDark && styles.cropTitleDark]}>
                          {application.cropName || 'Crop project'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: applicationBadgeBackground },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: applicationBadgeText }]}>
                          {alreadySent ? 'Agreement Sent' : 'Pending'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.farmerMetaRow}>
                      <MaterialCommunityIcons
                        name="account-outline"
                        size={16}
                        color={isDark ? '#98B39B' : '#5A6E5D'}
                      />
                      <Text style={[styles.farmerMetaText, isDark && styles.farmerMetaTextDark]}>
                        {application.farmerName}
                        {application.farmerFarmName ? ` · ${application.farmerFarmName}` : ''}
                        {application.farmerDistrict ? ` · ${application.farmerDistrict}` : ''}
                      </Text>
                    </View>
                    <View style={[styles.metricsGrid, isDark && styles.metricsGridDark]}>
                      <View style={styles.metricItem}>
                        <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                          Requested volume
                        </Text>
                        <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                          {application.requestedQuantity} {application.unit || 'kg'}
                        </Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                          Project price
                        </Text>
                        <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                          LKR {application.buybackPrice ?? applicationProgram?.buybackPrice ?? 0}/
                          {application.unit || applicationProgram?.unit || 'kg'}
                        </Text>
                      </View>
                    </View>
                    {!!application.notes && (
                      <Text style={[styles.deadlineText, isDark && styles.deadlineTextDark]}>
                        Farmer note: {application.notes}
                      </Text>
                    )}
                    {!alreadySent && (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        disabled={!applicationProgram || slotsRemaining === 0}
                        onPress={() => {
                          if (!applicationProgram) {
                            Alert.alert('Project Unavailable', 'The linked project could not be loaded.');
                            return;
                          }
                          openCreateAgreementModal(applicationProgram, application);
                        }}
                        style={[
                          styles.applicationActionButton,
                          (!applicationProgram || slotsRemaining === 0) &&
                            styles.applicationActionButtonDisabled,
                        ]}
                      >
                        <Text style={styles.applicationActionButtonText}>
                          {applicationProgram && slotsRemaining > 0
                            ? 'Review & Send Agreement'
                            : 'No Project Slots Available'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            ) : (
              <View style={[styles.emptyCard, isDark && styles.emptyCardDark]}>
                <MaterialCommunityIcons
                  name="account-clock-outline"
                  size={44}
                  color={isDark ? '#4ADE80' : '#8A9E8D'}
                />
                <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
                  No project applications
                </Text>
                <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
                  Farmer requests to join your active buy-back projects will appear here.
                </Text>
              </View>
            )
          ) : (
          /* ── Agreements Tab ────────────────────────────────────── */
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={styles.tabsRow}>
                {(['All', 'Pending', 'Active', 'Fulfilled', 'Rejected'] as AgreementFilter[]).map((tab) => {
                  const isSelected = agreementFilter === tab;
                  return (
                    <TouchableOpacity
                      key={tab}
                      onPress={() => setAgreementFilter(tab)}
                      style={[
                        styles.tabChip,
                        isDark && styles.tabChipDark,
                        isSelected && styles.tabChipActive,
                        isSelected && isDark && styles.tabChipActiveDark,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabChipText,
                          isDark && styles.tabChipTextDark,
                          isSelected && styles.tabChipTextActive,
                        ]}
                      >
                        {tab}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {filteredAgreements.length > 0 ? (
              filteredAgreements.map((agreement) => {
                const badge = getAgreementStatusBadge(agreement.status);
                return (
                  <TouchableOpacity
                    key={agreement.id}
                    activeOpacity={0.88}
                    onPress={() => {
                      try {
                        navigation.navigate('buyback/[id]', { id: agreement.id });
                      } catch {
                        router.push({
                          pathname: '/buyback/[id]' as any,
                          params: { id: agreement.id },
                        });
                      }
                    }}
                    style={[styles.agreementCard, isDark && styles.agreementCardDark]}
                  >
                    <View style={styles.agreementCardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.agreementCode, isDark && styles.agreementCodeDark]}
                        >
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

                    <View style={styles.farmerMetaRow}>
                      <MaterialCommunityIcons
                        name="account-check-outline"
                        size={16}
                        color={isDark ? '#98B39B' : '#5A6E5D'}
                      />
                      <Text
                        style={[styles.farmerMetaText, isDark && styles.farmerMetaTextDark]}
                      >
                        Farmer: {agreement.farmerName}{' '}
                        {agreement.farmerDistrict ? `(${agreement.farmerDistrict})` : ''}
                      </Text>
                    </View>

                    <View style={[styles.metricsGrid, isDark && styles.metricsGridDark]}>
                      <View style={styles.metricItem}>
                        <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                          Target Volume
                        </Text>
                        <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                          {agreement.targetQuantity} {agreement.unit}
                        </Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                          Agreed Price
                        </Text>
                        <Text style={[styles.metricVal, isDark && styles.metricValDark]}>
                          LKR {agreement.agreedPrice}/{agreement.unit}
                        </Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
                          Commitment
                        </Text>
                        <Text
                          style={[
                            styles.metricValHighlight,
                            isDark && styles.metricValHighlightDark,
                          ]}
                        >
                          LKR {agreement.totalCommitment.toLocaleString()}
                        </Text>
                      </View>
                    </View>

                    {agreement.deadline && (
                      <Text style={[styles.deadlineText, isDark && styles.deadlineTextDark]}>
                        Harvest Target: {agreement.deadline}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })
            ) : (
              <View style={[styles.emptyCard, isDark && styles.emptyCardDark]}>
                <MaterialCommunityIcons
                  name="handshake-outline"
                  size={44}
                  color={isDark ? '#4ADE80' : '#8A9E8D'}
                />
                <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
                  No buyback agreements
                </Text>
                <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
                  Create forward buyback agreements to contract harvest supplies directly with
                  partner farmers.
                </Text>
                <TouchableOpacity
                  onPress={() => openCreateAgreementModal()}
                  style={styles.emptyPrimaryBtn}
                >
                  <Text style={styles.emptyPrimaryBtnText}>Create Buyback Agreement</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* ── Create Individual Agreement Modal ───────────────────── */}
      <Modal
        visible={agreementModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isCreatingAgreement) setAgreementModalVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, isDark && styles.modalCardDark]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, isDark && styles.modalTitleDark]}>
                New Buyback Agreement
              </Text>
              <TouchableOpacity
                disabled={isCreatingAgreement}
                onPress={() => setAgreementModalVisible(false)}
              >
                <MaterialCommunityIcons
                  name="close"
                  size={22}
                  color={isDark ? '#FFF' : '#333'}
                />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                Published Project (Optional)
              </Text>
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => setProgramDropdownOpen((open) => !open)}
                style={[styles.dropdownTrigger, isDark && styles.inputDark]}
              >
                <View style={styles.dropdownTriggerContent}>
                  <MaterialCommunityIcons
                    name="sprout-outline"
                    size={18}
                    color={isDark ? '#8AB891' : '#3E5E43'}
                  />
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      isDark && styles.dropdownTriggerTextDark,
                      !selectedProgram && styles.dropdownPlaceholderText,
                      !selectedProgram && isDark && styles.dropdownPlaceholderTextDark,
                    ]}
                    numberOfLines={1}
                  >
                    {selectedProgram
                      ? `${selectedProgram.programCode} · ${selectedProgram.cropName}`
                      : 'Choose an active project...'}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={programDropdownOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={isDark ? '#8AB891' : '#586A5A'}
                />
              </TouchableOpacity>

              {programDropdownOpen && (
                <View style={[styles.dropdownMenu, isDark && styles.dropdownMenuDark]}>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => {
                      setSelectedProgramId('');
                      setCropName('');
                      setAgreedPrice('');
                      setNotes('');
                      setProgramDropdownOpen(false);
                    }}
                    style={[styles.dropdownOption, isDark && styles.dropdownOptionDark]}
                  >
                    <Text style={[styles.dropdownOptionTitle, isDark && styles.dropdownOptionTitleDark]}>
                      No project link
                    </Text>
                  </TouchableOpacity>
                  {availablePrograms.map((program) => {
                    const slotsRemaining = Math.max(
                      0,
                      program.maxFarmers - program.reservedFarmers
                    );
                    return (
                      <TouchableOpacity
                        key={program.id}
                        activeOpacity={0.78}
                        disabled={slotsRemaining === 0}
                        onPress={() => {
                          setSelectedProgramId(program.id);
                          setCropName(program.cropName);
                          setAgreedPrice(String(program.buybackPrice));
                          setNotes('');
                          setProgramDropdownOpen(false);
                          setFormErrors((prev) => {
                            const next = { ...prev };
                            delete next.cropName;
                            delete next.agreedPrice;
                            return next;
                          });
                        }}
                        style={[
                          styles.dropdownOption,
                          isDark && styles.dropdownOptionDark,
                          slotsRemaining === 0 && { opacity: 0.5 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.dropdownOptionTitle, isDark && styles.dropdownOptionTitleDark]}>
                            {program.programCode} · {program.cropName}
                          </Text>
                          <Text style={[styles.dropdownOptionSub, isDark && styles.dropdownOptionSubDark]}>
                            LKR {program.buybackPrice}/{program.unit} · {slotsRemaining} slots open
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                  {availablePrograms.length === 0 && (
                    <Text style={[styles.dropdownEmptyText, isDark && styles.dropdownEmptyTextDark]}>
                      No active projects available.
                    </Text>
                  )}
                </View>
              )}

              <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                Select Partner Farmer
              </Text>
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => setFarmerDropdownOpen((prev) => !prev)}
                style={[
                  styles.dropdownTrigger,
                  isDark && styles.inputDark,
                  formErrors.farmerId && styles.inputError,
                ]}
              >
                <View style={styles.dropdownTriggerContent}>
                  <MaterialCommunityIcons
                    name="account-outline"
                    size={18}
                    color={isDark ? '#8AB891' : '#3E5E43'}
                  />
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      isDark && styles.dropdownTriggerTextDark,
                      !selectedFarmer && styles.dropdownPlaceholderText,
                      !selectedFarmer && isDark && styles.dropdownPlaceholderTextDark,
                    ]}
                    numberOfLines={1}
                  >
                    {selectedFarmer
                      ? `${selectedFarmer.fullName}${selectedFarmer.district ? ` (${selectedFarmer.district})` : ''}`
                      : 'Select a partner farmer...'}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={farmerDropdownOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={isDark ? '#8AB891' : '#586A5A'}
                />
              </TouchableOpacity>

              {farmerDropdownOpen && (
                <View style={[styles.dropdownMenu, isDark && styles.dropdownMenuDark]}>
                  <View
                    style={[styles.dropdownSearchBox, isDark && styles.dropdownSearchBoxDark]}
                  >
                    <MaterialCommunityIcons
                      name="magnify"
                      size={17}
                      color={isDark ? '#7E9983' : '#6B7E6F'}
                    />
                    <TextInput
                      style={[
                        styles.dropdownSearchInput,
                        isDark && styles.dropdownSearchInputDark,
                      ]}
                      placeholder="Search farmers by name, farm, or district..."
                      placeholderTextColor={isDark ? '#7E9983' : '#8A998E'}
                      value={farmerSearchQuery}
                      onChangeText={setFarmerSearchQuery}
                      autoCapitalize="none"
                    />
                    {farmerSearchQuery.length > 0 && (
                      <TouchableOpacity onPress={() => setFarmerSearchQuery('')}>
                        <MaterialCommunityIcons
                          name="close-circle"
                          size={16}
                          color={isDark ? '#7E9983' : '#8A998E'}
                        />
                      </TouchableOpacity>
                    )}
                  </View>

                  <ScrollView
                    style={styles.dropdownList}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                  >
                    {filteredFarmers.length > 0 ? (
                      filteredFarmers.map((f) => {
                        const isSelected = selectedFarmerId === f.id;
                        const sublabel = [f.farmName, f.district]
                          .filter(Boolean)
                          .join(' • ');
                        return (
                          <TouchableOpacity
                            key={f.id}
                            activeOpacity={0.78}
                            onPress={() => {
                              setSelectedFarmerId(f.id);
                              setFarmerDropdownOpen(false);
                              setFarmerSearchQuery('');
                              clearFieldError('farmerId');
                            }}
                            style={[
                              styles.dropdownOption,
                              isDark && styles.dropdownOptionDark,
                              isSelected && styles.dropdownOptionActive,
                              isSelected && isDark && styles.dropdownOptionActiveDark,
                            ]}
                          >
                            <View
                              style={[
                                styles.dropdownAvatar,
                                isDark && styles.dropdownAvatarDark,
                              ]}
                            >
                              <Text style={styles.dropdownAvatarText}>
                                {f.fullName.charAt(0).toUpperCase()}
                              </Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[
                                  styles.dropdownOptionTitle,
                                  isDark && styles.dropdownOptionTitleDark,
                                ]}
                                numberOfLines={1}
                              >
                                {f.fullName}
                              </Text>
                              {!!sublabel && (
                                <Text
                                  style={[
                                    styles.dropdownOptionSub,
                                    isDark && styles.dropdownOptionSubDark,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {sublabel}
                                </Text>
                              )}
                            </View>
                            {isSelected && (
                              <MaterialCommunityIcons
                                name="check-circle"
                                size={18}
                                color={isDark ? '#4ADE80' : '#1E462C'}
                              />
                            )}
                          </TouchableOpacity>
                        );
                      })
                    ) : (
                      <Text
                        style={[
                          styles.dropdownEmptyText,
                          isDark && styles.dropdownEmptyTextDark,
                        ]}
                      >
                        {farmers.length === 0
                          ? 'No registered farmers found yet.'
                          : `No farmers matching "${farmerSearchQuery}".`}
                      </Text>
                    )}
                  </ScrollView>
                </View>
              )}

              {!!formErrors.farmerId && (
                <Text style={styles.fieldErrorText}>{formErrors.farmerId}</Text>
              )}

              <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                {selectedProgram ? 'Project Crop' : 'Crop Required'}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  isDark && styles.inputDark,
                  formErrors.cropName && styles.inputError,
                ]}
                placeholder="e.g. Tomato F1, Big Onion"
                placeholderTextColor={isDark ? '#7E9983' : '#8A998E'}
                value={cropName}
                editable={!selectedProgram}
                maxLength={60}
                onChangeText={(val) => {
                  setCropName(val);
                  if (val.trim() && AGREEMENT_REGEX.cropName.test(val.trim())) {
                    clearFieldError('cropName');
                  }
                }}
              />
              {!!formErrors.cropName && (
                <Text style={styles.fieldErrorText}>{formErrors.cropName}</Text>
              )}

              <View style={styles.inputRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                    Target Volume ({selectedProgram?.unit || 'kg'})
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isDark && styles.inputDark,
                      formErrors.targetQuantity && styles.inputError,
                    ]}
                    placeholder="500"
                    placeholderTextColor={isDark ? '#7E9983' : '#8A998E'}
                    keyboardType="decimal-pad"
                    value={targetQuantity}
                    onChangeText={(val) => {
                      const sanitized = sanitizeDecimalInput(val);
                      setTargetQuantity(sanitized);
                      if (
                        sanitized &&
                        AGREEMENT_REGEX.decimalAmount.test(sanitized) &&
                        parseFloat(sanitized) > 0
                      ) {
                        clearFieldError('targetQuantity');
                      }
                    }}
                  />
                  {!!formErrors.targetQuantity && (
                    <Text style={styles.fieldErrorText}>{formErrors.targetQuantity}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                    Agreed Price (LKR/{selectedProgram?.unit || 'kg'}){selectedProgram ? ' · Project fixed' : ''}
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      isDark && styles.inputDark,
                      formErrors.agreedPrice && styles.inputError,
                    ]}
                    placeholder="185"
                    placeholderTextColor={isDark ? '#7E9983' : '#8A998E'}
                    keyboardType="decimal-pad"
                    value={agreedPrice}
                    editable={!selectedProgram}
                    onChangeText={(val) => {
                      const sanitized = sanitizeDecimalInput(val);
                      setAgreedPrice(sanitized);
                      if (
                        sanitized &&
                        AGREEMENT_REGEX.decimalAmount.test(sanitized) &&
                        parseFloat(sanitized) > 0
                      ) {
                        clearFieldError('agreedPrice');
                      }
                    }}
                  />
                  {!!formErrors.agreedPrice && (
                    <Text style={styles.fieldErrorText}>{formErrors.agreedPrice}</Text>
                  )}
                </View>
              </View>

              <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                Target Harvest Deadline
              </Text>
              <DeadlineCalendarPicker
                value={deadline}
                onChange={(isoDate) => {
                  setDeadline(isoDate);
                  if (isoDate && AGREEMENT_REGEX.isoDate.test(isoDate)) {
                    clearFieldError('deadline');
                  }
                }}
                isDark={isDark}
                hasError={!!formErrors.deadline}
              />
              {!!formErrors.deadline && (
                <Text style={styles.fieldErrorText}>{formErrors.deadline}</Text>
              )}

              <Text style={[styles.inputLabel, isDark && styles.inputLabelDark]}>
                Commitment Terms / Notes
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { minHeight: 56, textAlignVertical: 'top' },
                  isDark && styles.inputDark,
                  formErrors.notes && styles.inputError,
                ]}
                placeholder="Grading specs, packaging guidelines..."
                placeholderTextColor={isDark ? '#7E9983' : '#8A998E'}
                value={notes}
                maxLength={400}
                onChangeText={(val) => {
                  setNotes(val);
                  if (!val || AGREEMENT_REGEX.notes.test(val)) {
                    clearFieldError('notes');
                  }
                }}
                multiline
              />
              {!!formErrors.notes && (
                <Text style={styles.fieldErrorText}>{formErrors.notes}</Text>
              )}

              <TouchableOpacity
                disabled={isCreatingAgreement}
                activeOpacity={0.85}
                onPress={handleCreateAgreement}
                style={[styles.submitBtn, isCreatingAgreement && { opacity: 0.7 }]}
              >
                {isCreatingAgreement ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="handshake" size={18} color="#FFF" />
                    <Text style={styles.submitBtnText}>Create Agreement</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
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

  // ── Agreements Tab Styles ────────────────────────────────────────
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#EBE7DD',
  },
  tabChipDark: {
    backgroundColor: '#1E2E21',
  },
  tabChipActive: {
    backgroundColor: '#1E462C',
  },
  tabChipActiveDark: {
    backgroundColor: '#2E6D43',
  },
  tabChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#4B624E',
  },
  tabChipTextDark: {
    color: '#98B39B',
  },
  tabChipTextActive: {
    color: '#FFFFFF',
  },
  agreementCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  agreementCardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  applicationActionButton: {
    minHeight: 42,
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E462C',
  },
  applicationActionButtonDisabled: {
    backgroundColor: '#8B9A8D',
  },
  applicationActionButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  agreementCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  agreementCode: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7E6F',
  },
  agreementCodeDark: {
    color: '#95A997',
  },
  cropTitle: {
    fontSize: 18,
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
  farmerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  farmerMetaText: {
    fontSize: 13,
    color: '#49604C',
  },
  farmerMetaTextDark: {
    color: '#98B39B',
  },
  metricsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F7F5EE',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  metricsGridDark: {
    backgroundColor: '#1E2F22',
  },
  metricItem: {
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
  metricValHighlight: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E462C',
  },
  metricValHighlightDark: {
    color: '#4ADE80',
  },
  deadlineText: {
    fontSize: 11.5,
    color: '#6B7E6F',
    marginTop: 4,
  },
  deadlineTextDark: {
    color: '#95A997',
  },

  // ── Modals ───────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FAF8F3',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    maxHeight: '88%',
  },
  modalCardDark: {
    backgroundColor: '#162218',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: SERIF_FONT,
  },
  modalTitleDark: {
    color: '#F0F5F1',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#344E39',
    marginTop: 10,
    marginBottom: 5,
  },
  inputLabelDark: {
    color: '#98B39B',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#162E1D',
  },
  inputDark: {
    backgroundColor: '#1E2F22',
    borderColor: '#36533B',
    color: '#F0F5F1',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  chipSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  selectChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  selectChipDark: {
    backgroundColor: '#1E2F22',
    borderColor: '#36533B',
  },
  selectChipActive: {
    backgroundColor: '#1E462C',
    borderColor: '#1E462C',
  },
  selectChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#344E39',
  },
  selectChipTextDark: {
    color: '#A8C2AC',
  },
  selectChipTextActive: {
    color: '#FFFFFF',
  },
  dropdownTrigger: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dropdownTriggerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dropdownTriggerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#162E1D',
  },
  dropdownTriggerTextDark: {
    color: '#F0F5F1',
  },
  dropdownPlaceholderText: {
    fontWeight: '400',
    color: '#8A998E',
  },
  dropdownPlaceholderTextDark: {
    color: '#7E9983',
  },
  dropdownMenu: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8D3C4',
    borderRadius: 14,
    overflow: 'hidden',
  },
  dropdownMenuDark: {
    backgroundColor: '#19291D',
    borderColor: '#314D37',
  },
  dropdownSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#ECE7DC',
    backgroundColor: '#F7F5EE',
  },
  dropdownSearchBoxDark: {
    backgroundColor: '#142217',
    borderBottomColor: '#2B4230',
  },
  dropdownSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#162E1D',
    paddingVertical: 2,
  },
  dropdownSearchInputDark: {
    color: '#F0F5F1',
  },
  dropdownList: {
    maxHeight: 200,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EFECE3',
  },
  dropdownOptionDark: {
    borderBottomColor: '#243828',
  },
  dropdownOptionActive: {
    backgroundColor: '#EEF5EF',
  },
  dropdownOptionActiveDark: {
    backgroundColor: '#213826',
  },
  dropdownAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#1E462C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownAvatarDark: {
    backgroundColor: '#2D6A42',
  },
  dropdownAvatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  dropdownOptionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#162E1D',
  },
  dropdownOptionTitleDark: {
    color: '#F0F5F1',
  },
  dropdownOptionSub: {
    fontSize: 11.5,
    color: '#6B7E6F',
    marginTop: 1,
  },
  dropdownOptionSubDark: {
    color: '#95A997',
  },
  dropdownEmptyText: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    textAlign: 'center',
    fontSize: 13,
    color: '#6B7E6F',
  },
  dropdownEmptyTextDark: {
    color: '#95A997',
  },
  inputError: {
    borderColor: '#DC2626',
  },
  fieldErrorText: {
    fontSize: 11.5,
    color: '#DC2626',
    fontWeight: '500',
    marginTop: 4,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E462C',
    borderRadius: 22,
    paddingVertical: 14,
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
