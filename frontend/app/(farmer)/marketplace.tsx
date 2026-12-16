import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../src/lib/supabase';
import { useDarkMode } from '../../src/store/uiStore';
import { getCropImageUrl } from '../../src/utils/cropImages';

type Harvest = {
  id: string;
  crop_name: string;
  planted_date: string;
  cover_image_url: string | null;
};

type Product = {
  id: string;
  harvest_id: string;
  title: string;
  available_qty: number;
  price_per_unit: number;
  unit: string;
};

const validAmount = (value: string) =>
  /^\d{1,8}(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0;

export default function FarmerMarketplaceScreen() {
  const [dark] = useDarkMode();
  const [harvests, setHarvests] = useState<Harvest[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState('');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const retry = useRef<() => void>(() => {});
  const owner = useRef('');
  const ink = { color: dark ? '#F1F7EB' : '#183B28' };
  const muted = { color: dark ? '#B4C7BA' : '#53695D' };
  const surface = { backgroundColor: dark ? '#192C21' : '#FFFFFF' };
  const accent = dark ? '#91E3AC' : '#21643D';

  useFocusEffect(useCallback(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error('Please sign in to manage your products.');
        const id = session.user.id;
        const [crops, listings] = await Promise.all([
          supabase.from('harvests').select('id,crop_name,planted_date,cover_image_url')
            .eq('farmer_id', id).in('status', ['active', 'harvested']).order('created_at', { ascending: false }),
          supabase.from('harvest_listings').select('id,harvest_id,title,available_qty,price_per_unit,unit')
            .eq('farmer_id', id).eq('is_active', true).order('created_at', { ascending: false }),
        ]);
        if (!active) return;
        if (crops.error || listings.error) throw new Error('Could not load your marketplace. Check your connection.');
        if (owner.current !== id) {
          setSelected('');
          setTitle('');
          setPrice('');
          setQuantity('');
        }
        owner.current = id;
        setHarvests(crops.data ?? []);
        setProducts(listings.data ?? []);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load products.');
      } finally {
        if (active) setLoading(false);
      }
    }
    retry.current = load;
    void load();
    return () => { active = false; };
  }, []));

  const available = harvests.filter(h => !products.some(p => p.harvest_id === h.id));
  const crop = available.find(h => h.id === selected);

  async function publish() {
    if (saving || !crop) return;
    if (!title.trim()) return Alert.alert('Enter a product name');
    if (!validAmount(price) || !validAmount(quantity)) {
      return Alert.alert('Check price and quantity', 'Enter positive amounts with up to eight digits before the decimal and two after it.');
    }
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user.id !== owner.current) throw new Error('Please sign in again.');
      const { data, error: insertError } = await supabase.from('harvest_listings').insert({
        farmer_id: session.user.id,
        harvest_id: crop.id,
        title: title.trim(),
        price_per_unit: Number(price),
        available_qty: Number(quantity),
        unit: 'kg',
        images: crop.cover_image_url ? [crop.cover_image_url] : [],
        is_active: true,
      }).select('id,harvest_id,title,available_qty,price_per_unit,unit').single();
      if (insertError || !data) throw new Error('Could not publish this product. Check your connection and try again.');
      setProducts(prev => [data, ...prev.filter(p => p.id !== data.id)]);
      setSelected('');
      setTitle('');
      setPrice('');
      setQuantity('');
      Alert.alert('Product published', data.title + ' is now listed in the buyer marketplace.');
    } catch (err) {
      Alert.alert('Publishing failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: dark ? '#0E1710' : '#F5F2EB' }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
          <Text style={[styles.heading, ink]}>Marketplace</Text>
          {loading ? <ActivityIndicator color={accent} /> : error ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => retry.current()} style={[styles.panel, surface]}>
              <Text style={ink}>{error}</Text>
              <Text style={{ color: accent }}>Try again</Text>
            </TouchableOpacity>
          ) : <>
            <View style={[styles.panel, surface]}>
              <Text style={[styles.section, ink]}>Add a product</Text>
              <Text style={muted}>{available.length ? 'Choose a harvest to link its photo and growing history.' :
                harvests.length ? 'All eligible harvests are already listed.' : 'Add your first crop to start selling.'}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {available.map(h => (
                  <TouchableOpacity key={h.id} accessibilityRole="radio" accessibilityState={{ checked: selected === h.id }}
                    disabled={saving} style={[styles.choice, { borderColor: selected === h.id ? accent : '#899E9044' }]}
                    onPress={() => { if (selected === h.id) return; setSelected(h.id); setTitle(h.crop_name); setPrice(''); setQuantity(''); }}>
                    <Image source={{ uri: getCropImageUrl(h.crop_name, h.cover_image_url) }} style={styles.photo} />
                    <Text style={[styles.label, ink]} numberOfLines={1}>{h.crop_name}</Text>
                    <Text style={[muted, { fontSize: 12 }]}>{h.planted_date || h.id.slice(0, 8)}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity accessibilityRole="button" disabled={saving} style={[styles.choice, styles.add]}
                  onPress={() => router.push('/(farmer)/harvests/new')}>
                  <Feather name="plus-circle" size={24} color={accent} />
                  <Text style={[styles.label, { color: accent }]}>Add crop</Text>
                </TouchableOpacity>
              </ScrollView>
              {crop && <>
                <Text style={[styles.label, ink]}>Product name</Text>
                <TextInput accessibilityLabel="Product name" editable={!saving} value={title} onChangeText={setTitle}
                  maxLength={100} style={[styles.input, ink]} />
                <Text style={[styles.label, ink]}>Price per kg (LKR)</Text>
                <TextInput accessibilityLabel="Price per kg in rupees" editable={!saving} value={price}
                  onChangeText={setPrice} keyboardType="decimal-pad" style={[styles.input, ink]} />
                <Text style={[styles.label, ink]}>Available quantity (kg)</Text>
                <TextInput accessibilityLabel="Available quantity in kilograms" editable={!saving} value={quantity}
                  onChangeText={setQuantity} keyboardType="decimal-pad" style={[styles.input, ink]} />
                <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={publish} style={styles.publish}>
                  {saving ? <ActivityIndicator color="white" /> : <Text style={styles.publishText}>Publish product</Text>}
                </TouchableOpacity>
              </>}
            </View>
            <Text style={[styles.section, ink]}>My listings ({products.length})</Text>
            {!products.length && <Text style={muted}>Your published products will appear here.</Text>}
            {products.map(p => (
              <View key={p.id} style={[styles.panel, surface]}>
                <Text style={[styles.label, ink]}>{p.title}</Text>
                <Text style={muted}>LKR {p.price_per_unit}/{p.unit} · {p.available_qty} {p.unit} available</Text>
              </View>
            ))}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 18, gap: 16, paddingBottom: 140 },
  heading: { fontSize: 28, fontWeight: '800' },
  panel: { borderRadius: 22, padding: 16, gap: 10 },
  section: { fontSize: 19, fontWeight: '700' },
  label: { fontSize: 15, fontWeight: '600' },
  row: { gap: 10, paddingVertical: 4 },
  choice: { width: 126, borderWidth: 2, borderRadius: 16, padding: 8, gap: 5 },
  add: { justifyContent: 'center', alignItems: 'center', borderColor: '#849C89', borderStyle: 'dashed' },
  photo: { width: '100%', height: 72, borderRadius: 10 },
  input: { borderRadius: 12, borderWidth: 1, borderColor: '#879E8D', paddingHorizontal: 14, minHeight: 48, fontSize: 16 },
  publish: { borderRadius: 14, backgroundColor: '#21643D', alignItems: 'center', justifyContent: 'center', minHeight: 52, marginTop: 6 },
  publishText: { color: 'white', fontSize: 16, fontWeight: '700' },
});
