import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuybackProgram, contractsService } from '../../../src/services/contracts.service';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';
import {
  BUYBACK_CROP_CATEGORIES,
  BuybackCropCategory,
  getBuybackProgramImageSource,
  inferCropCategory,
  resolveProgramCoverData,
} from '../../../src/utils/buybackCoverImages';

const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

const INPUT_OPTIONS = [
  'Seeds',
  'Fertilizer',
  'Pesticides',
  'Fungicide',
  'Compost',
];

export default function CreateBuybackProgramScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const userId = user?.id;
  const navigation = useNavigation<any>();
  const { programId } = useLocalSearchParams<{ programId?: string }>();

  const [editingProgram, setEditingProgram] = useState<BuybackProgram | null>(null);
  const [isLoadingProgram, setIsLoadingProgram] = useState(false);

  const [targetCrop, setTargetCrop] = useState('');
  const [cropCategory, setCropCategory] = useState<BuybackCropCategory>('vegetables');
  const [hasManualCategory, setHasManualCategory] = useState(false);
  const [selectedInputs, setSelectedInputs] = useState<string[]>(['Seeds']);
  const [guaranteedPrice, setGuaranteedPrice] = useState('');
  const [farmerSlots, setFarmerSlots] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolvedCover = useMemo(
    () => resolveProgramCoverData(targetCrop, cropCategory),
    [targetCrop, cropCategory]
  );

  const coverPreviewSource = useMemo(
    () =>
      getBuybackProgramImageSource({
        cropName: targetCrop,
        coverImageKey: resolvedCover.coverImageKey,
        coverImageUrl: resolvedCover.coverImageUrl,
      }),
    [targetCrop, resolvedCover]
  );

  const navigateBackToPrograms = useCallback(() => {
    try {
      navigation.navigate('buyback/index');
    } catch {
      router.replace('/buyback' as any);
    }
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      if (!programId) {
        setEditingProgram(null);
        setIsLoadingProgram(false);
        setTargetCrop('');
        setCropCategory('vegetables');
        setHasManualCategory(false);
        setSelectedInputs(['Seeds']);
        setGuaranteedPrice('');
        setFarmerSlots('');
        return () => {
          active = false;
        };
      }

      if (!userId) {
        return () => {
          active = false;
        };
      }

      setIsLoadingProgram(true);
      contractsService
        .getSupplierPrograms(userId)
        .then((list) => {
          if (!active) return;
          const found = list.find((p) => p.id === programId) || null;
          setEditingProgram(found);
          if (found) {
            setTargetCrop(found.cropName);
            setCropCategory(inferCropCategory(found.cropName, found.coverImageKey));
            setHasManualCategory(false);
            setSelectedInputs(
              found.includedInputs.length > 0 ? found.includedInputs : ['Seeds']
            );
            setGuaranteedPrice(String(found.buybackPrice));
            setFarmerSlots(String(found.maxFarmers));
          }
        })
        .catch((err) => {
          console.warn('[CreateBuyback] Failed to load program for editing:', err);
        })
        .finally(() => {
          if (active) setIsLoadingProgram(false);
        });

      return () => {
        active = false;
      };
    }, [programId, userId])
  );

  const handleTargetCropChange = (value: string) => {
    setTargetCrop(value);
    if (!hasManualCategory) {
      setCropCategory(inferCropCategory(value));
    }
  };

  const handleSelectCategory = (category: BuybackCropCategory) => {
    setCropCategory(category);
    setHasManualCategory(true);
  };

  const toggleInputOption = (label: string) => {
    setSelectedInputs((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handlePublishOrUpdate = async (overrideStatus?: 'active' | 'draft') => {
    const crop = targetCrop.trim();
    if (!crop) {
      Alert.alert('Missing Target Crop', 'Please enter the target crop name (e.g. Tomato F1).');
      return;
    }

    const price = parseFloat(guaranteedPrice);
    if (isNaN(price) || price <= 0) {
      Alert.alert(
        'Invalid Guaranteed Price',
        'Please enter a valid buy-back price per kg.'
      );
      return;
    }

    const slots = parseInt(farmerSlots, 10);
    if (isNaN(slots) || slots <= 0) {
      Alert.alert(
        'Invalid Farmer Slots',
        'Please enter the maximum number of farmer slots (e.g. 20).'
      );
      return;
    }

    if (!userId) {
      Alert.alert('Session Required', 'Please sign in as a supplier to continue.');
      return;
    }

    setIsSubmitting(true);
    try {
      const inputsList = selectedInputs.length > 0 ? selectedInputs : ['Seeds'];
      const coverData = resolveProgramCoverData(crop, cropCategory);

      if (editingProgram) {
        const res = await contractsService.updateBuybackProgram(editingProgram.id, userId, {
          cropName: crop,
          buybackPrice: price,
          maxFarmers: slots,
          enrolledFarmers: Math.min(slots, editingProgram.enrolledFarmers || 0),
          expectedVolumeKg: editingProgram.expectedVolumeKg || slots * 50,
          includedInputs: inputsList,
          coverImageKey: coverData.coverImageKey,
          coverImageUrl: coverData.coverImageUrl,
          status:
            overrideStatus ||
            (editingProgram.status === 'draft' ? 'active' : editingProgram.status),
        });

        if (res.success) {
          navigateBackToPrograms();
        } else {
          Alert.alert('Update Failed', res.error || 'Could not update buy-back program.');
        }
      } else {
        const res = await contractsService.createBuybackProgram({
          supplierId: userId,
          cropName: crop,
          buybackPrice: price,
          unit: 'kg',
          expectedVolumeKg: slots * 50,
          maxFarmers: slots,
          enrolledFarmers: 0,
          includedInputs: inputsList,
          coverImageKey: coverData.coverImageKey,
          coverImageUrl: coverData.coverImageUrl,
          status: 'active',
        });

        if (res.success) {
          navigateBackToPrograms();
        } else {
          Alert.alert('Publish Failed', res.error || 'Could not publish buy-back program.');
        }
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteProgram = () => {
    if (!editingProgram || !userId) return;
    Alert.alert(
      'Delete Program',
      `Remove ${editingProgram.cropName} (${editingProgram.programCode}) from your Buy-Back Programs?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setIsSubmitting(true);
            try {
              const res = await contractsService.deleteBuybackProgram(
                editingProgram.id,
                userId
              );
              if (res.success) {
                navigateBackToPrograms();
              } else {
                Alert.alert('Error', res.error || 'Could not delete program.');
              }
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── 1. Top Header ───────────────────────────────────── */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={navigateBackToPrograms}
              accessibilityLabel="Back to Buy-Back Programs"
              style={[styles.circleBackBtn, isDark && styles.circleBackBtnDark]}
            >
              <MaterialCommunityIcons
                name="chevron-left"
                size={22}
                color={isDark ? '#E8F3EA' : '#243628'}
              />
            </TouchableOpacity>

            <View style={styles.headerTitleBlock}>
              <Text style={[styles.eyebrowText, isDark && styles.eyebrowTextDark]}>
                {editingProgram ? `Editing ${editingProgram.programCode}` : 'New contract'}
              </Text>
              <Text style={[styles.screenTitle, isDark && styles.screenTitleDark]}>
                {editingProgram ? 'Edit Buy-Back' : 'Create Buy-Back'}
              </Text>
            </View>
          </View>

          {/* ── 2. Dark Forest Green Promise Flow Banner ────────── */}
          <View style={styles.heroCard}>
            <View style={styles.heroDecorCircle} pointerEvents="none" />

            <Text style={styles.heroHeadline}>
              Offer inputs today,{' '}
              <Text style={styles.heroHeadlineItalic}>
                guarantee the{'\n'}harvest
              </Text>{' '}
              tomorrow.
            </Text>

            <View style={styles.flowRow}>
              <View style={styles.flowStep}>
                <View style={styles.flowIconCircle}>
                  <MaterialCommunityIcons
                    name="package-variant"
                    size={18}
                    color="rgba(255,255,255,0.86)"
                  />
                </View>
                <Text style={styles.flowStepLabel}>Supply inputs</Text>
              </View>

              <View style={styles.flowDottedConnector} />

              <View style={styles.flowStep}>
                <View style={styles.flowIconCircle}>
                  <MaterialCommunityIcons
                    name="sprout-outline"
                    size={18}
                    color="rgba(255,255,255,0.86)"
                  />
                </View>
                <Text style={styles.flowStepLabel}>Farmer grows</Text>
              </View>

              <View style={styles.flowDottedConnector} />

              <View style={styles.flowStep}>
                <View style={styles.flowIconCircle}>
                  <MaterialCommunityIcons
                    name="basket-outline"
                    size={18}
                    color="rgba(255,255,255,0.86)"
                  />
                </View>
                <Text style={styles.flowStepLabel}>You buy back</Text>
              </View>
            </View>
          </View>

          {isLoadingProgram ? (
            <View style={styles.loadingState}>
              <ActivityIndicator color={isDark ? '#4ADE80' : '#1E462C'} size="large" />
            </View>
          ) : (
            <>
              {/* ── 3. Main Form Card ───────────────────────────────── */}
              <View style={[styles.formCard, isDark && styles.formCardDark]}>
                {/* Target crop */}
                <Text style={[styles.fieldLabel, isDark && styles.fieldLabelDark]}>
                  Target crop
                </Text>
                <TextInput
                  style={[styles.inputBox, isDark && styles.inputBoxDark]}
                  placeholder="e.g. Tomato F1"
                  placeholderTextColor={isDark ? '#7B947F' : '#8C897E'}
                  value={targetCrop}
                  onChangeText={handleTargetCropChange}
                  returnKeyType="next"
                />

                {/* Crop category + automatic card cover preview */}
                <Text
                  style={[
                    styles.fieldLabel,
                    styles.fieldSpacing,
                    isDark && styles.fieldLabelDark,
                  ]}
                >
                  Crop category
                </Text>
                <View style={styles.chipsWrap}>
                  {BUYBACK_CROP_CATEGORIES.map((cat) => {
                    const isSelected = cropCategory === cat.key;
                    return (
                      <TouchableOpacity
                        key={cat.key}
                        activeOpacity={0.82}
                        onPress={() => handleSelectCategory(cat.key)}
                        style={[
                          styles.inputChip,
                          isDark && styles.inputChipDark,
                          isSelected && styles.inputChipSelected,
                          isSelected && isDark && styles.inputChipSelectedDark,
                        ]}
                      >
                        <Text
                          style={[
                            styles.inputChipText,
                            isDark && styles.inputChipTextDark,
                            isSelected && styles.inputChipTextSelected,
                          ]}
                        >
                          {cat.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.coverPreviewWrap}>
                  <ImageBackground
                    source={coverPreviewSource}
                    style={styles.coverPreviewBanner}
                    resizeMode="cover"
                  >
                    <LinearGradient
                      colors={['rgba(10, 22, 13, 0.22)', 'rgba(8, 22, 12, 0.82)']}
                      style={styles.coverPreviewGradient}
                    >
                      <View style={styles.coverPreviewBadge}>
                        <Text style={styles.coverPreviewBadgeText}>Card Cover Preview</Text>
                      </View>
                      <Text style={styles.coverPreviewTitle} numberOfLines={1}>
                        {targetCrop.trim() || `${BUYBACK_CROP_CATEGORIES.find((c) => c.key === cropCategory)?.label || 'Crop'} Program`}
                      </Text>
                    </LinearGradient>
                  </ImageBackground>
                </View>

                {/* Inputs supplied */}
                <Text
                  style={[
                    styles.fieldLabel,
                    styles.fieldSpacing,
                    isDark && styles.fieldLabelDark,
                  ]}
                >
                  Inputs supplied
                </Text>
                <View style={styles.chipsWrap}>
                  {INPUT_OPTIONS.map((option) => {
                    const isSelected = selectedInputs.includes(option);
                    return (
                      <TouchableOpacity
                        key={option}
                        activeOpacity={0.82}
                        onPress={() => toggleInputOption(option)}
                        style={[
                          styles.inputChip,
                          isDark && styles.inputChipDark,
                          isSelected && styles.inputChipSelected,
                          isSelected && isDark && styles.inputChipSelectedDark,
                        ]}
                      >
                        <Text
                          style={[
                            styles.inputChipText,
                            isDark && styles.inputChipTextDark,
                            isSelected && styles.inputChipTextSelected,
                          ]}
                        >
                          {option}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Guaranteed price */}
                <Text
                  style={[
                    styles.fieldLabel,
                    styles.fieldSpacing,
                    isDark && styles.fieldLabelDark,
                  ]}
                >
                  Guaranteed price
                </Text>
                <View style={[styles.priceInputWrap, isDark && styles.inputBoxDark]}>
                  <TextInput
                    style={[styles.priceInputField, isDark && styles.priceInputFieldDark]}
                    placeholder="0.00"
                    placeholderTextColor={isDark ? '#7B947F' : '#7E7D73'}
                    keyboardType="decimal-pad"
                    value={guaranteedPrice}
                    onChangeText={setGuaranteedPrice}
                  />
                  <Text
                    style={[styles.priceUnitSuffix, isDark && styles.priceUnitSuffixDark]}
                  >
                    /kg
                  </Text>
                </View>

                {/* Farmer slots */}
                <Text
                  style={[
                    styles.fieldLabel,
                    styles.fieldSpacing,
                    isDark && styles.fieldLabelDark,
                  ]}
                >
                  Farmer slots
                </Text>
                <TextInput
                  style={[styles.inputBox, isDark && styles.inputBoxDark]}
                  placeholder="e.g. 20"
                  placeholderTextColor={isDark ? '#7B947F' : '#8C897E'}
                  keyboardType="number-pad"
                  value={farmerSlots}
                  onChangeText={setFarmerSlots}
                />
              </View>

              {/* ── 4. Publish / Save CTA ───────────────────────────── */}
              <TouchableOpacity
                activeOpacity={0.88}
                disabled={isSubmitting}
                onPress={() => void handlePublishOrUpdate()}
                style={[
                  styles.publishBtn,
                  isDark && styles.publishBtnDark,
                  isSubmitting && { opacity: 0.7 },
                ]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <MaterialCommunityIcons
                      name="shield-check-outline"
                      size={19}
                      color="#FFFFFF"
                    />
                    <Text style={styles.publishBtnText}>
                      {editingProgram
                        ? editingProgram.status === 'draft'
                          ? 'Publish Program'
                          : 'Save Changes'
                        : 'Publish Program'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {editingProgram && (
                <View style={styles.editSecondaryActions}>
                  {editingProgram.status === 'active' && (
                    <TouchableOpacity
                      disabled={isSubmitting}
                      onPress={() => void handlePublishOrUpdate('draft')}
                      style={styles.secondaryLinkBtn}
                    >
                      <Text
                        style={[
                          styles.secondaryLinkText,
                          isDark && styles.secondaryLinkTextDark,
                        ]}
                      >
                        Move to Draft
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    disabled={isSubmitting}
                    onPress={handleDeleteProgram}
                    style={styles.secondaryLinkBtn}
                  >
                    <Text style={styles.deleteLinkText}>Delete Program</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingBottom: 118,
  },

  // ── Header ───────────────────────────────────────────────────────
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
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
  eyebrowText: {
    fontSize: 12.5,
    color: '#6B776D',
    fontWeight: '500',
    marginBottom: 1,
  },
  eyebrowTextDark: {
    color: '#9CB39F',
  },
  screenTitle: {
    fontSize: 24,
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
    backgroundColor: '#1F4229',
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 18,
    marginBottom: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0E2414',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  heroDecorCircle: {
    position: 'absolute',
    right: -34,
    top: -40,
    width: 148,
    height: 148,
    borderRadius: 74,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  heroHeadline: {
    fontSize: 20.5,
    lineHeight: 27,
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
    fontWeight: '500',
    marginBottom: 20,
  },
  heroHeadlineItalic: {
    fontStyle: 'italic',
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flowStep: {
    alignItems: 'center',
    width: 82,
  },
  flowIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  flowStepLabel: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.80)',
    fontWeight: '500',
    textAlign: 'center',
  },
  flowDottedConnector: {
    flex: 1,
    height: 1,
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.25)',
    marginBottom: 22,
    marginHorizontal: 2,
  },

  loadingState: {
    paddingVertical: 50,
    alignItems: 'center',
  },

  // ── Form Card ────────────────────────────────────────────────────
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    shadowColor: '#1B2D1F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  formCardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#3B5C3E',
    marginBottom: 8,
  },
  fieldLabelDark: {
    color: '#A7CBA9',
  },
  fieldSpacing: {
    marginTop: 18,
  },
  inputBox: {
    backgroundColor: '#F3F1EA',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E1D6',
    paddingHorizontal: 14,
    height: 48,
    fontSize: 14.5,
    color: '#1C3122',
  },
  inputBoxDark: {
    backgroundColor: '#203224',
    borderColor: '#314D37',
    color: '#F0F5F1',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  inputChip: {
    backgroundColor: '#F0EDE4',
    borderWidth: 1,
    borderColor: '#DFDAD0',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  inputChipDark: {
    backgroundColor: '#203224',
    borderColor: '#324E38',
  },
  inputChipSelected: {
    backgroundColor: '#4D7034',
    borderColor: '#4D7034',
  },
  inputChipSelectedDark: {
    backgroundColor: '#3D7A47',
    borderColor: '#3D7A47',
  },
  inputChipText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#324835',
  },
  inputChipTextDark: {
    color: '#BDD4BF',
  },
  inputChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  priceInputWrap: {
    backgroundColor: '#F3F1EA',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E1D6',
    paddingHorizontal: 16,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
  },
  priceInputField: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontFamily: SERIF_FONT,
    color: '#1C3122',
    paddingLeft: 24,
  },
  priceInputFieldDark: {
    color: '#F0F5F1',
  },
  priceUnitSuffix: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6C7A6E',
  },
  priceUnitSuffixDark: {
    color: '#9CB39F',
  },

  // ── CTA Button ───────────────────────────────────────────────────
  publishBtn: {
    height: 54,
    borderRadius: 27,
    backgroundColor: '#1E3C26',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0E2414',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
  publishBtnDark: {
    backgroundColor: '#2B613A',
  },
  publishBtnText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  editSecondaryActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginTop: 14,
  },
  secondaryLinkBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  secondaryLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#4B634E',
  },
  secondaryLinkTextDark: {
    color: '#9CB39F',
  },
  deleteLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#C2410C',
  },
  coverPreviewWrap: {
    marginTop: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E1D6',
  },
  coverPreviewBanner: {
    height: 82,
    width: '100%',
  },
  coverPreviewGradient: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  coverPreviewBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(247, 245, 240, 0.9)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  coverPreviewBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#1F3424',
  },
  coverPreviewTitle: {
    fontSize: 16.5,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: SERIF_FONT,
  },
});
