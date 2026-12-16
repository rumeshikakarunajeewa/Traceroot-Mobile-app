import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  useWindowDimensions,
  TouchableOpacity,
  Image,
  RefreshControl,
  Animated,
  Easing,
  Alert,
  AppState,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Feather, MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { FarmerWeatherCard, WeatherStatus } from '../../src/components/farmer/FarmerWeatherCard';
import { getWeatherForFarmerProfile, getFarmerProfileLocationLabel } from '../../src/services/weather.service';
import { WeatherMetrics } from '../../src/types/farmer.types';
import { FieldCard } from '../../src/components/farmer/FieldCard';
import { ActiveJourneyCard } from '../../src/components/farmer/ActiveJourneyCard';
import { RecentRecordCard } from '../../src/components/farmer/RecentRecordCard';
import { UpcomingCard } from '../../src/components/farmer/UpcomingCard';
import { PhotoOptionsModal } from '../../src/components/farmer/PhotoOptionsModal';
import { AddNewCropModal } from '../../src/components/farmer/AddNewCropModal';
import {
  mockFarmerStats,
  mockQuickFeatures,
} from '../../src/constants/farmerMockData';
import { FieldItem, UpcomingItem } from '../../src/types/farmer.types';
import {
  useCropsStore,
  updateFieldPhoto,
  syncFarmerHarvests,
  syncFarmerRecords,
  CreateCropPayload,
} from '../../src/store/cropStore';
import { useFarmerProfile, refreshFarmerProfile, watchFarmerName } from '../../src/store/farmerProfileStore';
import { useDarkMode } from '../../src/store/uiStore';
import { useAuth } from '../../src/hooks/useAuth';
import { useAuth as useAuthState } from '../../src/store/authStore';
import { supabase } from '../../src/lib/supabase';
import { BuybackAgreement, contractsService } from '../../src/services/contracts.service';

