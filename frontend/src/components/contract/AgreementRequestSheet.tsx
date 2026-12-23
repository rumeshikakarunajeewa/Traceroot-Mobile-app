import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal } from '@/components/ui/Popup';
import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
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
  toIsoDate,
} from '../../services/agreements.service';

import { DeadlineCalendarPicker } from '../supplier/DeadlineCalendarPicker';

export interface AgreementListingInfo {
  listingId: string;
  cropName: string;
  farmerName: string;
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

const STEP_TITLES = ['Quantity', 'Validity & delivery', 'Review & send'];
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
 * Buyer's three-step agreement request: quantity → delivery → review.
 * Give it `key={listing.listingId}` so the form starts fresh for each listing.
 */
export function AgreementRequestSheet({ visible, listing, buyerId, isDark, onClose, onSent }: Props) {
  const [step, setStep] = useState(0);
  const [quantity, setQuantity] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(() => addDays(90));
  const [deliveryDate, setDeliveryDate] = useState(() => addDays(30));
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSending, setIsSending] = useState(false);

  const qty = Number(quantity) || 0;

  if (!listing) return null;

  const changeDeliveryDate = (date: string) => {
    setDeliveryDate(date);
    if (isValidDate(date) && date >= startDate && date >= todayIso() &&
        (!isValidDate(endDate) || date > endDate)) {
      setEndDate(date);
    }
    setErrors((current) => ({ ...current, deliveryDate: '' }));
  };

  const validateStep = (s: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!DECIMAL_REGEX.test(quantity) || qty <= 0) e.quantity = 'Enter how much you need.';
      else if (qty > listing.availableQty) {
        e.quantity = `Only ${formatAmount(listing.availableQty)} ${listing.unit} is available.`;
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
      if (location.trim().length < 3) e.location = 'Enter your delivery address.';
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
        startDate,
        endDate,
        deliveryDate,
        deliveryLocation: location.trim(),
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
                {listing.farmerName}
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
              </>
            ) : null}

            {step === 1 ? (
              <>
                {[
                  { label: 'Agreement starts', value: startDate, change: setStartDate, error: errors.startDate },
                  { label: 'Agreement ends', value: endDate, change: setEndDate, error: errors.endDate, minimum: startDate },
                  { label: 'Delivery date', value: deliveryDate, change: changeDeliveryDate, error: errors.deliveryDate, minimum: startDate },
                ].map(({ label, value, change, error, minimum }) => (
                  <View key={label}>
                    <Text style={[styles.label, muted]}>{label}</Text>
                    <DeadlineCalendarPicker
                      value={value}
                      onChange={change}
                      minimumDate={minimum}
                      isDark={isDark}
                      renderTrigger={(toggle, open) => (
                        <View style={styles.dateRow}>
                          <TextInput
                            accessibilityLabel={label}
                            value={value}
                            onFocus={() => { if (open) toggle(); }}
                            onChangeText={(t) => change(t.replace(/[^0-9-]/g, '').slice(0, 10))}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#8A9E8D"
                            keyboardType="numbers-and-punctuation"
                            style={[styles.input, styles.dateInput, isDark && styles.inputDark, error && styles.inputError]}
                          />
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={label + ' calendar'}
                            accessibilityState={{ expanded: open }}
                            style={styles.calendarButton}
                            onPress={() => {
                              Keyboard.dismiss();
                              toggle();
                            }}
                          >
                            <Feather name="calendar" size={21} color={isDark ? '#8AB891' : '#3E5E43'} />
                          </TouchableOpacity>
                        </View>
                      )}
                    />
                    {error ? <Text style={styles.error}>{error}</Text> : null}
                  </View>
                ))}

                <Text style={[styles.hint, muted]}>
                  Choosing a later delivery date extends the agreement to that date.
                </Text>

                <Text style={[styles.label, muted]}>Delivery Address</Text>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  accessibilityLabel="Delivery Address"
                  placeholder="House or building number, street, city, postal code"
                  autoComplete="street-address"
                  autoCapitalize="words"
                  multiline
                  placeholderTextColor="#8A9E8D"
                  maxLength={200}
                  style={[styles.input, styles.textArea, isDark && styles.inputDark, errors.location && styles.inputError]}
                />
                {errors.location ? <Text style={styles.error}>{errors.location}</Text> : null}
              </>
            ) : null}

            {step === 2 ? (
              <>
                <View style={[styles.review, isDark && styles.boxDark]}>
                  <ReviewRow label="Quantity" value={`${formatAmount(qty)} ${listing.unit}`} isDark={isDark} />
                  <ReviewRow label="Agreement period" value={`${formatAgreementDate(startDate)} – ${formatAgreementDate(endDate)}`} isDark={isDark} />
                  <ReviewRow label="Delivery" value={formatAgreementDate(deliveryDate)} isDark={isDark} />
                  <ReviewRow label="Delivery Address" value={location.trim()} isDark={isDark} />
                  <View style={[styles.reviewDivider, isDark && styles.reviewDividerDark]} />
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
                  {listing.farmerName} will be notified and can accept or reject.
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

function ReviewRow({ label, value, isDark }: { label: string; value: string; isDark?: boolean }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={[styles.reviewLabel, isDark && styles.mutedDark]}>{label}</Text>
      <Text
        style={[styles.reviewValue, isDark && styles.textDark]}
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
  dateRow: { justifyContent: 'center' },
  dateInput: { paddingRight: 48 },
  calendarButton: { position: 'absolute', right: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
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

  chipDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },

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
  accentSoftDark: { color: '#BFE5C7' },
});

export default AgreementRequestSheet;
