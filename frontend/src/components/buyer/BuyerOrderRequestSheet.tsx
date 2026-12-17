import { AppModal as Modal } from '@/components/ui/Popup';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { ProduceListing } from '../../types/buyer.types';

interface Props {
  visible: boolean;
  listing: ProduceListing | null;
  isDark?: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (quantity: number) => Promise<void>;
}

function sanitizeQuantity(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const [whole, ...decimals] = cleaned.split('.');
  return decimals.length ? `${whole}.${decimals.join('').slice(0, 2)}` : whole;
}

export function BuyerOrderRequestSheet({
  visible,
  listing,
  isDark = false,
  isSubmitting,
  onClose,
  onSubmit,
}: Props) {
  const [quantity, setQuantity] = useState(() =>
    listing ? String(Math.min(50, listing.quantityKg)) : ''
  );
  const [error, setError] = useState('');
  const amount = Number(quantity) || 0;
  const total = useMemo(
    () => Math.round(amount * (listing?.pricePerKg ?? 0) * 100) / 100,
    [amount, listing?.pricePerKg]
  );

  if (!listing) return null;

  const submit = () => {
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a quantity greater than zero.');
      return;
    }
    if (amount > listing.quantityKg) {
      setError(`Only ${listing.quantityKg} ${listing.unit || 'kg'} is available.`);
      return;
    }
    setError('');
    void onSubmit(amount);
  };

  const textDark = isDark && styles.textDark;
  const mutedDark = isDark && styles.mutedDark;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={[styles.sheet, isDark && styles.sheetDark]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, textDark]}>Place crop order</Text>
              <Text style={[styles.subtitle, mutedDark]}>
                Choose how much you want from this farmer.
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={isSubmitting} accessibilityLabel="Close">
              <Feather name="x" size={22} color={isDark ? '#E5EFE7' : '#203E26'} />
            </TouchableOpacity>
          </View>

          <View style={[styles.listing, isDark && styles.boxDark]}>
            <Image source={{ uri: listing.imageUrl }} style={styles.image} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cropName, textDark]} numberOfLines={1}>{listing.cropName}</Text>
              <Text style={[styles.meta, mutedDark]} numberOfLines={1}>
                {listing.farmerName} · {listing.location}
              </Text>
              <Text style={[styles.meta, mutedDark]}>
                {listing.quantityKg} {listing.unit || 'kg'} available
              </Text>
            </View>
          </View>

          <Text style={[styles.label, mutedDark]}>Quantity ({listing.unit || 'kg'})</Text>
          <TextInput
            value={quantity}
            onChangeText={(value) => {
              setQuantity(sanitizeQuantity(value));
              setError('');
            }}
            keyboardType="decimal-pad"
            placeholder="Enter quantity"
            placeholderTextColor="#8A9E8D"
            style={[styles.input, isDark && styles.inputDark, error ? styles.inputError : null]}
            accessibilityLabel={`Order quantity in ${listing.unit || 'kilograms'}`}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={[styles.totalBox, isDark && styles.boxDark]}>
            <View>
              <Text style={[styles.totalLabel, mutedDark]}>Listed price</Text>
              <Text style={[styles.price, textDark]}>
                {listing.currency} {listing.pricePerKg.toLocaleString()} / {listing.unit || 'kg'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.totalLabel, mutedDark]}>Order total</Text>
              <Text style={[styles.total, isDark && styles.accentDark]}>
                {listing.currency} {total.toLocaleString()}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.submit, isSubmitting && styles.disabled]}
            onPress={submit}
            disabled={isSubmitting}
            accessibilityRole="button"
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <MaterialCommunityIcons name="cart-check" size={18} color="#FFFFFF" />
                <Text style={styles.submitText}>Confirm order</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancel} onPress={onClose} disabled={isSubmitting}>
            <Text style={[styles.cancelText, mutedDark]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: '#FBF9F4',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: Platform.OS === 'ios' ? 30 : 20,
  },
  sheetDark: { backgroundColor: '#111D14' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 19, fontWeight: '700', color: '#1C3723' },
  subtitle: { fontSize: 12.5, color: '#6B7E6F', marginTop: 3 },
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
  image: { width: 52, height: 52, borderRadius: 11, backgroundColor: '#E8EDE6' },
  cropName: { fontSize: 15, fontWeight: '700', color: '#1C3723' },
  meta: { fontSize: 12, color: '#6B7E6F', marginTop: 2 },
  label: { fontSize: 12, fontWeight: '700', color: '#5A6E5D', marginTop: 16, marginBottom: 6 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 15,
    color: '#1C3723',
  },
  inputDark: { backgroundColor: '#17261B', borderColor: '#2A402F', color: '#F0F5F1' },
  inputError: { borderColor: '#DC2626' },
  error: { fontSize: 12, color: '#DC2626', marginTop: 5 },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#EEF5EC',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  totalLabel: { fontSize: 11.5, color: '#6B7E6F' },
  price: { fontSize: 13, fontWeight: '700', color: '#1C3723', marginTop: 3 },
  total: { fontSize: 17, fontWeight: '800', color: '#1E462C', marginTop: 3 },
  submit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E462C',
    borderRadius: 15,
    paddingVertical: 14,
    marginTop: 14,
  },
  disabled: { opacity: 0.6 },
  submitText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 11 },
  cancelText: { color: '#6B7E6F', fontSize: 13, fontWeight: '600' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },
});
