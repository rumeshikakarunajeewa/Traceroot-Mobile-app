import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  Agreement,
  agreementsService,
  formatAgreementDate,
  formatAmount,
  PAYMENT_TERMS,
  PAYMENT_TERMS_LABELS,
  PaymentTerms,
  toIsoDate,
} from '../../services/agreements.service';

export interface AgreementListingInfo {
  listingId: string;
  cropName: string;
  farmerName: string;
  pricePerUnit: number;
  unit: string;
  availableQty: number;
  imageUrl?: string;
}

interface Props {
  visible: boolean;
  listing: AgreementListingInfo | null;
  buyerId?: string;
  isDark?: boolean;
  onClose: () => void;
  onSent: (agreement: Agreement) => void;
}

const STEP_TITLES = ['Quantity & price', 'Validity & delivery', 'Review & send'];
const DATE_PRESETS = [
  { label: 'In 1 week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
  { label: 'In 1 month', days: 30 },
];
const DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

function todayIso(): string {
  return toIsoDate(new Date());
}

function isValidDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/**
 * Buyer's three-step agreement request: quantity & price → delivery → review.
 * Give it `key={listing.listingId}` so the form starts fresh for each listing.
 */
export function AgreementRequestSheet({ visible, listing, buyerId, isDark, onClose, onSent }: Props) {
  const [step, setStep] = useState(0);
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState(() => (listing ? String(listing.pricePerUnit) : ''));
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(() => addDays(90));
  const [deliveryDate, setDeliveryDate] = useState(() => addDays(30));
  const [location, setLocation] = useState('');
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>('cash_on_delivery');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSending, setIsSending] = useState(false);

  const qty = Number(quantity) || 0;
  const unitPrice = Number(price) || 0;
  const total = useMemo(() => Math.round(qty * unitPrice * 100) / 100, [qty, unitPrice]);

  if (!listing) return null;

  const validateStep = (s: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!DECIMAL_REGEX.test(quantity) || qty <= 0) e.quantity = 'Enter how much you need.';
      else if (qty > listing.availableQty) {
        e.quantity = `Only ${formatAmount(listing.availableQty)} ${listing.unit} is available.`;
      }
      if (!DECIMAL_REGEX.test(price) || unitPrice <= 0 || unitPrice > 1000000) {
        e.price = 'Enter a price between 0.01 and 1,000,000 LKR.';
      }
    }
    if (s === 1) {
      if (!isValidDate(startDate) || startDate < todayIso()) {
        e.startDate = 'Enter a valid start date from today onward (YYYY-MM-DD).';
      }
      if (!isValidDate(endDate)) {
        e.endDate = 'Enter a valid end date (YYYY-MM-DD).';
      } else if (isValidDate(startDate) && endDate < startDate) {
        e.endDate = 'The end date must be on or after the start date.';
      }
      if (!isValidDate(deliveryDate)) {
        e.deliveryDate = 'Enter a valid delivery date (YYYY-MM-DD).';
      } else if (
        isValidDate(startDate) && isValidDate(endDate) &&
        (deliveryDate < startDate || deliveryDate > endDate)
      ) {
        e.deliveryDate = 'The delivery date must fall within the agreement period.';
      }
      if (location.trim().length < 3) e.location = 'Where should the farmer deliver?';
    }
    return e;
  };

  const goNext = () => {
    const e = validateStep(step);
    setErrors(e);
    if (Object.keys(e).length === 0) setStep((s) => Math.min(s + 1, 2));
  };

  const send = async () => {
    if (!buyerId) {
      Alert.alert('Sign in required', 'Please log in as a buyer to request an agreement.');
      return;
    }
    // Re-check earlier steps in case anything changed
    for (const s of [0, 1]) {
      const e = validateStep(s);
      if (Object.keys(e).length > 0) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    setIsSending(true);
    try {
      const result = await agreementsService.requestAgreement(buyerId, {
        listingId: listing.listingId,
        quantity: qty,
        pricePerUnit: unitPrice,
        startDate,
        endDate,
        deliveryDate,
        deliveryLocation: location.trim(),
        paymentTerms,
        note: note.trim() || undefined,
      });
      if (!result.success) {
        Alert.alert('Could not send request', result.error);
        return;
      }
      onSent(result.data);
    } catch (error) {
      console.warn('[AgreementRequestSheet] Failed to send agreement request:', error);
      Alert.alert(
        'Could not send request',
        error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const muted = isDark && styles.mutedDark;
  const text = isDark && styles.textDark;
  const priceDiff = unitPrice - listing.pricePerUnit;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={[styles.sheet, isDark && styles.sheetDark]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, text]}>Request long-term agreement</Text>
              <Text style={[styles.subtitle, muted]}>
                Step {step + 1} of 3 · {STEP_TITLES[step]}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={22} color={isDark ? '#E5EFE7' : '#203E26'} />
            </TouchableOpacity>
          </View>

          {/* Step bar */}
          <View style={styles.stepBar}>
            {STEP_TITLES.map((t, i) => (
              <View key={t} style={[styles.stepSegment, isDark && styles.stepSegmentDark, i <= step && styles.stepSegmentActive]} />
            ))}
          </View>

          {/* Listing summary */}
          <View style={[styles.listing, isDark && styles.boxDark]}>
            {listing.imageUrl ? <Image source={{ uri: listing.imageUrl }} style={styles.listingImage} /> : null}
            <View style={{ flex: 1 }}>
              <Text style={[styles.listingTitle, text]} numberOfLines={1}>
                {listing.cropName}
              </Text>
              <Text style={[styles.listingMeta, muted]} numberOfLines={1}>
                {listing.farmerName} · LKR {formatAmount(listing.pricePerUnit)}/{listing.unit}
              </Text>
              <Text style={[styles.listingMeta, muted]}>
                {formatAmount(listing.availableQty)} {listing.unit} available
              </Text>
            </View>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}>
            {step === 0 ? (
              <>
                <Text style={[styles.label, muted]}>Quantity ({listing.unit})</Text>
                <TextInput
                  value={quantity}
                  onChangeText={(t) => setQuantity(sanitizeDecimal(t))}
                  keyboardType="decimal-pad"
                  placeholder={`e.g. ${Math.min(50, Math.floor(listing.availableQty)) || 1}`}
                  placeholderTextColor="#8A9E8D"
                  style={[styles.input, isDark && styles.inputDark, errors.quantity && styles.inputError]}
                />
                {errors.quantity ? <Text style={styles.error}>{errors.quantity}</Text> : null}

                <Text style={[styles.label, muted]}>Your price (LKR per {listing.unit})</Text>
                <TextInput
                  value={price}
                  onChangeText={(t) => setPrice(sanitizeDecimal(t))}
                  keyboardType="decimal-pad"
                  placeholderTextColor="#8A9E8D"
                  style={[styles.input, isDark && styles.inputDark, errors.price && styles.inputError]}
                />
                {errors.price ? (
                  <Text style={styles.error}>{errors.price}</Text>
                ) : priceDiff !== 0 && unitPrice > 0 ? (
                  <Text style={[styles.hint, muted]}>
                    {priceDiff < 0 ? 'Below' : 'Above'} the listed price by LKR {formatAmount(Math.abs(priceDiff))}. The
                    farmer can accept or decline.
                  </Text>
                ) : (
                  <Text style={[styles.hint, muted]}>Pre-filled with the farmer&apos;s listed price.</Text>
                )}

                <View style={[styles.totalBox, isDark && styles.boxDark]}>
                  <Text style={[styles.totalLabel, muted]}>Agreement total</Text>
                  <Text style={[styles.totalValue, isDark && styles.accentDark]}>LKR {formatAmount(total)}</Text>
                </View>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <Text style={[styles.label, muted]}>Agreement starts</Text>
                <TextInput
                  value={startDate}
                  onChangeText={(t) => setStartDate(t.replace(/[^0-9-]/g, '').slice(0, 10))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#8A9E8D"
                  keyboardType="numbers-and-punctuation"
                  style={[styles.input, isDark && styles.inputDark, errors.startDate && styles.inputError]}
                />
                {errors.startDate ? <Text style={styles.error}>{errors.startDate}</Text> : null}

                <Text style={[styles.label, muted]}>Agreement ends</Text>
                <TextInput
                  value={endDate}
                  onChangeText={(t) => setEndDate(t.replace(/[^0-9-]/g, '').slice(0, 10))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#8A9E8D"
                  keyboardType="numbers-and-punctuation"
                  style={[styles.input, isDark && styles.inputDark, errors.endDate && styles.inputError]}
                />
                {errors.endDate ? <Text style={styles.error}>{errors.endDate}</Text> : null}

                <Text style={[styles.label, muted]}>Delivery date</Text>
                <View style={styles.chipRow}>
                  {DATE_PRESETS.map((p) => {
                    const value = addDays(p.days);
                    const selected = deliveryDate === value;
                    return (
                      <TouchableOpacity
                        key={p.days}
                        onPress={() => setDeliveryDate(value)}
                        style={[styles.chip, isDark && styles.chipDark, selected && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, muted, selected && styles.chipTextActive]}>{p.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  value={deliveryDate}
                  onChangeText={(t) => setDeliveryDate(t.replace(/[^0-9-]/g, '').slice(0, 10))}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#8A9E8D"
                  keyboardType="numbers-and-punctuation"
                  style={[styles.input, { marginTop: 8 }, isDark && styles.inputDark, errors.deliveryDate && styles.inputError]}
                />
                {errors.deliveryDate ? (
                  <Text style={styles.error}>{errors.deliveryDate}</Text>
                ) : isValidDate(deliveryDate) ? (
                  <Text style={[styles.hint, muted]}>{formatAgreementDate(deliveryDate)}</Text>
                ) : null}

                <Text style={[styles.label, muted]}>Delivery location</Text>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  placeholder="Shop, warehouse or address"
                  placeholderTextColor="#8A9E8D"
                  maxLength={200}
                  style={[styles.input, isDark && styles.inputDark, errors.location && styles.inputError]}
                />
                {errors.location ? <Text style={styles.error}>{errors.location}</Text> : null}

                <Text style={[styles.label, muted]}>Payment</Text>
                <View style={styles.chipRow}>
                  {PAYMENT_TERMS.map((t) => {
                    const selected = paymentTerms === t;
                    return (
                      <TouchableOpacity
                        key={t}
                        onPress={() => setPaymentTerms(t)}
                        style={[styles.chip, isDark && styles.chipDark, selected && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, muted, selected && styles.chipTextActive]}>
                          {PAYMENT_TERMS_LABELS[t]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <View style={[styles.review, isDark && styles.boxDark]}>
                  <ReviewRow label="Quantity" value={`${formatAmount(qty)} ${listing.unit}`} isDark={isDark} />
                  <ReviewRow label="Price" value={`LKR ${formatAmount(unitPrice)} / ${listing.unit}`} isDark={isDark} />
                  <ReviewRow label="Agreement period" value={`${formatAgreementDate(startDate)} – ${formatAgreementDate(endDate)}`} isDark={isDark} />
                  <ReviewRow label="Delivery" value={formatAgreementDate(deliveryDate)} isDark={isDark} />
                  <ReviewRow label="Location" value={location.trim()} isDark={isDark} />
                  <ReviewRow label="Payment" value={PAYMENT_TERMS_LABELS[paymentTerms]} isDark={isDark} />
                  <View style={[styles.reviewDivider, isDark && styles.reviewDividerDark]} />
                  <ReviewRow label="Total" value={`LKR ${formatAmount(total)}`} isDark={isDark} strong />
                </View>

                <Text style={[styles.label, muted]}>Note to the farmer (optional)</Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Quality, packing or delivery details"
                  placeholderTextColor="#8A9E8D"
                  maxLength={500}
                  multiline
                  style={[styles.input, styles.textArea, isDark && styles.inputDark]}
                />
                <Text style={[styles.hint, muted]}>
                  {listing.farmerName} will be notified and can accept or reject. Nothing is charged now.
                </Text>
              </>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            {step > 0 ? (
              <TouchableOpacity
                style={[styles.backBtn, isDark && styles.chipDark]}
                onPress={() => {
                  setErrors({});
                  setStep((s) => s - 1);
                }}
                disabled={isSending}
              >
                <Feather name="arrow-left" size={16} color={isDark ? '#BFE5C7' : '#1E462C'} />
                <Text style={[styles.backText, isDark && styles.accentSoftDark]}>Back</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.nextBtn, isSending && { opacity: 0.6 }]}
              onPress={step < 2 ? goNext : () => void send()}
              disabled={isSending}
            >
              {isSending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.nextText}>{step < 2 ? 'Next' : 'Send request'}</Text>
                  <Feather name={step < 2 ? 'arrow-right' : 'send'} size={16} color="#FFFFFF" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ReviewRow({ label, value, isDark, strong }: { label: string; value: string; isDark?: boolean; strong?: boolean }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={[styles.reviewLabel, isDark && styles.mutedDark]}>{label}</Text>
      <Text
        style={[styles.reviewValue, isDark && styles.textDark, strong && styles.reviewStrong, strong && isDark && styles.accentDark]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FBF9F4',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
    maxHeight: '92%',
  },
  sheetDark: { backgroundColor: '#111D14' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 19, fontWeight: '700', color: '#1C3723' },
  subtitle: { fontSize: 12.5, color: '#6B7E6F', marginTop: 2 },
  stepBar: { flexDirection: 'row', gap: 6, marginTop: 12 },
  stepSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#E4DED1' },
  stepSegmentDark: { backgroundColor: '#2A402F' },
  stepSegmentActive: { backgroundColor: '#1E462C' },

  listing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 10,
    marginTop: 14,
  },
  boxDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  listingImage: { width: 48, height: 48, borderRadius: 10, backgroundColor: '#E8EDE6' },
  listingTitle: { fontSize: 15, fontWeight: '700', color: '#1C3723' },
  listingMeta: { fontSize: 12, color: '#6B7E6F', marginTop: 1 },

  label: { fontSize: 12, fontWeight: '700', color: '#5A6E5D', marginTop: 14, marginBottom: 6 },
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
  inputDark: { backgroundColor: '#17261B', borderColor: '#2A402F', color: '#F0F5F1' },
  inputError: { borderColor: '#DC2626' },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  error: { fontSize: 12, color: '#DC2626', marginTop: 5 },
  hint: { fontSize: 11.5, color: '#6B7E6F', marginTop: 5, lineHeight: 16 },

  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#EEF5EC',
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  totalLabel: { fontSize: 13, fontWeight: '600', color: '#3F5443' },
  totalValue: { fontSize: 18, fontWeight: '800', color: '#1E462C' },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
  },
  chipDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  chipActive: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#4F6253' },
  chipTextActive: { color: '#FFFFFF' },

  review: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 12,
    marginTop: 14,
    gap: 8,
  },
  reviewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  reviewLabel: { fontSize: 13, color: '#6B7E6F' },
  reviewValue: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700', color: '#1C3723' },
  reviewStrong: { fontSize: 16, fontWeight: '800', color: '#1E462C' },
  reviewDivider: { height: 1, backgroundColor: '#F0ECE3' },
  reviewDividerDark: { backgroundColor: '#223527' },

  footer: { flexDirection: 'row', gap: 10, marginTop: 8 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D6DFD3',
    backgroundColor: '#FFFFFF',
  },
  backText: { fontSize: 14, fontWeight: '700', color: '#1E462C' },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E462C',
    borderRadius: 16,
    paddingVertical: 14,
  },
  nextText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },

  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },
  accentSoftDark: { color: '#BFE5C7' },
});

export default AgreementRequestSheet;
