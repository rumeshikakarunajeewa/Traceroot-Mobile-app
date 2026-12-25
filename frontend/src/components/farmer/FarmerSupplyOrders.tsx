import { AppModal } from '@/components/ui/Popup';
import { FarmerSupplyOrderDetail } from './FarmerSupplyOrderDetail';
import { SupplierCatalogueHeader } from '@/components/farmer/SupplierCatalogueHeader';
import { AppAlert } from '@/components/ui/popupQueue';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState, useMemo, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/store/authStore';
import { useFarmerTabBarLayout } from '@/hooks/useFarmerTabBarLayout';
import { supplierOrdersService } from '@/services/supplierOrders.service';
import { useDarkMode } from '@/store/uiStore';
import { SupplierOrderRequest, SupplierOrderStatus } from '@/types/supplier.types';

type OrderFilter = 'All' | 'Pending' | 'Packing' | 'Delivered' | 'Declined';

export function FarmerSupplyOrders({ onBrowse }: { onBrowse?: () => void }) {
  const { user, isLoading } = useAuth();
  const farmerId: string | undefined = user?.id;
  return (
    <OrderList key={farmerId} farmerId={farmerId} signingIn={isLoading} onBrowse={onBrowse} />
  );
}

function OrderList({ farmerId, signingIn, onBrowse }: {
  farmerId?: string;
  signingIn: boolean;
  onBrowse?: () => void;
}) {
  const [isDark] = useDarkMode();
  const { occupiedHeight } = useFarmerTabBarLayout();
  const [failed, setFailed] = useState(false);
  const pending = React.useRef<AbortController | null>(null);

  const [orders, setOrders] = useState<SupplierOrderRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const closeDetail = () => setDetailId(null);
  const browseProducts = () => {
    closeDetail();
    if (onBrowse) onBrowse();
    else router.navigate({ pathname: '/(farmer)/suppliers', params: { section: 'products' } });
  };
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<OrderFilter>('All');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [sendingId, setSendingId] = useState<string | null>(null);
  const busy = !!sendingId || !!deletingId;

  const loadOrders = useCallback(async () => {
    if (!farmerId) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const fetched = await supplierOrdersService.getFarmerOrders(farmerId, controller.signal);
      if (pending.current !== controller) return;
      setOrders(fetched);
      setFailed(false);
    } catch (error) {
      if (pending.current !== controller) return;
      console.warn('[FarmerSupplyOrders] Load failed:', error);
      setFailed(true);
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [farmerId]);

  useFocusEffect(useCallback(() => {
    if (!farmerId) return;
    void loadOrders();
    const unsubscribe = supplierOrdersService.subscribeToSupplierOrders({ farmerId }, loadOrders);
    return () => {
      pending.current?.abort();
      pending.current = null;
      unsubscribe();
    };
  }, [farmerId, loadOrders]));

  const onRefresh = () => {
    setRefreshing(true);
    void loadOrders();
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = orders.length;
    const active = orders.filter((o) => o.status === 'New' || o.status === 'Packing').length;
    const delivered = orders.filter((o) => o.status === 'Completed').length;
    const totalSpent = orders
      .filter((o) => o.status !== 'Declined')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    return { total, active, delivered, totalSpent };
  }, [orders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    if (activeFilter === 'All') return orders;
    if (activeFilter === 'Pending') return orders.filter((o) => o.status === 'New');
    if (activeFilter === 'Packing') return orders.filter((o) => o.status === 'Packing');
    if (activeFilter === 'Delivered') return orders.filter((o) => o.status === 'Completed');
    if (activeFilter === 'Declined') return orders.filter((o) => o.status === 'Declined');
    return orders;
  }, [orders, activeFilter]);

  const filterTabs: OrderFilter[] = ['All', 'Pending', 'Packing', 'Delivered', 'Declined'];

  const getStatusBadge = (status: SupplierOrderStatus) => {
    switch (status) {
      case 'New':
        return {
          label: 'Pending',
          bg: isDark ? '#3D3008' : '#FEF3C7',
          text: isDark ? '#FBBF24' : '#B45309',
        };
      case 'Packing':
        return {
          label: 'Packing',
          bg: isDark ? '#0C2A4A' : '#E0F2FE',
          text: isDark ? '#60A5FA' : '#0369A1',
        };
      case 'Completed':
        return {
          label: 'Delivered',
          bg: isDark ? '#0F331E' : '#E8F5EA',
          text: isDark ? '#4ADE80' : '#2B7A42',
        };
      case 'Declined':
        return {
          label: 'Declined',
          bg: isDark ? '#3E1417' : '#FEE2E2',
          text: isDark ? '#F87171' : '#B91C1C',
        };
      default:
        return {
          label: status,
          bg: isDark ? '#26382B' : '#EAE7E0',
          text: isDark ? '#9CB3A0' : '#555',
        };
    }
  };

  const confirmResend = (item: SupplierOrderRequest) => {
    const id = item.dbId;
    if (!id || item.status !== 'Declined' || item.resentOrderId || busy) return;
    const summary = item.items.map(line => `${line.title} ? ${line.quantity}`).join('\n');
    AppAlert.alert(
      'Resend order?',
      `Send a new order to ${item.supplierName || 'the supplier'} with the same delivery details and notes?\n\n${summary}\nTotal: Rs. ${item.totalAmount.toLocaleString()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Resend Order',
          onPress: async () => {
            setSendingId(id);
            try {
              const resentOrderId = await supplierOrdersService.resendDeclinedFarmerOrder(id, item.totalAmount);
              setOrders(current => current.map(order => order.dbId === id ? { ...order, resentOrderId } : order));
              setActiveFilter('All');
              void loadOrders();
              AppAlert.alert('Order sent', 'Your new order is pending supplier approval.');
            } catch (error) {
              AppAlert.alert('Could not resend order', error instanceof Error ? error.message : 'Please try again.');
            } finally {
              setSendingId(null);
            }
          },
        },
      ]
    );
  };

  const confirmDelete = (item: SupplierOrderRequest) => {
    const id = item.dbId;
    if (!id || item.status !== 'Declined' || busy) return;
    AppAlert.alert('Delete order?', `Remove ${item.id} from My Orders? The supplier will keep their copy.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete Order',
        style: 'destructive',
        onPress: async () => {
          setDeletingId(id);
          try {
            await supplierOrdersService.removeDeclinedFarmerOrder(id);
            setOrders(current => current.filter(order => order.dbId !== id));
            void loadOrders();
          } catch {
            AppAlert.alert('Could not delete order', 'Refresh your orders and try again.');
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  const renderOrderItem = ({ item }: { item: SupplierOrderRequest }) => {
    const badge = getStatusBadge(item.status);
    const declined = item.status === 'Declined';
    const delivered = item.status === 'Completed';
    const deleteColor = isDark ? '#FCA5A5' : '#B42318';
    const firstItem = item.items?.[0];

    const orderId = item.dbId || item.id;
    const expanded = !declined && expandedId === orderId;
    const actionLabel = delivered ? 'Supplier Details' : 'Track Order';
    const openOrder = () => delivered ? setDetailId(orderId) : router.push({
      pathname: '/(farmer)/suppliers/orders/[id]',
      params: { id: orderId },
    });

    return (
      <View style={[styles.orderCard, isDark && styles.orderCardDark]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Order details for ${item.id}`}
          onPress={openOrder}
          activeOpacity={0.8}
        >
          {/* Card Header: Order ID & Status Badge */}
          <View style={styles.cardHeader}>
            <View style={styles.orderIdRow}>
              <MaterialCommunityIcons
                name="package-variant-closed"
                size={18}
                color={isDark ? '#4ADE80' : '#255D35'}
              />
              <Text style={[styles.orderIdText, isDark && styles.orderIdTextDark]}>
                {item.id}
              </Text>
              <Text style={[styles.orderTimeText, isDark && styles.orderTimeTextDark]}>
                • {item.timeAgo}
              </Text>
            </View>

            <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                {badge.label}
              </Text>
            </View>
          </View>

          {/* Supplier details */}
          <View style={styles.supplierRow}>
            <MaterialCommunityIcons name="storefront-outline" size={14} color={isDark ? '#7E9F85' : '#666'} />
            <Text style={[styles.supplierName, isDark && styles.supplierNameDark]}>
              {item.supplierName || 'Supplier'}
            </Text>
            {item.district && (
              <Text style={[styles.supplierDistrict, isDark && styles.supplierDistrictDark]}>
                ({item.district})
              </Text>
            )}
          </View>

          {/* Items Summary */}
          <View style={[styles.itemsContainer, isDark && styles.itemsContainerDark]}>
            {firstItem && (
              <View style={styles.itemRow}>
                <Image
                  source={
                    typeof firstItem.imageUrl === 'string'
                      ? { uri: firstItem.imageUrl }
                      : firstItem.imageUrl || require('../../../assets/images/supplier_seed_sack.jpg')
                  }
                  style={styles.itemThumb}
                />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.itemTitle, isDark && styles.itemTitleDark]} numberOfLines={1}>
                    {firstItem.title}
                  </Text>
                  <Text style={[styles.itemQty, isDark && styles.itemQtyDark]}>
                    Qty: {firstItem.quantity}
                    {item.items.length > 1 && ` (+${item.items.length - 1} more items)`}
                  </Text>
                </View>
              </View>
            )}
          </View>
        </TouchableOpacity>

        {/* Card Footer: Total Price & Chevron */}
        <View style={styles.cardFooter}>
          <View>
            <Text style={[styles.totalLabel, isDark && styles.totalLabelDark]}>Order Total</Text>
            <Text style={[styles.totalValue, isDark && styles.totalValueDark]}>
              Rs. {item.totalAmount.toLocaleString()}
            </Text>
          </View>

          {declined && item.resentOrderId ? (
            <Text style={[styles.viewDetailsText, isDark && styles.viewDetailsTextDark]}>Order resent</Text>
          ) : null}
          {!declined && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              style={[styles.viewDetailsBtn, styles.expandButton]}
              accessibilityState={{ expanded }}
              onPress={() => setExpandedId(current => current === orderId ? null : orderId)}
            >
              <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={isDark ? '#4ADE80' : '#255D35'} />
              <Text style={[styles.viewDetailsText, isDark && styles.viewDetailsTextDark]}>
                {actionLabel}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {expanded && !delivered && (
          <View style={[styles.detailsPanel, isDark && styles.detailsPanelDark]}>
            <Text style={[styles.detailHeading, isDark && styles.totalValueDark]}>
              {item.status === 'New' ? 'Waiting for supplier approval' : 'Supplier accepted your order'}
            </Text>
            {['Order placed', 'Packing', 'Delivered'].map((step, index) => {
              const packing = index === 1 && item.status === 'Packing';
              const reached = index === 0 || packing;
              return (
                <View key={step} style={styles.detailRow}>
                  <Feather
                    name={index === 0 ? 'check-circle' : packing ? 'package' : 'circle'}
                    size={16}
                    color={reached ? (isDark ? '#86EFAC' : '#21643B') : (isDark ? '#9EB3A5' : '#738378')}
                  />
                  <Text style={[styles.detailValue, isDark && styles.detailValueDark]}>
                    {step}
                    {index === 0 && item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : ''}
                    {packing ? ' · In progress' : index > 0 ? ' · Pending' : ''}
                  </Text>
                </View>
              );
            })}
            <View style={styles.detailRow}>
              <Feather name="truck" size={16} color={isDark ? '#A7DAB3' : '#356446'} />
              <Text style={[styles.detailValue, isDark && styles.detailValueDark]}>{item.deliveryMethod}</Text>
            </View>
          </View>
        )}
        {expanded && delivered && (
          <View style={[styles.detailsPanel, isDark && styles.detailsPanelDark]}>
            <Text style={[styles.detailHeading, isDark && styles.totalValueDark]}>
              {item.supplierName || 'Supplier'}
            </Text>
            {([
              { icon: 'user', value: item.supplierContact !== item.supplierName ? item.supplierContact : undefined },
              { icon: 'phone', value: item.supplierPhone || 'Phone number unavailable' },
              { icon: 'map-pin', value: item.supplierLocation || 'Location unavailable' },
            ] as const).map(({ icon, value }) => value ? (
              <View key={icon} style={styles.detailRow}>
                <Feather name={icon} size={15} color={isDark ? '#A7DAB3' : '#356446'} />
                <Text selectable style={[styles.detailValue, isDark && styles.detailValueDark]}>{value}</Text>
              </View>
            ) : null)}
          </View>
        )}
        {declined && (
          <View style={styles.declinedActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Delete order ${item.id}`}
              disabled={busy}
              style={[styles.viewDetailsBtn, styles.deleteButton]}
              onPress={event => {
                event.stopPropagation();
                confirmDelete(item);
              }}
            >
              <Feather name="trash-2" size={16} color={deleteColor} />
              <Text style={[styles.viewDetailsText, { color: deleteColor }]}>
                {deletingId === item.dbId ? 'Deleting…' : 'Delete Order'}
              </Text>
            </TouchableOpacity>
            {!item.resentOrderId && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Resend order ${item.id}`}
                disabled={busy}
                style={[styles.viewDetailsBtn, styles.resendButton]}
                onPress={event => {
                  event.stopPropagation();
                  confirmResend(item);
                }}
              >
                <Feather name="send" size={15} color="#FFFFFF" />
                <Text style={[styles.viewDetailsText, { color: '#FFFFFF' }]}>
                  {sendingId === item.dbId ? 'Sending?' : 'Resend Order'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <SupplierCatalogueHeader active="My Orders" onSwitch={onBrowse} />

      {/* Overview Stats Bar */}
      <View style={[styles.statsBar, isDark && styles.statsBarDark]}>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, isDark && styles.statNumberDark]}>{metrics.total}</Text>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Total Orders</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: '#0284C7' }]}>{metrics.active}</Text>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Active</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, { color: '#16A34A' }]}>{metrics.delivered}</Text>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Delivered</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, isDark && styles.statNumberDark]}>
            Rs. {(metrics.totalSpent / 1000).toFixed(0)}k
          </Text>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Total Spent</Text>
        </View>
      </View>

      {/* Filter Tabs */}
      <View style={styles.tabsContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={filterTabs}
          keyExtractor={(tab) => tab}
          contentContainerStyle={styles.tabsList}
          renderItem={({ item: tab }) => {
            const isSelected = activeFilter === tab;
            return (
              <TouchableOpacity
                style={[
                  styles.tabChip,
                  isDark && styles.tabChipDark,
                  isSelected && styles.tabChipSelected,
                  isSelected && isDark && styles.tabChipSelectedDark,
                ]}
                onPress={() => setActiveFilter(tab)}
              >
                <Text
                  style={[
                    styles.tabChipText,
                    isDark && styles.tabChipTextDark,
                    isSelected && styles.tabChipTextSelected,
                  ]}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Orders List */}
      {(!farmerId && !signingIn) || failed ? (
        <View style={styles.centerLoading}>
          <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
            {farmerId ? 'Could not load your orders' : 'Sign in to view your orders'}
          </Text>
          {farmerId && (
            <TouchableOpacity accessibilityRole="button" style={styles.browseButton} onPress={onRefresh} disabled={refreshing}>
              <Text style={styles.browseButtonText}>{refreshing ? 'Loading?' : 'Retry'}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={isDark ? '#4ADE80' : '#255D35'} />
          <Text style={[styles.loadingText, isDark && styles.loadingTextDark]}>
            Loading your supply orders...
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item.dbId || item.id}
          extraData={expandedId}
          renderItem={renderOrderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: occupiedHeight + 16 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={isDark ? '#4ADE80' : '#255D35'}
              colors={['#255D35']}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons
                name="package-variant"
                size={56}
                color={isDark ? '#3D5442' : '#B0BEC5'}
              />
              <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
                No orders found
              </Text>
              <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
                {activeFilter === 'All'
                  ? "You haven't placed any supply orders yet. Browse verified agricultural suppliers to get started."
                  : `You don't have any orders with status "${activeFilter}".`}
              </Text>
              <TouchableOpacity
                style={styles.browseButton}
                onPress={browseProducts}
              >
                <Feather name="shopping-bag" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.browseButtonText}>Browse Marketplace</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
      {detailId && (
        <AppModal visible animationType="slide" onRequestClose={closeDetail}>
          <FarmerSupplyOrderDetail
            id={detailId}
            onClose={closeDetail}
            onBrowse={browseProducts}
            beforeNavigate={closeDetail}
          />
        </AppModal>
      )}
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
  statsBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#E2E5DF',
    alignItems: 'center',
  },
  statsBarDark: {
    backgroundColor: '#162219',
    borderColor: '#24382A',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1C3723',
  },
  statNumberDark: {
    color: '#E8F5E9',
  },
  statLabel: {
    fontSize: 10,
    color: '#666',
    marginTop: 2,
  },
  statLabelDark: {
    color: '#9CB3A0',
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#EAE7E0',
  },
  tabsContainer: {
    marginTop: 10,
    marginBottom: 6,
  },
  tabsList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#EAE7E0',
  },
  tabChipDark: {
    backgroundColor: '#1B2C1F',
  },
  tabChipSelected: {
    backgroundColor: '#255D35',
  },
  tabChipSelectedDark: {
    backgroundColor: '#4ADE80',
  },
  tabChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#444',
  },
  tabChipTextDark: {
    color: '#9CB3A0',
  },
  tabChipTextSelected: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E8E2',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 5,
  },
  orderCardDark: {
    backgroundColor: '#162219',
    borderColor: '#24382A',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  orderIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  orderIdText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1C3723',
  },
  orderIdTextDark: {
    color: '#E8F5E9',
  },
  orderTimeText: {
    fontSize: 12,
    color: '#777',
  },
  orderTimeTextDark: {
    color: '#9CB3A0',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  supplierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  supplierName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#255D35',
  },
  supplierNameDark: {
    color: '#4ADE80',
  },
  supplierDistrict: {
    fontSize: 12,
    color: '#777',
  },
  supplierDistrictDark: {
    color: '#8CA592',
  },
  itemsContainer: {
    backgroundColor: '#F7F9F6',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  itemsContainerDark: {
    backgroundColor: '#1A291E',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemThumb: {
    width: 40,
    height: 40,
    borderRadius: 6,
    backgroundColor: '#EAE7E0',
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#222',
  },
  itemTitleDark: {
    color: '#E8F5E9',
  },
  itemQty: {
    fontSize: 11,
    color: '#666',
    marginTop: 2,
  },
  itemQtyDark: {
    color: '#9CB3A0',
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0EFEA',
  },
  totalLabel: {
    fontSize: 11,
    color: '#777',
  },
  totalLabelDark: {
    color: '#9CB3A0',
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1C3723',
  },
  totalValueDark: {
    color: '#4ADE80',
  },
  viewDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailsPanel: { marginTop: 10, padding: 14, gap: 10, borderRadius: 12, backgroundColor: '#EFF6EF' },
  detailsPanelDark: { backgroundColor: '#203B2B' },
  detailHeading: { color: '#1C3723', fontSize: 15, fontWeight: '700' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailValue: { flex: 1, color: '#365240', fontSize: 14 },
  detailValueDark: { color: '#E2F2E6' },
  expandButton: { minHeight: 44, paddingHorizontal: 6 },
  declinedActions: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 10,
  },
  resendButton: {
    minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#255D35',
  },
  deleteButton: { minHeight: 44, paddingHorizontal: 6 },
  viewDetailsText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#255D35',
  },
  viewDetailsTextDark: {
    color: '#4ADE80',
  },
  centerLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  loadingText: {
    fontSize: 14,
    color: '#555',
    marginTop: 12,
  },
  loadingTextDark: {
    color: '#9CB3A0',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#444',
    marginTop: 12,
  },
  emptyTitleDark: {
    color: '#C0D5C5',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#777',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  emptySubtitleDark: {
    color: '#7E9F85',
  },
  browseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#255D35',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 16,
  },
  browseButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
