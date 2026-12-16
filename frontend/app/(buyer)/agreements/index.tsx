import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AgreementsList } from '../../../src/components/contract/AgreementsList';
import { useAgreements } from '../../../src/hooks/useAgreements';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';

/** Buyer's supply agreements with farmers. */
export default function BuyerAgreementsScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const { agreements, isLoading, error, reload, busyId, handleAction, modal } = useAgreements({
    role: 'buyer',
    userId: user?.id,
    isDark,
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(buyer)/orders' as any))}
          style={[styles.backBtn, isDark && styles.backBtnDark]}
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={20} color={isDark ? '#E5EFE7' : '#203E26'} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, isDark && styles.textDark]}>My Agreements</Text>
          <Text style={[styles.headerSubtitle, isDark && styles.mutedDark]}>
            Fixed-quantity deals with farmers
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
      >
        <View style={[styles.howItWorks, isDark && styles.howItWorksDark]}>
          {[
            ['send', 'Request'],
            ['check-circle', 'Farmer accepts'],
            ['truck', 'Delivered'],
            ['award', 'You confirm'],
          ].map(([icon, label], i) => (
            <React.Fragment key={label}>
              {i > 0 ? <Feather name="chevron-right" size={14} color={isDark ? '#4F6B54' : '#A3B5A6'} /> : null}
              <View style={styles.howStep}>
                <Feather name={icon as any} size={16} color={isDark ? '#4ADE80' : '#1E462C'} />
                <Text style={[styles.howText, isDark && styles.mutedDark]}>{label}</Text>
              </View>
            </React.Fragment>
          ))}
        </View>

        <TouchableOpacity
          style={styles.browseBtn}
          onPress={() => router.push('/(buyer)/explore' as any)}
          activeOpacity={0.88}
        >
          <MaterialCommunityIcons name="storefront-outline" size={18} color="#FFFFFF" />
          <Text style={styles.browseText}>Find produce to request</Text>
        </TouchableOpacity>

        <AgreementsList
          role="buyer"
          agreements={agreements}
          isLoading={isLoading}
          error={error}
          busyId={busyId}
          isDark={isDark}
          onRetry={() => void reload()}
          onAction={handleAction}
        />
      </ScrollView>

      {modal}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F2EB' },
  safeAreaDark: { backgroundColor: '#0E1710' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  backBtnDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  headerTitle: { fontSize: 22, fontWeight: '700', color: '#1C3723' },
  headerSubtitle: { fontSize: 12.5, color: '#6B7E6F', marginTop: 1 },
  scrollContent: { paddingHorizontal: 18, paddingBottom: 110 },
  howItWorks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    paddingVertical: 12,
    paddingHorizontal: 10,
    marginTop: 6,
    marginBottom: 12,
  },
  howItWorksDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  howStep: { alignItems: 'center', gap: 4, flexShrink: 1 },
  howText: { fontSize: 10.5, fontWeight: '700', color: '#4F6253', textAlign: 'center' },
  browseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E462C',
    borderRadius: 16,
    paddingVertical: 13,
    marginBottom: 16,
  },
  browseText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
});
