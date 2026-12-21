import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useDarkMode } from '../../store/uiStore';
import { useAuth } from '../../store/authStore';
import { messagesService } from '../../services/messages.service';
import { ordersService } from '../../services/orders.service';
import { supabase } from '../../lib/supabase';

export interface FarmerBottomTabBarProps {
  state?: any;
  navigation?: any;
  emitter?: any;
  navigateToTab?: (routeKey: string) => void;
  descriptors?: Record<string, any>;
  [key: string]: any;
}

export const FarmerBottomTabBar: React.FC<FarmerBottomTabBarProps> = ({
  state,
  navigation,
  emitter,
  navigateToTab,
}) => {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const insets = useSafeAreaInsets();
  const bottomMargin = Platform.OS === 'ios' ? Math.max(insets.bottom, 12) : 16;

  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;

    let mounted = true;
    const refreshUnread = () => {
      messagesService.getUnreadCount(uid).then((cnt) => {
        if (mounted) setUnreadMessagesCount(cnt);
      });
    };

    refreshUnread();
    const unsubscribe = messagesService.subscribeToMessages(uid, () => {
      refreshUnread();
    });

    const refreshOrdersCount = () => {
      supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('farmer_id', uid)
        .eq('status', 'new')
        .then(({ count, error }) => {
          if (mounted && !error && typeof count === 'number') {
            setNewOrdersCount(count);
          }
        });
    };

    refreshOrdersCount();
    const unsubscribeOrders = ordersService.subscribeToOrders({ farmerId: uid }, () => {
      if (mounted) refreshOrdersCount();
    });

    return () => {
      mounted = false;
      unsubscribe();
      unsubscribeOrders();
    };
  }, [user?.id]);

  const activeRoute = state?.routes?.[state?.index];
  const currentRouteName = activeRoute?.name;
  const nestedRouteName =
    activeRoute?.state?.routes?.[activeRoute?.state?.index ?? 0]?.name;

  const navigateTab = (routeName: string) => {
    const route = state?.routes?.find(
      (r: any) => r.name === routeName || r.name === `${routeName}/index`
    );
    
    let defaultPrevented = false;
    if (route) {
      try {
        if (emitter?.emit) {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          defaultPrevented = !!event?.defaultPrevented;
        } else if (navigation?.emit) {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          defaultPrevented = !!event?.defaultPrevented;
        }
      } catch {
        defaultPrevented = false;
      }
    }

    if (!defaultPrevented) {
      if (navigateToTab && route?.key) {
        navigateToTab(route.key);
      } else if (navigation?.navigate && route) {
        navigation.navigate(route.name);
      } else {
        router.push(`/${routeName === 'index' ? '' : routeName}` as any);
      }
    }
  };

  const isHomeFocused =
    currentRouteName === 'index' ||
    currentRouteName === 'harvests/[id]' ||
    currentRouteName === 'harvests/[id]/stage';
  const isCropsFocused = currentRouteName === 'crops';

  const isMarketplaceFocused =
    currentRouteName === 'marketplace' || currentRouteName === 'marketplace/index';
  const isOrdersFocused = currentRouteName === 'orders';
  const isMessagesFocused =
    currentRouteName === 'messages' || currentRouteName === 'messages/index';

  // Render floating tab bar on main tabs, farming journey, and stage details
  const isTabScreen = [
    'index',
    'crops',
    'suppliers',
    'suppliers/index',
    'marketplace/index',
    'marketplace',
    'orders',
    'messages',
    'messages/index',
    'harvests/[id]',
    'harvests/[id]/stage',
    'profile',
    'profile/index',
  ].includes(currentRouteName);
  const isMessagesSubscreen =
    currentRouteName === 'messages' &&
    (nestedRouteName === '[userId]' || nestedRouteName === 'select');
  const editingProfile = currentRouteName === 'profile' && nestedRouteName === 'edit';
  if (!isTabScreen || isMessagesSubscreen || editingProfile) {
    return null;
  }

  return (
    <View style={styles.outerWrapper} pointerEvents="box-none">
      <View style={[styles.barContainer, isDark && styles.barContainerDark, { marginBottom: bottomMargin }]}>
        {/* Tab 1: Home */}
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => navigateTab('index')}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons
            name={isHomeFocused ? 'home' : 'home-outline'}
            size={22}
            color={isHomeFocused ? '#FFFFFF' : '#88A38E'}
          />
          <Text
            style={[
              styles.tabLabel,
              { color: isHomeFocused ? '#FFFFFF' : '#88A38E', fontWeight: isHomeFocused ? '700' : '500' },
            ]}
          >
            Home
          </Text>
          {/* Orange active indicator dash */}
          <View
            style={[
              styles.activeIndicator,
              { backgroundColor: isHomeFocused ? '#E57338' : 'transparent' },
            ]}
          />
        </TouchableOpacity>

        {/* Tab 2: Crops */}
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => navigateTab('crops')}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons
            name="sprout"
            size={20}
            color={isCropsFocused ? '#FFFFFF' : '#88A38E'}
          />
          <Text
            style={[
              styles.tabLabel,
              { color: isCropsFocused ? '#FFFFFF' : '#88A38E', fontWeight: isCropsFocused ? '700' : '500' },
            ]}
          >
            Crops
          </Text>
          <View
            style={[
              styles.activeIndicator,
              { backgroundColor: isCropsFocused ? '#E57338' : 'transparent' },
            ]}
          />
        </TouchableOpacity>

        {/* Tab 3: Marketplace */}
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => navigateTab('marketplace/index')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Marketplace"
          accessibilityState={{ selected: isMarketplaceFocused }}
        >
          <MaterialCommunityIcons
            name={isMarketplaceFocused ? 'storefront' : 'storefront-outline'}
            size={20}
            color={isMarketplaceFocused ? '#FFFFFF' : '#88A38E'}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.tabLabel,
              {
                color: isMarketplaceFocused ? '#FFFFFF' : '#88A38E',
                fontWeight: isMarketplaceFocused ? '700' : '500',
                fontSize: 9,
              },
            ]}
          >
            Marketplace
          </Text>
          <View
            style={[
              styles.activeIndicator,
              { backgroundColor: isMarketplaceFocused ? '#E57338' : 'transparent' },
            ]}
          />
        </TouchableOpacity>

        {/* Tab 4: Orders (with badge '2') */}
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => navigateTab('orders')}
          activeOpacity={0.7}
        >
          <View style={styles.iconWithBadge}>
            <MaterialCommunityIcons
              name={isOrdersFocused ? 'basket' : 'basket-outline'}
              size={20}
              color={isOrdersFocused ? '#FFFFFF' : '#88A38E'}
            />
            {newOrdersCount > 0 && (
              <View style={styles.badgePill}>
                <Text style={styles.badgeText}>{newOrdersCount}</Text>
              </View>
            )}
          </View>
          <Text
            style={[
              styles.tabLabel,
              { color: isOrdersFocused ? '#FFFFFF' : '#88A38E', fontWeight: isOrdersFocused ? '700' : '500' },
            ]}
          >
            Orders
          </Text>
          <View
            style={[
              styles.activeIndicator,
              { backgroundColor: isOrdersFocused ? '#E57338' : 'transparent' },
            ]}
          />
        </TouchableOpacity>

        {/* Tab 5: Messages (with badge '1') */}
        <TouchableOpacity
          style={styles.tabItem}
          onPress={() => navigateTab('messages')}
          activeOpacity={0.7}
        >
          <View style={styles.iconWithBadge}>
            <MaterialCommunityIcons
              name={isMessagesFocused ? 'chat' : 'chat-outline'}
              size={20}
              color={isMessagesFocused ? '#FFFFFF' : '#88A38E'}
            />
            {unreadMessagesCount > 0 && (
              <View style={styles.badgePill}>
                <Text style={styles.badgeText}>{unreadMessagesCount}</Text>
              </View>
            )}
          </View>
          <Text
            style={[
              styles.tabLabel,
              { color: isMessagesFocused ? '#FFFFFF' : '#88A38E', fontWeight: isMessagesFocused ? '700' : '500' },
            ]}
          >
            Messages
          </Text>
          <View
            style={[
              styles.activeIndicator,
              { backgroundColor: isMessagesFocused ? '#E57338' : 'transparent' },
            ]}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 999,
  },
  barContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#183821', // Dark curved pill matching screenshot
    width: '92%',
    height: 64,
    borderRadius: 34,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 8,
  },
  barContainerDark: {
    backgroundColor: '#18271C',
    borderColor: '#283D2C',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.45,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
  },
  iconWithBadge: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    position: 'absolute',
    top: -5,
    right: -10,
    backgroundColor: '#E86629', // Orange notification pill badge
    borderRadius: 8,
    minWidth: 15,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 2,
  },
  activeIndicator: {
    width: 14,
    height: 3,
    borderRadius: 1.5,
    marginTop: 2,
  },
});
