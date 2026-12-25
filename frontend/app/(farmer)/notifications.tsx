import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useDarkMode } from '../../src/store/uiStore';
import { useCropsStore } from '../../src/store/cropStore';
import { useFarmerOrders } from '../../src/hooks/useOrders';
import { useAuth } from '../../src/store/authStore';
import { notificationsService, BuyerNotification } from '../../src/services/notifications.service';

type FarmerNotice = {
  id: string;
  title: string;
  body: string;
  days: number;
  route: string;
  icon: keyof typeof Feather.glyphMap;
  inbox?: BuyerNotification;
};

function inboxIcon(n: BuyerNotification): keyof typeof Feather.glyphMap {
  if (n.type === 'system') return 'volume-2';
  if (n.ref_key?.startsWith('trace_qr:')) return 'grid';
  if (n.type === 'verification') return 'check-circle';
  if (n.type === 'contract') return 'file-text';
  return 'shopping-bag';
}

export default function FarmerNotificationsScreen() {
  const [isDark] = useDarkMode();
  const { fields } = useCropsStore();
  const { orders } = useFarmerOrders();
  const { user } = useAuth();
  const userId = user?.id;
  const [inbox, setInbox] = useState<BuyerNotification[]>([]);

  // Supplier decisions, admin updates and broadcasts.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const load = () =>
      notificationsService
        .fetchBuyerNotifications(userId)
        .then((items) => {
          if (active) setInbox(items);
        })
        .catch(() => {});
    load();
    const unsubscribe = notificationsService.subscribeToBuyerNotifications(userId, load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const openNotice = (item: FarmerNotice) => {
    if (item.inbox) {
      if (userId && !item.inbox.is_read) {
        notificationsService.markAsRead(userId, item.inbox.id).catch(() => {});
      }
      if (item.inbox.ref_key?.startsWith('application-approved:')) {
        router.push({ pathname: '/(farmer)/buybacks', params: { applicationId: item.inbox.ref_id } });
      } else if (item.inbox.ref_key?.startsWith('trace_qr:') && item.inbox.ref_id) {
        router.push({ pathname: '/(farmer)/contracts', params: { id: item.inbox.ref_id } });
      } else if (item.inbox.type === 'order' && item.inbox.ref_key?.startsWith('ORD-')) {
        router.push({ pathname: '/(farmer)/orders/[id]', params: { id: item.inbox.ref_key } });
      } else if (item.inbox.ref_key?.startsWith('order:')) {
        router.push('/(farmer)/orders');
      }
      return;
    }
    router.push(item.route === '/orders' ? '/(farmer)/orders' : { pathname: '/harvests/[id]', params: { id: item.id.replace('harvest-', '') } });
  };
  const colors = isDark
    ? { bg: '#0E1710', surface: '#18271C', text: '#E5EFE7', muted: '#A6B8A8', accent: '#8BCF91' }
    : { bg: '#F5F2EB', surface: '#FFFFFF', text: '#203E26', muted: '#718074', accent: '#347A3D' };
  const notifications = useMemo<FarmerNotice[]>(() => [
    ...inbox.map((n) => ({
      id: `inbox-${n.id}`,
      title: n.title,
      body: n.body,
      days: -2,
      route: '',
      icon: inboxIcon(n),
      inbox: n,
    })),
    ...fields
      .filter((field) => field.daysToHarvest <= 14)
      .map((field) => ({
        id: `harvest-${field.id}`,
        title: field.daysToHarvest <= 0 ? `${field.cropName} is ready to harvest` : `${field.cropName} approaching harvest`,
        body: field.daysToHarvest <= 0 ? 'Your crop is ready. Record your harvest when you are ready.' : `Estimated harvest in ${field.daysToHarvest} days.`,
        days: field.daysToHarvest,
        route: `/harvests/${field.id}`,
        icon: 'sun' as const,
      })),
    ...orders
      .filter((order) => order.status === 'new')
      .map((order) => ({
        id: `order-${order.id}`,
        title: 'New order received',
        body: `${order.buyer_name} ordered ${order.quantity} ${order.unit} of ${order.crop_name}.`,
        days: -1,
        route: '/orders',
        icon: 'shopping-bag' as const,
      })),
  ].sort((a, b) => a.days - b.days), [inbox, fields, orders]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Go back">
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <Text style={[styles.heading, { color: colors.text }]}>Notifications</Text>
        <View style={styles.headerSpacer} />
      </View>
      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={notifications.length ? styles.list : styles.emptyList}
        ListEmptyComponent={(
          <View style={styles.empty}>
            <Feather name="bell" size={30} color={colors.muted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>You’re all caught up</Text>
            <Text style={[styles.body, { color: colors.muted }]}>Harvest alerts and admin updates will appear here.</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openNotice(item)}
            style={[styles.card, { backgroundColor: colors.surface }]}
          >
            <View style={[styles.icon, { backgroundColor: isDark ? '#233B28' : '#EAF3E8' }]}>
              <Feather name={item.icon} size={19} color={colors.accent} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.body, { color: colors.muted }]}>{item.body}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 18 },
  heading: { fontSize: 20, fontWeight: '700' },
  headerSpacer: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 30, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  empty: { alignItems: 'center', gap: 10 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 6 },
  card: { minHeight: 96, padding: 16, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 13 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 5 },
  title: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 19 },
});