const REGISTERED_CROP_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function FarmerHomeScreen() {
  const [isDark] = useDarkMode();
  const { width: windowWidth } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const { profile: farmerProfile } = useFarmerProfile();
  const { user: authUser, profile: authProfile } = useAuthState();
  // Ensure the plant growth animation and loop run reliably on dashboard
  const isFocused = true;

  // Active Journey card dimensions for single full-width card paging
  const DASHBOARD_PADDING = 18;
  const JOURNEY_CARD_GAP = 12;
  const JOURNEY_CARD_WIDTH = windowWidth - DASHBOARD_PADDING * 2;
  const JOURNEY_SNAP_INTERVAL = JOURNEY_CARD_WIDTH + JOURNEY_CARD_GAP;

  const [activeJourneyIndex, setActiveJourneyIndex] = useState(0);

  // Reactive shared fields store across Dashboard, My Crops, and Journey page
  const { fields, records, createNewCrop } = useCropsStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [selectedFieldForPhoto, setSelectedFieldForPhoto] = useState<FieldItem | null>(null);
  const [addCropModalVisible, setAddCropModalVisible] = useState(false);
  const { farmerId } = useAuth();
  const displayName = [
    farmerId === farmerProfile.id ? farmerProfile.fullName : '',
    authProfile && authProfile.id === farmerId ? authProfile.full_name : '',
    authUser?.id === farmerId ? authUser.user_metadata?.full_name : '',
    authUser?.id === farmerId ? authUser.user_metadata?.name : '',
    authUser?.id === farmerId ? authUser.email?.split('@')[0] : '',
  ]
    .find((name) => {
      if (typeof name !== 'string' || !name.trim()) return false;
      return !['farmer', 'traceroot user', 'user'].includes(name.trim().toLowerCase());
    })
    ?.trim() || 'Farmer';
  useFocusEffect(useCallback(() => {
    if (!farmerId || farmerId !== farmerProfile.id) return;
    return watchFarmerName(farmerId);
  }, [farmerId, farmerProfile.id]));
  const [resolvedFarmerId, setResolvedFarmerId] = useState<string>('');
  const [buybacks, setBuybacks] = useState<BuybackAgreement[]>([]);

  const loadFarmerBuybacks = useCallback(async () => {
    try {
      let uid = farmerId;
      if (!uid || uid === 'farmer-1') {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user?.id) {
          uid = session.user.id;
        }
      }
      if (!uid || uid === 'farmer-1') return;
      setResolvedFarmerId(uid);
      const rows = await contractsService.getFarmerBuybacks(uid);
      setBuybacks(rows);
    } catch (err) {
      console.warn('[Dashboard] Error fetching farmer buybacks:', err);
    }
  }, [farmerId]);

  useFocusEffect(
    useCallback(() => {
      void loadFarmerBuybacks();
    }, [loadFarmerBuybacks])
  );

  useEffect(() => {
    const uid =
      resolvedFarmerId ||
      (farmerId && farmerId !== 'farmer-1' ? farmerId : undefined);
    if (!uid) return;
    const unsub = contractsService.subscribeToBuybacks(uid, () => {
      void loadFarmerBuybacks();
    });
    return () => {
      unsub();
    };
  }, [resolvedFarmerId, farmerId, loadFarmerBuybacks]);

  const pendingBuybacksCount = useMemo(
    () => buybacks.filter((b) => b.status === 'pending').length,
    [buybacks]
  );

  const acceptedBuybacksCount = useMemo(
    () => buybacks.filter((b) => b.status === 'active').length,
    [buybacks]
  );

  const categories = ['All', 'Carrots', 'Vegetable', 'Fruit'];

  // Dynamic upcoming tasks derived from active fields
  const upcomingTasks: UpcomingItem[] = useMemo(() => {
    return fields
      .filter((f) => f.daysToHarvest <= 14)
      .map((f) => ({
        id: `up-${f.id}`,
        title:
          f.daysToHarvest <= 0
            ? `${f.cropName} is ready to harvest`
            : `${f.cropName} approaching harvest`,
        subtitle:
          f.daysToHarvest <= 0 ? 'Ready today' : `Est. in ${f.daysToHarvest} days`,
        iconType: 'stage' as const,
        iconColor: f.daysToHarvest <= 0 ? '#166534' : '#9C6339',
        iconBg: f.daysToHarvest <= 0 ? '#DCFCE7' : '#F9EDE3',
        cropId: f.id,
        route: `/harvests/${f.id}`,
      }));
  }, [fields]);

  // Live weather for the farm location saved on the farmer's profile
  const [weather, setWeather] = useState<WeatherMetrics | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<WeatherStatus>('loading');
  const weatherScreenActive = useRef(false);
  const weatherRefreshing = useRef(false);
  const weatherProfileRef = useRef(farmerProfile);
  // Declared before the re-fetch effect below so the ref is current when it runs
  useEffect(() => {
    weatherProfileRef.current = farmerProfile;
  }, [farmerProfile]);

  const weatherRequestId = useRef(0);

  // force = true starts a new request even if one is in flight (e.g. the saved location changed);
  // only the latest request's result is applied.
  const refreshWeather = useCallback(async (force = false) => {
    if (weatherRefreshing.current && !force) return;
    weatherRefreshing.current = true;
    const requestId = ++weatherRequestId.current;
    const isLatest = () => requestId === weatherRequestId.current;
    try {
      const p = weatherProfileRef.current;
      const result = await getWeatherForFarmerProfile({
        farmerType: p.farmerType,
        latitude: p.latitude,
        longitude: p.longitude,
        coordinates: p.coordinates,
        location: p.location,
        district: p.district,
        province: p.province,
        country: p.country,
      });
      if (!weatherScreenActive.current || !isLatest()) return;
      if (result.status === 'ok') {
        setWeather(result.weather);
        setWeatherStatus('ok');
      } else {
        setWeather(null);
        setWeatherStatus('no-location');
      }
    } catch (err) {
      console.warn('Weather fetch failed:', err);
      // Keep showing the last successful reading if there is one
      if (weatherScreenActive.current && isLatest()) {
        setWeatherStatus((prev) => (prev === 'ok' ? 'ok' : 'error'));
      }
    } finally {
      if (isLatest()) weatherRefreshing.current = false;
    }
  }, []);

  // Re-fetch when the farmer changes their saved farm location
  const weatherLocationKey = [
    farmerProfile.latitude,
    farmerProfile.longitude,
    farmerProfile.coordinates,
    farmerProfile.district,
    farmerProfile.location,
    farmerProfile.province,
    farmerProfile.country,
    farmerProfile.farmerType,
  ].join('|');
  useEffect(() => {
    if (weatherScreenActive.current) {
      void refreshWeather(true);
    }
  }, [weatherLocationKey, refreshWeather]);

  useFocusEffect(
    useCallback(() => {
      weatherScreenActive.current = true;
      void refreshWeather();

      const refreshInterval = setInterval(() => {
        void refreshWeather();
      }, 5 * 60 * 1000);
      const appStateSubscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          void refreshWeather();
        }
      });

      return () => {
        weatherScreenActive.current = false;
        clearInterval(refreshInterval);
        appStateSubscription.remove();
      };
    }, [refreshWeather])
  );

  // Staggered Entrance Animations
  const [headerFade] = useState(() => new Animated.Value(0));
  const [headerSlide] = useState(() => new Animated.Value(-15));
  const [weatherFade] = useState(() => new Animated.Value(0));
  const [weatherSlide] = useState(() => new Animated.Value(20));
  const [statsFade] = useState(() => new Animated.Value(0));
  const [statsSlide] = useState(() => new Animated.Value(20));
  const [actionsFade] = useState(() => new Animated.Value(0));
  const [actionsSlide] = useState(() => new Animated.Value(25));
  const [journeyFade] = useState(() => new Animated.Value(0));
  const [journeySlide] = useState(() => new Animated.Value(30));
  const [recordsFade] = useState(() => new Animated.Value(0));
  const [recordsSlide] = useState(() => new Animated.Value(30));
  const [upcomingFade] = useState(() => new Animated.Value(0));
  const [upcomingSlide] = useState(() => new Animated.Value(30));

  // Summary numbers count-up animated values
  const [countCropsAnim] = useState(() => new Animated.Value(0));
  const [countRecordsAnim] = useState(() => new Animated.Value(0));
  const [countHarvestAnim] = useState(() => new Animated.Value(0));

  const [displayCrops, setDisplayCrops] = useState(0);
  const [displayRecords, setDisplayRecords] = useState(0);
  const [displayHarvest, setDisplayHarvest] = useState(0);

  // Button Press Feedback Animations
  const [recordBtnScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    // 1. Staggered section entrances
    Animated.stagger(120, [
      Animated.parallel([
        Animated.timing(headerFade, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(headerSlide, { toValue: 0, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(weatherFade, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(weatherSlide, { toValue: 0, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(statsFade, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(statsSlide, { toValue: 0, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(actionsFade, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(actionsSlide, { toValue: 0, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(journeyFade, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(journeySlide, { toValue: 0, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(recordsFade, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(recordsSlide, { toValue: 0, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(upcomingFade, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(upcomingSlide, { toValue: 0, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
    ]).start();

    // 2. Count-up animation listeners
    countCropsAnim.addListener(({ value }) => setDisplayCrops(Math.round(value)));
    countRecordsAnim.addListener(({ value }) => setDisplayRecords(Math.round(value)));
    countHarvestAnim.addListener(({ value }) => setDisplayHarvest(Math.round(value)));

    Animated.parallel([
      Animated.timing(countCropsAnim, {
        toValue: fields.length,
        duration: 900,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(countRecordsAnim, {
        toValue: records.length,
        duration: 1100,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(countHarvestAnim, {
        toValue: fields.filter(
          (f) => f.currentStageIndex === 5 || f.statusBadge === 'Harvest soon' || f.daysToHarvest <= 0
        ).length,
        duration: 800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]).start();

    // 3. Sync farmer harvests and records from Supabase on mount
    syncFarmerHarvests().catch((err) => {
      console.warn('[Dashboard] Error syncing harvests on mount:', err);
    });
    syncFarmerRecords().catch((err) => {
      console.warn('[Dashboard] Error syncing records on mount:', err);
    });

    return () => {
      countCropsAnim.removeAllListeners();
      countRecordsAnim.removeAllListeners();
      countHarvestAnim.removeAllListeners();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update counts whenever crops list or records update in reactive store
  useEffect(() => {
    const readyCount = fields.filter(
      (f) => f.currentStageIndex === 5 || f.statusBadge === 'Harvest soon' || f.daysToHarvest <= 0
    ).length;

    Animated.parallel([
      Animated.timing(countCropsAnim, {
        toValue: fields.length,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(countRecordsAnim, {
        toValue: records.length,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
      Animated.timing(countHarvestAnim, {
        toValue: readyCount,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]).start();
  }, [fields, records, countCropsAnim, countHarvestAnim, countRecordsAnim]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        syncFarmerHarvests(),
        syncFarmerRecords(),
        refreshFarmerProfile(),
        loadFarmerBuybacks(),
        refreshWeather(),
      ]);
    } catch (err) {
      console.warn('[Dashboard] Refresh error:', err);
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateCrop = async (payload: CreateCropPayload) => {
    return await createNewCrop(payload);
  };

  const handlePressInRecord = () => {
    Animated.spring(recordBtnScale, { toValue: 0.97, useNativeDriver: true }).start();
  };

  const handlePressOutRecord = () => {
    Animated.spring(recordBtnScale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  };

  const handleAddRecord = () => {
    // Navigate to live photo evidence capture
    router.push('/harvests/new');
  };

  const handleNotificationPress = () => {
    Alert.alert('Notifications', 'You have 1 harvest alert and 2 new orders waiting for review.');
  };

  const handleSearchPress = () => {
    Alert.alert('Search', 'Search through crops, cultivation stages, batches, and records.');
  };

  // Photo change modal handlers
  const handleOpenPhotoModal = (field: FieldItem) => {
    setSelectedFieldForPhoto(field);
    setPhotoModalVisible(true);
  };

  const handleTakePhoto = async () => {
    if (!selectedFieldForPhoto) return;
    try {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert(
          'Camera Access Required',
          'Please allow camera access in your device settings to take a photo of your field.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newUri = result.assets[0].uri;
        // Update shared reactive store immediately (reflects across Dashboard, My Crops, and Journey)
        updateFieldPhoto(selectedFieldForPhoto.id, newUri);
      }
    } catch (error) {
      console.error('Error taking photo:', error);
      Alert.alert('Error', 'Could not open camera. Please try again.');
    }
  };

  const handleChooseFromGallery = async () => {
    if (!selectedFieldForPhoto) return;
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert(
          'Photo Library Access Required',
          'Please allow photo library access in your device settings to select a field photo.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const newUri = result.assets[0].uri;
        // Update shared reactive store immediately (reflects across Dashboard, My Crops, and Journey)
        updateFieldPhoto(selectedFieldForPhoto.id, newUri);
      }
    } catch (error) {
      console.error('Error choosing photo:', error);
      Alert.alert('Error', 'Could not select photo from gallery. Please try again.');
    }
  };

  const handleRemovePhoto = () => {
    if (!selectedFieldForPhoto) return;
    updateFieldPhoto(selectedFieldForPhoto.id, undefined);
  };

  const handleNavigateToJourney = (field: FieldItem) => {
    if (!field?.id) return;
    router.push({
      pathname: '/harvests/[id]',
      params: { id: field.id },
    });
  };

  const filteredFields =
    selectedCategory === 'All'
      ? fields
      : fields.filter(
          (f) =>
            f.category?.toLowerCase() === selectedCategory.toLowerCase() ||
            f.cropName.toLowerCase().includes(selectedCategory.toLowerCase())
        );
  const registeredCrops = useMemo(
    () => fields.filter((field) => REGISTERED_CROP_ID_REGEX.test(field.id)),
    [fields]
  );

  // Active journeys filter: Crops that are actively growing/in progress (not harvested)
  // TODO: Fetch active cultivation cycles directly from Supabase query where status = 'active'
  const activeCrops = fields.filter(
    (f) => f.statusBadge === 'Healthy' || f.statusBadge === 'Growing' || f.statusBadge === 'Attention'
  );

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1E3C25" />
        }
      >
        {/* 1. Header Greeting Section */}
        <Animated.View
          style={[
            styles.headerRow,
            {
              opacity: headerFade,
              transform: [{ translateY: headerSlide }],
            },
          ]}
        >
          <View style={styles.headerLeft}>
            {/* Farmer Avatar with green border ring */}
            <TouchableOpacity
              style={styles.avatarBorder}
              activeOpacity={0.8}
              onPress={() => router.push('/(farmer)/profile' as any)}
            >
              {farmerProfile.avatarUrl ? (
                <Image
                  source={{ uri: farmerProfile.avatarUrl }}
                  style={styles.avatarImg}
                />
              ) : (
                <View
                  style={[
                    styles.avatarImg,
                    {
                      backgroundColor: isDark ? '#1C3B24' : '#1E3C25',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Text style={{ color: '#E5EFE7', fontWeight: '700', fontSize: 16 }}>
                    {displayName.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <View style={styles.greetingTextGroup}>
              <Text style={[styles.welcomeSub, isDark && styles.welcomeSubDark]}>Welcome back! 🍃</Text>
              <Text numberOfLines={1} style={[styles.farmerName, isDark && styles.farmerNameDark]}>
                {displayName}
              </Text>
            </View>
          </View>

          {/* Top-Right Circular Action Icons */}
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={[styles.circleIconBtn, isDark && styles.circleIconBtnDark]}
              activeOpacity={0.7}
              onPress={handleSearchPress}
            >
              <Feather name="search" size={18} color={isDark ? '#E5EFE7' : '#203E26'} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.circleIconBtn, styles.notificationButton, isDark && styles.circleIconBtnDark]}
              activeOpacity={0.7}
              onPress={handleNotificationPress}
              hitSlop={7}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <Feather name="bell" size={16} color={isDark ? '#E5EFE7' : '#203E26'} />
              {/* Notification orange indicator dot */}
              <View style={styles.notifDot} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* 2. Top Weather & Growing Plant Animation Hero Card */}
        <Animated.View
          style={[
            styles.weatherCardWrapper,
            {
              opacity: weatherFade,
              transform: [{ translateY: weatherSlide }],
            },
          ]}
        >
          <FarmerWeatherCard
            weather={weather}
            status={weatherStatus}
            farmerType={farmerProfile.farmerType}
            locationLabel={getFarmerProfileLocationLabel(farmerProfile)}
            isFocused={isFocused}
            onSetLocation={() => router.push('/(farmer)/profile' as any)}
          />
        </Animated.View>

        {/* 3. Three Summary Metrics Cards (Active crops, Records, Ready to harvest) */}
        <Animated.View
          style={[
            styles.statsRow,
            {
              opacity: statsFade,
              transform: [{ translateY: statsSlide }],
            },
          ]}
        >
          {/* Card 1: Active crops */}
          <View style={[styles.statCard, isDark && styles.statCardDark]}>
            <Text style={[styles.statNumber, { color: isDark ? '#4ADE80' : '#165B2D' }]}>{displayCrops}</Text>
            <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Active crops</Text>
          </View>

          {/* Card 2: Records · Month */}
          <View style={[styles.statCard, isDark && styles.statCardDark]}>
            <Text style={[styles.statNumber, { color: isDark ? '#F0F5F1' : '#183820' }]}>{displayRecords}</Text>
            <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Records · {mockFarmerStats.monthName}</Text>
          </View>

          {/* Card 3: Ready to harvest */}
          <View style={[styles.statCard, isDark && styles.statCardDark]}>
            <Text style={[styles.statNumber, { color: '#E46724' }]}>{displayHarvest}</Text>
            <Text style={[styles.statLabel, { color: isDark ? '#FBBF24' : '#3A523E' }]}>Ready to harvest</Text>
          </View>
        </Animated.View>

        {/* 4. Large Action Card: "Add a record" */}
        <Animated.View
          style={[
            styles.addRecordWrapper,
            {
              opacity: actionsFade,
              transform: [{ translateY: actionsSlide }],
            },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: recordBtnScale }] }}>
            <TouchableOpacity
              style={styles.addRecordCard}
              activeOpacity={0.9}
              onPressIn={handlePressInRecord}
              onPressOut={handlePressOutRecord}
              onPress={handleAddRecord}
            >
              <View style={styles.cameraIconCircle}>
                <Ionicons name="camera-outline" size={24} color="#16351E" />
              </View>

              <View style={styles.addRecordTextGroup}>
                <Text style={styles.addRecordTitle}>Add a record</Text>
                <Text style={styles.addRecordSubtitle}>
                  Capture live photo evidence of today&apos;s work
                </Text>
              </View>

              <View style={styles.diagonalArrowCircle}>
                <Feather name="arrow-up-right" size={18} color="#D6EBD9" />
              </View>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>

        {/* 4b. Live Supplier Buyback Agreements Banner */}
        {buybacks.length > 0 && (
          <TouchableOpacity
            activeOpacity={0.88}
            accessible
            accessibilityRole="button"
            accessibilityLabel={
              pendingBuybacksCount > 0
                ? `${pendingBuybacksCount} New Buyback Agreement${pendingBuybacksCount > 1 ? 's' : ''} from Supplier`
                : `Buyback Agreements from Supplier, ${buybacks.length} received`
            }
            accessibilityHint="Opens your received supplier buyback agreements summary"
            onPress={() => router.push('/(farmer)/buybacks?tab=agreements')}
            style={[
              styles.buybackBanner,
              isDark && styles.buybackBannerDark,
              pendingBuybacksCount > 0 && styles.buybackBannerPending,
              pendingBuybacksCount > 0 && isDark && styles.buybackBannerPendingDark,
            ]}
          >
            <View
              style={[
                styles.buybackIconCircle,
                isDark && styles.buybackIconCircleDark,
                pendingBuybacksCount > 0 && styles.buybackIconCirclePending,
              ]}
            >
              <MaterialCommunityIcons
                name="handshake-outline"
                size={20}
                color={
                  pendingBuybacksCount > 0
                    ? '#D97706'
                    : isDark
                      ? '#4ADE80'
                      : '#1E4D2B'
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.buybackBannerTitle, isDark && styles.buybackBannerTitleDark]}>
                {pendingBuybacksCount > 0
                  ? `${pendingBuybacksCount} New Buyback Agreement${pendingBuybacksCount > 1 ? 's' : ''} from Supplier`
                  : 'Buyback Agreements from Supplier'}
              </Text>
              <Text style={[styles.buybackBannerSub, isDark && styles.buybackBannerSubDark]}>
                {pendingBuybacksCount > 0
                  ? 'Tap to review terms and accept or reject'
                  : acceptedBuybacksCount > 0
                    ? `${acceptedBuybacksCount} active · ${buybacks.length} received agreement${buybacks.length === 1 ? '' : 's'}`
                    : `${buybacks.length} received agreement${buybacks.length === 1 ? '' : 's'}`}
              </Text>
            </View>
            <Feather
              name="chevron-right"
              size={18}
              color={isDark ? '#9CB3A0' : '#4A634E'}
            />
          </TouchableOpacity>
        )}

        {/* Dashboard shortcuts */}
        <Animated.View
          style={[
            styles.quickFeaturesRow,
            {
              opacity: actionsFade,
              transform: [{ translateY: actionsSlide }],
            },
          ]}
        >
          {mockQuickFeatures.map((item) => {
            const cardScale = new Animated.Value(1);

            const handlePressIn = () => {
              Animated.spring(cardScale, {
                toValue: 0.94,
                useNativeDriver: true,
                speed: 30,
                bounciness: 6,
              }).start();
            };

            const handlePressOut = () => {
              Animated.spring(cardScale, {
                toValue: 1,
                friction: 4,
                useNativeDriver: true,
              }).start();
            };

            const handleCardPress = () => {
              if (item.route) {
                router.push(item.route as any);
              }
            };

            return (
              <Animated.View
                key={item.id}
                style={[
                  styles.featureCardWrapper,
                  { transform: [{ scale: cardScale }] },
                ]}
              >
                <TouchableOpacity
                  style={[styles.featureCard, isDark && styles.featureCardDark, { backgroundColor: isDark ? '#18271C' : item.bgTint }]}
                  activeOpacity={0.88}
                  onPressIn={handlePressIn}
                  onPressOut={handlePressOut}
                  onPress={handleCardPress}
                >
                  <View style={styles.featureTopRow}>
                    <View style={[styles.featureIconBadge, { backgroundColor: item.themeColor }]}>
                      <MaterialCommunityIcons
                        name={item.iconName as any}
                        size={18}
                        color="#FFFFFF"
                      />
                    </View>
                    <View style={[styles.featureArrow, isDark && styles.featureArrowDark]}>
                      <Feather name="arrow-up-right" size={13} color={isDark ? '#4ADE80' : '#2D4D33'} />
                    </View>
                  </View>

                  <View style={styles.featureBottom}>
                    <Text style={[styles.featureTitle, isDark && styles.featureTitleDark]} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View style={styles.subtextRow}>
                      {item.badgeDotColor ? (
                        <View style={[styles.statusDot, { backgroundColor: item.badgeDotColor }]} />
                      ) : null}
                      <Text style={[styles.featureSubtext, isDark && styles.featureSubtextDark]}>{item.subtext}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </Animated.View>
            );
          })}
        </Animated.View>

        {/* 6. Section: "My Fields" */}
        <Animated.View
          style={[
            styles.myFieldsSection,
            {
              opacity: actionsFade,
              transform: [{ translateY: actionsSlide }],
            },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, isDark && styles.sectionTitleDark]}>My Fields</Text>
            <TouchableOpacity
              style={[styles.seeAllBtn, isDark && styles.seeAllBtnDark]}
              activeOpacity={0.7}
              onPress={() => router.push('/(farmer)/crops')}
            >
              <Text style={[styles.seeAllText, isDark && styles.seeAllTextDark]}>See All</Text>
              <Feather name="chevron-right" size={14} color={isDark ? '#4ADE80' : '#5D7A65'} />
            </TouchableOpacity>
          </View>

          {/* Filter Pills: All, Carrots, Vegetable, Fruit */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillsContainer}
            style={styles.filterScrollView}
          >
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.filterPill,
                    isDark && styles.filterPillDark,
                    isActive && (isDark ? styles.filterPillActiveDark : styles.filterPillActive),
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedCategory(cat)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      isDark && styles.filterPillTextDark,
                      isActive && styles.filterPillTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Horizontal Snapping Field Cards List */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalFieldsContainer}
            snapToInterval={230}
            decelerationRate="fast"
          >
            {filteredFields.map((field) => (
              <FieldCard
                key={field.id}
                field={field}
                onPress={() => handleNavigateToJourney(field)}
                onChangePhotoPress={() => handleOpenPhotoModal(field)}
                onBookmarkPress={() => {
                  Alert.alert('Bookmark', `${field.cropName} (${field.plotName}) bookmarked!`);
                }}
              />
            ))}

            {/* "Add Field" Card at end of horizontal row */}
            <TouchableOpacity
              style={[styles.addFieldCard, isDark && styles.addFieldCardDark]}
              activeOpacity={0.8}
              onPress={() => setAddCropModalVisible(true)}
            >
              <View style={[styles.addFieldIconCircle, isDark && styles.addFieldIconCircleDark]}>
                <Feather name="plus" size={24} color={isDark ? '#4ADE80' : '#2D6B3C'} />
              </View>
              <Text style={[styles.addFieldTitle, isDark && styles.addFieldTitleDark]}>Add Field</Text>
              <Text style={[styles.addFieldSubtitle, isDark && styles.addFieldSubtitleDark]}>Register a new crop plot</Text>
            </TouchableOpacity>
          </ScrollView>
        </Animated.View>

        {/* Products from registered crops can be listed directly for buyers */}
        <Animated.View
          style={[
            styles.marketplaceSection,
            {
              opacity: actionsFade,
              transform: [{ translateY: actionsSlide }],
            },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <View style={styles.marketplaceSectionHeading}>
              <Text style={[styles.sectionTitle, isDark && styles.sectionTitleDark]}>
                Sell registered crops
              </Text>
              <Text style={[styles.marketplaceSectionSubtitle, isDark && styles.marketplaceSectionSubtitleDark]}>
                Add your produce to the buyer marketplace.
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Manage marketplace products"
              style={[styles.seeAllBtn, isDark && styles.seeAllBtnDark]}
              activeOpacity={0.7}
              onPress={() => router.push('/marketplace/index')}
            >
              <Text style={[styles.seeAllText, isDark && styles.seeAllTextDark]}>Manage</Text>
              <Feather name="chevron-right" size={14} color={isDark ? '#4ADE80' : '#5D7A65'} />
            </TouchableOpacity>
          </View>

          {registeredCrops.length > 0 ? (
            <View style={styles.marketplaceCropList}>
              {registeredCrops.map((field) => (
                <View
                  key={field.id}
                  style={[styles.marketplaceCropCard, isDark && styles.marketplaceCropCardDark]}
                >
                  <View style={[styles.marketplaceCropIcon, isDark && styles.marketplaceCropIconDark]}>
                    <Feather name="shopping-bag" size={17} color={isDark ? '#4ADE80' : '#2D6B3C'} />
                  </View>
                  <View style={styles.marketplaceCropCopy}>
                    <Text style={[styles.marketplaceCropName, isDark && styles.marketplaceCropNameDark]} numberOfLines={1}>
                      {field.cropName}
                    </Text>
                    <Text style={[styles.marketplaceCropDetail, isDark && styles.marketplaceCropDetailDark]} numberOfLines={1}>
                      {field.plotName || field.name}
                    </Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Add or update ${field.cropName} product listing`}
                    accessibilityHint="Opens the marketplace form with this crop selected"
                    activeOpacity={0.8}
                    onPress={() =>
                      router.push({
                        pathname: '/marketplace/index',
                        params: { harvestId: field.id },
                      })
                    }
                    style={[styles.marketplaceAddButton, isDark && styles.marketplaceAddButtonDark]}
                  >
                    <Feather name="plus" size={15} color="#FFFFFF" />
                    <Text style={styles.marketplaceAddButtonText}>Add product</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : (
            <View style={[styles.marketplaceEmptyCard, isDark && styles.marketplaceCropCardDark]}>
              <Text style={[styles.marketplaceEmptyText, isDark && styles.marketplaceCropDetailDark]}>
                Register a crop first to publish its products for buyers.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push('/(farmer)/crops')}
                style={[styles.marketplaceAddButton, isDark && styles.marketplaceAddButtonDark]}
              >
                <Feather name="plus" size={15} color="#FFFFFF" />
                <Text style={styles.marketplaceAddButtonText}>Register crop</Text>
              </TouchableOpacity>
            </View>
          )}
        </Animated.View>

        {/* 7. Section: "Active journey" */}
        <Animated.View
          style={[
            styles.activeJourneySection,
            {
              opacity: journeyFade,
              transform: [{ translateY: journeySlide }],
            },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.journeySectionTitle, isDark && styles.journeySectionTitleDark]}>Active journey</Text>
            <TouchableOpacity
              style={[styles.seeAllPillBtn, isDark && styles.seeAllPillBtnDark]}
              activeOpacity={0.7}
              onPress={() => router.push('/crops')}
            >
              <Text style={[styles.seeAllPillText, isDark && styles.seeAllPillTextDark]}>See All</Text>
              <Feather name="chevron-right" size={13} color={isDark ? '#4ADE80' : '#5D7A65'} />
            </TouchableOpacity>
          </View>

          {/* Active Journey Horizontal FlatList / Empty state */}
          {activeCrops.length > 0 ? (
            <View>
              <FlatList
                horizontal
                data={activeCrops}
                keyExtractor={(item) => item.id}
                showsHorizontalScrollIndicator={false}
                snapToInterval={activeCrops.length > 1 ? JOURNEY_SNAP_INTERVAL : undefined}
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum={true}
                nestedScrollEnabled={true}
                contentContainerStyle={styles.horizontalJourneyContainer}
                ItemSeparatorComponent={() => <View style={{ width: JOURNEY_CARD_GAP }} />}
                onScroll={(event) => {
                  const offsetX = event.nativeEvent.contentOffset.x;
                  const newIndex = Math.round(offsetX / JOURNEY_SNAP_INTERVAL);
                  if (newIndex >= 0 && newIndex < activeCrops.length && newIndex !== activeJourneyIndex) {
                    setActiveJourneyIndex(newIndex);
                  }
                }}
                scrollEventThrottle={16}
                renderItem={({ item, index }) => (
                  <ActiveJourneyCard
                    crop={item}
                    index={index}
                    cardWidth={JOURNEY_CARD_WIDTH}
                    isSingle={activeCrops.length === 1}
                    onPress={() => handleNavigateToJourney(item)}
                  />
                )}
              />

              {/* Page Indicator Dots (Only visible when more than 1 journey) */}
              {activeCrops.length > 1 && (
                <View style={styles.paginationDotsContainer}>
                  {activeCrops.map((_, dotIdx) => {
                    const isActive = dotIdx === activeJourneyIndex;
                    return (
                      <View
                        key={`journey-dot-${dotIdx}`}
                        style={[
                          styles.paginationDot,
                          isActive ? styles.paginationDotActive : styles.paginationDotInactive,
                        ]}
                      />
                    );
                  })}
                </View>
              )}
            </View>
          ) : (
            <View style={[styles.emptyJourneyCard, isDark && styles.emptyJourneyCardDark]}>
              <View style={[styles.emptyIconCircle, isDark && styles.emptyIconCircleDark]}>
                <Ionicons name="leaf-outline" size={24} color={isDark ? '#4ADE80' : '#52785B'} />
              </View>
              <Text style={[styles.emptyJourneyTitle, isDark && styles.emptyJourneyTitleDark]}>No active crop journeys</Text>
              <Text style={[styles.emptyJourneySub, isDark && styles.emptyJourneySubDark]}>
                Start planting and record evidence to trace your crop growth timeline.
              </Text>
              <TouchableOpacity
                style={styles.emptyJourneyBtn}
                activeOpacity={0.8}
                onPress={() => setAddCropModalVisible(true)}
              >
                <Feather name="plus" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.emptyJourneyBtnText}>Start New Journey</Text>
              </TouchableOpacity>
            </View>
          )}
        </Animated.View>

        {/* 8. Section: "Recent records" */}
        <Animated.View
          style={[
            styles.recentRecordsSection,
            {
              opacity: recordsFade,
              transform: [{ translateY: recordsSlide }],
            },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.recordsSectionTitle, isDark && styles.recordsSectionTitleDark]}>Recent records</Text>
            <TouchableOpacity
              style={[styles.seeAllPillBtn, isDark && styles.seeAllPillBtnDark]}
              activeOpacity={0.7}
              onPress={() => router.push('/crops')}
            >
              <Text style={[styles.seeAllPillText, isDark && styles.seeAllPillTextDark]}>See All</Text>
              <Feather name="chevron-right" size={13} color={isDark ? '#4ADE80' : '#5D7A65'} />
            </TouchableOpacity>
          </View>

          {/* Records mapped vertically */}
          {records.length > 0 ? (
            records.slice(0, 5).map((record) => (
              <RecentRecordCard
                key={record.id}
                record={record}
                onPress={() => {
                  // Navigate to the crop journey containing this record
                  // TODO: When a dedicated immutable record inspection screen is built, link to /(farmer)/records/[id]
                  if (record.cropId) {
                    router.push({
                      pathname: '/harvests/[id]',
                      params: { id: record.cropId },
                    });
                  } else {
                    Alert.alert('Record Details', `${record.recordCode}: ${record.title} (${record.stage})`);
                  }
                }}
                onAddCorrectionPress={() => {
                  // Navigate to add new evidence / correction record
                  // TODO: Pass correction query params to /harvests/new
                  router.push('/harvests/new');
                }}
              />
            ))
          ) : (
            <View style={[styles.emptyJourneyCard, isDark && styles.emptyJourneyCardDark]}>
              <View style={[styles.emptyIconCircle, isDark && styles.emptyIconCircleDark]}>
                <Ionicons name="document-text-outline" size={24} color={isDark ? '#4ADE80' : '#52785B'} />
              </View>
              <Text style={[styles.emptyJourneyTitle, isDark && styles.emptyJourneyTitleDark]}>No recent records</Text>
              <Text style={[styles.emptyJourneySub, isDark && styles.emptyJourneySubDark]}>
                Logged farming operations and evidence will appear here.
              </Text>
            </View>
          )}
        </Animated.View>

        {/* 9. Section: "Upcoming" */}
        <Animated.View
          style={[
            styles.upcomingSection,
            {
              opacity: upcomingFade,
              transform: [{ translateY: upcomingSlide }],
            },
          ]}
        >
          <Text style={[styles.upcomingSectionTitle, isDark && styles.upcomingSectionTitleDark]}>Upcoming</Text>

          {/* Upcoming stacked card */}
          {upcomingTasks.length > 0 ? (
            <UpcomingCard
              items={upcomingTasks}
              onItemPress={(item) => {
                if (item.route) {
                  router.push(item.route as any);
                } else if (item.cropId) {
                  router.push({
                    pathname: '/harvests/[id]',
                    params: { id: item.cropId },
                  });
                }
              }}
            />
          ) : (
            <View style={[styles.emptyJourneyCard, isDark && styles.emptyJourneyCardDark]}>
              <View style={[styles.emptyIconCircle, isDark && styles.emptyIconCircleDark]}>
                <Ionicons name="time-outline" size={24} color={isDark ? '#4ADE80' : '#52785B'} />
              </View>
              <Text style={[styles.emptyJourneyTitle, isDark && styles.emptyJourneyTitleDark]}>No upcoming tasks</Text>
              <Text style={[styles.emptyJourneySub, isDark && styles.emptyJourneySubDark]}>
                Projected crop stage changes and harvest dates will appear here.
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Extra Bottom Spacer for floating bottom tab bar */}
        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Photo Change Options Modal */}
      <PhotoOptionsModal
        visible={photoModalVisible}
        fieldName={selectedFieldForPhoto?.plotName || selectedFieldForPhoto?.cropName || 'Field'}
        hasPhoto={!!selectedFieldForPhoto?.imageUrl}
        onClose={() => setPhotoModalVisible(false)}
        onTakePhoto={handleTakePhoto}
        onChooseFromGallery={handleChooseFromGallery}
        onRemovePhoto={handleRemovePhoto}
      />

      {/* Add New Crop Modal */}
      <AddNewCropModal
        visible={addCropModalVisible}
        onClose={() => setAddCropModalVisible(false)}
        onCreateCrop={handleCreateCrop}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F4EFE6', // Warm earthy parchment tone matching screenshot
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 90,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingTop: 4,
  },
  headerLeft: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarBorder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#2D6B3C',
    padding: 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  greetingTextGroup: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  welcomeSub: {
    fontSize: 12,
    color: '#657E6B',
    fontWeight: '500',
    marginBottom: 2,
  },
  farmerName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#15321B',
    fontFamily: 'Georgia',
    letterSpacing: -0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  circleIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
    position: 'relative',
  },
  notificationButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  notifDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#E86629',
  },
  weatherCardWrapper: {
    marginBottom: 14,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 16,
    paddingHorizontal: 8,
    alignItems: 'center', // Center justify contents horizontally
    justifyContent: 'center', // Center justify contents vertically
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
    borderWidth: 1.2,
    borderColor: '#E8E5DC',
  },
  statNumber: {
    fontSize: 28,
    fontWeight: '800',
    fontFamily: 'Georgia',
    textAlign: 'center',
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 11.5,
    color: '#3D5943', // Darker, crisper green-slate text for high contrast and readability
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 15,
  },
  addRecordWrapper: {
    marginBottom: 14,
  },
  addRecordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1C3A24', // Deep green pill card
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  cameraIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#A6CFA8', // Mint icon badge
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  addRecordTextGroup: {
    flex: 1,
  },
  addRecordTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
  },
  addRecordSubtitle: {
    color: '#9EBEA3',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  diagonalArrowCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  quickFeaturesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
    alignItems: 'stretch',
  },
  featureCardWrapper: {
    flexBasis: '46%',
    flexGrow: 1,
  },
  featureCard: {
    flex: 1,
    minHeight: 126,
    borderRadius: 22,
    padding: 12,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 3,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.7)',
  },
  featureTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  featureIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  featureArrow: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  featureBottom: {
    justifyContent: 'flex-end',
  },
  featureTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#16311D',
    marginBottom: 2,
    height: 32, // Accommodates both 1-line and 2-line labels identically
    lineHeight: 15,
  },
  subtextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  featureSubtext: {
    fontSize: 10,
    color: '#657E6B',
    fontWeight: '500',
  },
  myFieldsSection: {
    marginBottom: 16,
  },
  marketplaceSection: {
    marginBottom: 20,
  },
  marketplaceSectionHeading: {
    flex: 1,
  },
  marketplaceSectionSubtitle: {
    color: '#657E6B',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  marketplaceCropList: {
    gap: 10,
  },
  marketplaceCropCard: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E8E5DC',
  },
  marketplaceCropIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EBF4ED',
  },
  marketplaceCropCopy: {
    flex: 1,
    minWidth: 0,
  },
  marketplaceCropName: {
    color: '#16351E',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  marketplaceCropDetail: {
    color: '#657E6B',
    fontSize: 11,
  },
  marketplaceAddButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#265934',
  },
  marketplaceAddButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  marketplaceEmptyCard: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E8E5DC',
  },
  marketplaceEmptyText: {
    flex: 1,
    color: '#657E6B',
    fontSize: 12,
    lineHeight: 17,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#16351E',
    fontFamily: 'Georgia',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 3,
    borderWidth: 1,
    borderColor: '#ECEAE2',
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5D7A65',
  },
  filterScrollView: {
    marginBottom: 14,
  },
  filterPillsContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 10,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8E5DC',
  },
  filterPillActive: {
    backgroundColor: '#1E3C25',
    borderColor: '#1E3C25',
  },
  filterPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#556D59',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  horizontalFieldsContainer: {
    paddingRight: 10,
    paddingBottom: 6,
    alignItems: 'center',
  },
  addFieldCard: {
    width: 170,
    height: 236,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#C8D6C9',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(235, 244, 237, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    marginRight: 10,
  },
  addFieldIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  addFieldTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#16351E',
    marginBottom: 4,
    textAlign: 'center',
  },
  addFieldSubtitle: {
    fontSize: 11,
    color: '#657E6B',
    textAlign: 'center',
    lineHeight: 15,
  },
  bottomSpacer: {
    height: 35,
  },
  activeJourneySection: {
    marginTop: 26,
    marginBottom: 8,
  },
  journeySectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0D3E53', // Deep blue-teal title color matching screenshot
    letterSpacing: -0.2,
  },
  seeAllPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#C8CEBF',
    gap: 4,
  },
  seeAllPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#556658',
  },
  horizontalJourneyContainer: {
    paddingBottom: 4,
    alignItems: 'stretch',
  },
  paginationDotsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 4,
    gap: 6,
  },
  paginationDot: {
    height: 6,
    borderRadius: 3,
  },
  paginationDotActive: {
    width: 22,
    backgroundColor: '#2D6B3C', // Accent green matching theme
  },
  paginationDotInactive: {
    width: 6,
    backgroundColor: '#D1D9D3',
  },
  emptyJourneyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECEAE2',
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EBF4ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyJourneyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1A3822',
    marginBottom: 6,
  },
  emptyJourneySub: {
    fontSize: 13,
    color: '#6E8174',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  emptyJourneyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#265934',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  emptyJourneyBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  recentRecordsSection: {
    marginTop: 24,
    marginBottom: 6,
  },
  recordsSectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0D3E53', // Deep blue-teal title color matching screenshot
    letterSpacing: -0.2,
  },
  upcomingSection: {
    marginTop: 20,
    marginBottom: 8,
  },
  upcomingSectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0D3E53',
    letterSpacing: -0.2,
    marginBottom: 12,
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  welcomeSubDark: {
    color: '#9CB3A0',
  },
  farmerNameDark: {
    color: '#F0F5F1',
  },
  circleIconBtnDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
    borderWidth: 1,
  },
  statCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
    shadowColor: '#000',
    shadowOpacity: 0.3,
  },
  statLabelDark: {
    color: '#9CB3A0',
  },
  featureCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
  },
  featureArrowDark: {
    backgroundColor: '#233827',
    borderColor: '#283D2C',
  },
  featureTitleDark: {
    color: '#F0F5F1',
  },
  featureSubtextDark: {
    color: '#9CB3A0',
  },
  sectionTitleDark: {
    color: '#F0F5F1',
  },
  marketplaceSectionSubtitleDark: {
    color: '#9CB3A0',
  },
  marketplaceCropCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
  },
  marketplaceCropIconDark: {
    backgroundColor: '#233827',
  },
  marketplaceCropNameDark: {
    color: '#F0F5F1',
  },
  marketplaceCropDetailDark: {
    color: '#9CB3A0',
  },
  marketplaceAddButtonDark: {
    backgroundColor: '#26542D',
  },
  seeAllBtnDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
  },
  seeAllTextDark: {
    color: '#4ADE80',
  },
  seeAllPillBtnDark: {
    borderColor: '#283D2C',
    backgroundColor: '#18271C',
  },
  seeAllPillTextDark: {
    color: '#4ADE80',
  },
  filterPillDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
  },
  filterPillActiveDark: {
    backgroundColor: '#26542D',
    borderColor: '#26542D',
  },
  filterPillTextDark: {
    color: '#9CB3A0',
  },
  addFieldCardDark: {
    backgroundColor: 'rgba(24, 39, 28, 0.45)',
    borderColor: '#283D2C',
  },
  addFieldIconCircleDark: {
    backgroundColor: '#18271C',
  },
  addFieldTitleDark: {
    color: '#F0F5F1',
  },
  addFieldSubtitleDark: {
    color: '#9CB3A0',
  },
  journeySectionTitleDark: {
    color: '#F0F5F1',
  },
  recordsSectionTitleDark: {
    color: '#F0F5F1',
  },
  upcomingSectionTitleDark: {
    color: '#F0F5F1',
  },
  emptyJourneyCardDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
    borderWidth: 1,
  },
  emptyIconCircleDark: {
    backgroundColor: '#233827',
  },
  emptyJourneyTitleDark: {
    color: '#F0F5F1',
  },
  emptyJourneySubDark: {
    color: '#9CB3A0',
  },
  buybackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5DFD2',
  },
  buybackBannerDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
  },
  buybackBannerPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  buybackBannerPendingDark: {
    backgroundColor: '#292211',
    borderColor: '#5C4414',
  },
  buybackIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EAF4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buybackIconCircleDark: {
    backgroundColor: '#223626',
  },
  buybackIconCirclePending: {
    backgroundColor: '#FEF3C7',
  },
  buybackBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#16351E',
  },
  buybackBannerTitleDark: {
    color: '#F0F5F1',
  },
  buybackBannerSub: {
    fontSize: 12,
    color: '#5B6F5F',
    marginTop: 1,
  },
  buybackBannerSubDark: {
    color: '#A5BBA8',
  },
});
