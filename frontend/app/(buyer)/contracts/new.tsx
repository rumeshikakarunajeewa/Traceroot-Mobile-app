import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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

import { DeadlineCalendarPicker } from '../../../src/components/supplier/DeadlineCalendarPicker';
import { contractsService, FarmerOption } from '../../../src/services/contracts.service';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';

type Field = 'farmerId' | 'cropName' | 'quantity' | 'price' | 'deadline' | 'notes';
type Errors = Partial<Record<Field, string>>;

const UNITS = ['kg', 'piece', 'bunch', 'box'] as const;
type Unit = (typeof UNITS)[number];

const CROP_REGEX = /^[A-Za-z][A-Za-z0-9\s\-().]{1,59}$/;
const DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;
const SERIF_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function isTodayOrLater(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  return d.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export default function BuyerNewAgreementScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const buyerId = user?.id;
  const params = useLocalSearchParams<{
    farmerId?: string;
    cropName?: string;
    price?: string;
    unit?: string;
  }>();

  const [farmers, setFarmers] = useState<FarmerOption[]>([]);
  const [farmersLoading, setFarmersLoading] = useState(true);
  const [farmerQuery, setFarmerQuery] = useState('');
  const [farmerId, setFarmerId] = useState(params.farmerId ?? '');
  const [cropSuggestions, setCropSuggestions] = useState<string[]>([]);

  const [cropName, setCropName] = useState(params.cropName ?? '');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit>(
    (UNITS as readonly string[]).includes(params.unit ?? '') ? (params.unit as Unit) : 'kg'
  );
  const [price, setPrice] = useState(params.price ? sanitizeDecimal(params.price) : '');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    contractsService
      .getAvailableFarmers()
      .then((rows) => {
        if (active) setFarmers(rows);
      })
      .catch((err) => console.warn('[BuyerNewAgreement] Could not load farmers:', err))
      .finally(() => {
        if (active) setFarmersLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Suggest the selected farmer's own crops
  useEffect(() => {
    let active = true;
    if (!farmerId) return;
    contractsService.getFarmerCropNames(farmerId).then((names) => {
      if (active) setCropSuggestions(names);
    });
    return () => {
      active = false;
    };
  }, [farmerId]);

  const selectedFarmer = useMemo(() => farmers.find((f) => f.id === farmerId), [farmers, farmerId]);

  const filteredFarmers = useMemo(() => {
    const q = farmerQuery.trim().toLowerCase();
    const list = q
      ? farmers.filter(
          (f) =>
            f.fullName.toLowerCase().includes(q) ||
            f.farmName?.toLowerCase().includes(q) ||
            f.district?.toLowerCase().includes(q)
        )
      : farmers;
    return list.slice(0, 25);
  }, [farmers, farmerQuery]);

  const total =
    DECIMAL_REGEX.test(quantity) && DECIMAL_REGEX.test(price) ? Number(quantity) * Number(price) : 0;

  const clearError = (field: Field) =>
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const validate = (): Errors => {
    const e: Errors = {};
    if (!selectedFarmer) e.farmerId = 'Select the farmer you want to buy from.';
    if (!CROP_REGEX.test(cropName.trim())) {
      e.cropName = 'Enter a crop name (2-60 characters, starting with a letter).';
    }
    if (!DECIMAL_REGEX.test(quantity) || Number(quantity) <= 0 || Number(quantity) > 100000) {
      e.quantity = 'Quantity must be between 0.01 and 100,000.';
    }
    if (!DECIMAL_REGEX.test(price) || Number(price) <= 0 || Number(price) > 1000000) {
      e.price = 'Price must be between 0.01 and 1,000,000 LKR.';
    }
    if (!deadline) e.deadline = 'Pick the date you need the produce delivered by.';
    else if (!isTodayOrLater(deadline)) e.deadline = 'The delivery date cannot be in the past.';
    if (notes.length > 400) e.notes = 'Keep notes under 400 characters.';
    return e;
  };

  const handleSubmit = async () => {
    if (!buyerId) {
      Alert.alert('Sign in required', 'Please sign in as a buyer to create agreements.');
      return;
    }
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setIsSubmitting(true);
    try {
      const res = await contractsService.createBuybackAgreement({
        supplierId: buyerId,
        farmerId,
        cropName: cropName.trim(),
        targetQuantity: Number(quantity),
        unit,
        agreedPrice: Number(price),
        deadline,
        notes: notes.trim() || undefined,
      });
      if (!res.success || !res.agreement) {
        Alert.alert('Could not send agreement', res.error || 'Please try again.');
        return;
      }
      const agreement = res.agreement;
      Alert.alert(
        'Agreement sent',
        `${agreement.agreementCode} was sent to ${selectedFarmer?.fullName}. It becomes active when they accept.`,
        [
          {
            text: 'View agreement',
            onPress: () =>
              router.replace({
                pathname: '/(buyer)/contracts/[id]' as any,
                params: { id: agreement.id },
              }),
          },
        ]
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace('/(buyer)/contracts' as any);

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={[styles.backBtn, isDark && styles.cardDark]} accessibilityLabel="Go back">
          <Feather name="arrow-left" size={20} color={isDark ? '#F0F5F1' : '#162C1A'} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, isDark && styles.textDark]}>New Agreement</Text>
          <Text style={[styles.subtitle, isDark && styles.mutedDark]}>
            Agree a price and quantity with a farmer in advance
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* 1. Farmer */}
          <Text style={[styles.step, isDark && styles.mutedDark]}>1 · Farmer</Text>
          {selectedFarmer ? (
            <View style={[styles.card, styles.selectedFarmer, isDark && styles.cardDark]}>
              {selectedFarmer.avatarUrl ? (
                <Image source={{ uri: selectedFarmer.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>{initials(selectedFarmer.fullName)}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.farmerName, isDark && styles.textDark]}>{selectedFarmer.fullName}</Text>
                <Text style={[styles.farmerMeta, isDark && styles.mutedDark]}>
                  {[selectedFarmer.farmName, selectedFarmer.district].filter(Boolean).join(' · ') || 'Farmer'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setFarmerId('');
                  setCropSuggestions([]);
                }}
              >
                <Text style={styles.changeLink}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.card, isDark && styles.cardDark]}>
              <View style={[styles.searchBox, isDark && styles.inputDark]}>
                <Feather name="search" size={16} color="#8A9E8D" />
                <TextInput
                  value={farmerQuery}
                  onChangeText={setFarmerQuery}
                  placeholder="Search by name, farm or district"
                  placeholderTextColor="#9AA89C"
                  style={[styles.searchInput, isDark && styles.textDark]}
                />
              </View>
              {farmersLoading ? (
                <ActivityIndicator style={{ marginVertical: 16 }} color={isDark ? '#4ADE80' : '#1E462C'} />
              ) : filteredFarmers.length === 0 ? (
                <Text style={[styles.emptyText, isDark && styles.mutedDark]}>No farmers match your search.</Text>
              ) : (
                filteredFarmers.map((f, i) => (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => {
                      setFarmerId(f.id);
                      clearError('farmerId');
                    }}
                    style={[styles.farmerRow, i > 0 && styles.rowDivider, isDark && styles.rowDividerDark]}
                  >
                    {f.avatarUrl ? (
                      <Image source={{ uri: f.avatarUrl }} style={styles.avatarSm} />
                    ) : (
                      <View style={[styles.avatarSm, styles.avatarFallback]}>
                        <Text style={styles.avatarTextSm}>{initials(f.fullName)}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.farmerNameSm, isDark && styles.textDark]} numberOfLines={1}>
                        {f.fullName}
                      </Text>
                      <Text style={[styles.farmerMeta, isDark && styles.mutedDark]} numberOfLines={1}>
                        {[f.farmName, f.district].filter(Boolean).join(' · ') || 'Farmer'}
                      </Text>
                    </View>
                    <Feather name="chevron-right" size={16} color="#A3B0A5" />
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}
          {errors.farmerId ? <Text style={styles.error}>{errors.farmerId}</Text> : null}

          {/* 2. Terms */}
          <Text style={[styles.step, isDark && styles.mutedDark]}>2 · Terms</Text>
          <View style={[styles.card, isDark && styles.cardDark]}>
            <Text style={[styles.label, isDark && styles.mutedDark]}>Crop</Text>
            <TextInput
              value={cropName}
              onChangeText={(t) => {
                setCropName(t);
                clearError('cropName');
              }}
              maxLength={60}
              placeholder="e.g. Carrots"
              placeholderTextColor="#9AA89C"
              style={[styles.input, isDark && styles.inputDark, errors.cropName && styles.inputError]}
            />
            {cropSuggestions.length > 0 ? (
              <View style={styles.chipRow}>
                {cropSuggestions.map((name) => {
                  const selected = cropName.trim().toLowerCase() === name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={name}
                      onPress={() => {
                        setCropName(name);
                        clearError('cropName');
                      }}
                      style={[styles.chip, isDark && styles.chipDark, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, isDark && styles.mutedDark, selected && styles.chipTextActive]}>
                        {name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {errors.cropName ? <Text style={styles.error}>{errors.cropName}</Text> : null}

            <Text style={[styles.label, isDark && styles.mutedDark]}>Unit</Text>
            <View style={styles.chipRow}>
              {UNITS.map((u) => (
                <TouchableOpacity
                  key={u}
                  onPress={() => setUnit(u)}
                  style={[styles.chip, isDark && styles.chipDark, unit === u && styles.chipActive]}
                >
                  <Text style={[styles.chipText, isDark && styles.mutedDark, unit === u && styles.chipTextActive]}>
                    {u}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, isDark && styles.mutedDark]}>Quantity ({unit})</Text>
                <TextInput
                  value={quantity}
                  onChangeText={(t) => {
                    setQuantity(sanitizeDecimal(t));
                    clearError('quantity');
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="#9AA89C"
                  style={[styles.input, isDark && styles.inputDark, errors.quantity && styles.inputError]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, isDark && styles.mutedDark]}>Price (LKR / {unit})</Text>
                <TextInput
                  value={price}
                  onChangeText={(t) => {
                    setPrice(sanitizeDecimal(t));
                    clearError('price');
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor="#9AA89C"
                  style={[styles.input, isDark && styles.inputDark, errors.price && styles.inputError]}
                />
              </View>
            </View>
            {errors.quantity ? <Text style={styles.error}>{errors.quantity}</Text> : null}
            {errors.price ? <Text style={styles.error}>{errors.price}</Text> : null}

            <Text style={[styles.label, isDark && styles.mutedDark]}>Deliver by</Text>
            <DeadlineCalendarPicker
              value={deadline}
              onChange={(iso) => {
                setDeadline(iso);
                clearError('deadline');
              }}
              isDark={isDark}
              hasError={!!errors.deadline}
              placeholder="Select delivery date"
            />
            {errors.deadline ? <Text style={styles.error}>{errors.deadline}</Text> : null}

            <Text style={[styles.label, isDark && styles.mutedDark]}>Notes for the farmer (optional)</Text>
            <TextInput
              value={notes}
              onChangeText={(t) => {
                setNotes(t);
                clearError('notes');
              }}
              maxLength={400}
              multiline
              placeholder="Quality grade, packaging, delivery or pickup…"
              placeholderTextColor="#9AA89C"
              style={[styles.input, styles.textArea, isDark && styles.inputDark, errors.notes && styles.inputError]}
            />
            <Text style={[styles.counter, isDark && styles.mutedDark]}>{notes.length}/400</Text>
          </View>

          {/* 3. Summary */}
          <View style={[styles.summary, isDark && styles.summaryDark]}>
            <MaterialCommunityIcons name="handshake-outline" size={22} color={isDark ? '#4ADE80' : '#1E462C'} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Total commitment</Text>
              <Text style={[styles.summaryValue, isDark && styles.accentDark]}>
                LKR {Math.round(total).toLocaleString()}
              </Text>
              <Text style={[styles.summaryHint, isDark && styles.mutedDark]}>
                The farmer can accept or decline. Terms cannot be changed after sending; you can withdraw
                the offer until it is accepted.
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.submit, isSubmitting && { opacity: 0.6 }]}
            onPress={() => void handleSubmit()}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>Send agreement to farmer</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F2EB' },
  safeDark: { backgroundColor: '#0E1710' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  title: { fontSize: 22, fontWeight: '700', color: '#162C1A', fontFamily: SERIF_FONT },
  subtitle: { fontSize: 12.5, color: '#6B7E6F', marginTop: 1 },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },

  step: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6B7E6F',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 8,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 14,
  },
  cardDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },

  selectedFarmer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarSm: { width: 34, height: 34, borderRadius: 17 },
  avatarFallback: { backgroundColor: '#E3EFE4', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '800', color: '#1E462C' },
  avatarTextSm: { fontSize: 12, fontWeight: '800', color: '#1E462C' },
  farmerName: { fontSize: 16, fontWeight: '700', color: '#1C3723' },
  farmerNameSm: { fontSize: 14, fontWeight: '700', color: '#1C3723' },
  farmerMeta: { fontSize: 12, color: '#6B7E6F', marginTop: 1 },
  changeLink: { fontSize: 13, fontWeight: '700', color: '#B45309' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#FBFAF6',
    marginBottom: 6,
  },
  searchInput: { flex: 1, paddingVertical: Platform.OS === 'ios' ? 11 : 8, fontSize: 14, color: '#1C3723' },
  farmerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#F0ECE3' },
  rowDividerDark: { borderTopColor: '#223527' },
  emptyText: { fontSize: 13, color: '#6B7E6F', textAlign: 'center', paddingVertical: 14 },

  label: { fontSize: 12, fontWeight: '700', color: '#5A6E5D', marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 14.5,
    color: '#1C3723',
  },
  inputDark: { backgroundColor: '#111D14', borderColor: '#2A402F', color: '#F0F5F1' },
  inputError: { borderColor: '#DC2626' },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  counter: { fontSize: 11, color: '#8A9E8D', textAlign: 'right', marginTop: 4 },
  twoCol: { flexDirection: 'row', gap: 10 },
  error: { fontSize: 12, color: '#DC2626', marginTop: 5 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
  },
  chipDark: { backgroundColor: '#111D14', borderColor: '#2A402F' },
  chipActive: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#4F6253' },
  chipTextActive: { color: '#FFFFFF' },

  summary: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#EEF5EC',
    borderRadius: 16,
    padding: 14,
    marginTop: 16,
  },
  summaryDark: { backgroundColor: '#1A2C1E' },
  summaryLabel: { fontSize: 12, fontWeight: '700', color: '#5A6E5D' },
  summaryValue: { fontSize: 22, fontWeight: '800', color: '#1E462C', marginTop: 2 },
  summaryHint: { fontSize: 12, color: '#5A6E5D', marginTop: 6, lineHeight: 17 },

  submit: {
    backgroundColor: '#1E462C',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 16,
  },
  submitText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700' },
});
