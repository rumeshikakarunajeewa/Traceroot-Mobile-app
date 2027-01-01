import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDarkMode } from '../../store/uiStore';
import { useAuth } from '../../store/authStore';
import { messagesService } from '../../services/messages.service';

const BAR_HEIGHT = 72;

export function useBuyerTabBarLayout() {
  const { bottom } = useSafeAreaInsets();
  const bottomMargin = Platform.OS === 'ios' ? Math.max(bottom, 16) : 20;
  return { bottomMargin, totalHeight: BAR_HEIGHT + bottomMargin };
}

export interface BuyerBottomTabBarProps {
  state?: any;
  navigation?: any;
  emitter?: any;
  navigateToTab?: (routeKey: string) => void;
  descriptors?: Record<string, any>;
  insets?: any;
  [key: string]: any;
}

interface TabConfig {
  name: string;
  routePath: string;
  label: string;
  badge?: number;
  iconName: keyof typeof MaterialCommunityIcons.glyphMap;
  focusedIconName?: keyof typeof MaterialCommunityIcons.glyphMap;
  size?: number;
}

const BUYER_TABS: TabConfig[] = [
  {
    name: 'index',
    routePath: '/(buyer)',
    label: 'Home',
    iconName: 'home',
    focusedIconName: 'home',
    size: 24,
  },
  {
    name: 'explore',
    routePath: '/(buyer)/explore',
    label: 'Market',
    iconName: 'storefront-outline',
    focusedIconName: 'storefront',
    size: 22,
  },
  {
    name: 'orders',
    routePath: '/(buyer)/orders',
    label: 'Orders',
    iconName: 'basket-outline',
    focusedIconName: 'basket',
    size: 22,
  },
  {
    name: 'messages',
    routePath: '/(buyer)/messages',
    label: 'Messages',
    iconName: 'chat-outline',
    focusedIconName: 'chat',
    size: 22,
  },
  {
    name: 'profile',
    routePath: '/(buyer)/profile',
    label: 'Profile',
    iconName: 'account-cowboy-hat-outline',
    focusedIconName: 'account-cowboy-hat',
    size: 24,
  },
];

export const BuyerBottomTabBar: React.FC<BuyerBottomTabBarProps> = ({
  state,
  navigation,
  emitter,
  navigateToTab,
}) => {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const { bottomMargin } = useBuyerTabBarLayout();

  useEffect(() => {
    const uid = user?.id;
    if (!uid) {
      return;
    }

    let mounted = true;
    const refreshUnread = () => {
      messagesService.getUnreadCount(uid).then((cnt) => {
        if (mounted) setUnreadCount(cnt);
      });
    };

    refreshUnread();
    const unsubscribe = messagesService.subscribeToMessages(uid, () => {
      refreshUnread();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [user?.id]);

  const activeRoute = state?.routes?.[state?.index];
  const currentRouteName = activeRoute?.name || '';
  const nestedRouteName =
    activeRoute?.state?.routes?.[activeRoute?.state?.index ?? 0]?.name;

  // Hide floating tab bar inside full-screen chat view and contact selector
  if (
    currentRouteName === 'messages/[userId]' ||
    (currentRouteName === 'messages' &&
      (nestedRouteName === '[userId]' || nestedRouteName === 'select'))
  ) {
    return null;
  }

  return (
    <View style={styles.outerWrapper} pointerEvents="box-none">
      <View
        style={[
          styles.barContainer,
          isDark && styles.barContainerDark,
          { marginBottom: bottomMargin },
        ]}
      >
        {BUYER_TABS.map((tab) => {
          // Find matching route in navigator routes (e.g. 'explore', 'explore/index')
          const matchingRouteIndex = state?.routes?.findIndex((r: { name: string }) => {
            if (tab.name === 'index') {
              return r.name === 'index';
            }
            return (
              r.name === tab.name ||
              r.name === `${tab.name}/index` ||
              r.name.startsWith(`${tab.name}/`)
            );
          });

          const matchingRoute =
            matchingRouteIndex !== undefined && matchingRouteIndex >= 0
              ? state?.routes?.[matchingRouteIndex]
              : null;

          // Check if this tab is currently the active tab
          const isFocused =
            tab.name === 'index'
              ? currentRouteName === 'index'
              : currentRouteName === tab.name ||
              currentRouteName === `${tab.name}/index` ||
              currentRouteName.startsWith(`${tab.name}/`);

          const activeColor = '#FFFFFF';
          const inactiveColor = '#8A9E8D'; // Soft sage green matching design screenshot
          const color = isFocused ? activeColor : inactiveColor;
          const iconToRender = isFocused
            ? tab.focusedIconName || tab.iconName
            : tab.iconName;

          const handlePress = () => {
            let defaultPrevented = false;

            if (matchingRoute) {
              try {
                if (emitter?.emit) {
                  const event = emitter.emit({
                    type: 'tabPress',
                    target: matchingRoute.key,
                    canPreventDefault: true,
                  });
                  defaultPrevented = !!event?.defaultPrevented;
                } else if (navigation?.emit) {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: matchingRoute.key,
                    canPreventDefault: true,
                  });
                  defaultPrevented = !!event?.defaultPrevented;
                }
              } catch {
                defaultPrevented = false;
              }
            }

            if (!isFocused && !defaultPrevented) {
              if (navigateToTab && matchingRoute?.key) {
                navigateToTab(matchingRoute.key);
              } else if (navigation?.navigate && matchingRoute?.name) {
                navigation.navigate(matchingRoute.name);
              } else {
                router.push(tab.routePath as any);
              }
            }
          };

          const handleLongPress = () => {
            if (matchingRoute) {
              try {
                if (emitter?.emit) {
                  emitter.emit({
                    type: 'tabLongPress',
                    target: matchingRoute.key,
                  });
                } else if (navigation?.emit) {
                  navigation.emit({
                    type: 'tabLongPress',
                    target: matchingRoute.key,
                  });
                }
              } catch {
                // Ignore
              }
            }
          };

          return (
            <TouchableOpacity
              key={tab.name}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={tab.label}
              onPress={handlePress}
              onLongPress={handleLongPress}
              activeOpacity={0.75}
              style={styles.tabItem}
            >
              {/* Icon Container with Optional Badge */}
              <View style={styles.iconWrapper}>
                <MaterialCommunityIcons
                  name={iconToRender}
                  size={tab.size || 22}
                  color={color}
                />

                {(tab.name === 'messages' ? unreadCount > 0 : tab.badge !== undefined && tab.badge > 0) && (
                  <View style={styles.badgePill}>
                    <Text style={styles.badgeNumber}>
                      {tab.name === 'messages' ? unreadCount : tab.badge}
                    </Text>
                  </View>
                )}
              </View>

              {/* Tab Title Label */}
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color,
                    fontWeight: isFocused ? '600' : '500',
                  },
                ]}
              >
                {tab.label}
              </Text>

              {/* Orange Active Indicator Dash Under Label */}
              <View
                style={[
                  styles.indicatorDash,
                  { backgroundColor: isFocused ? '#E66E26' : 'transparent' },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  barContainer: {
    flexDirection: 'row',
    width: '92%',
    maxWidth: 420,
    height: BAR_HEIGHT,
    backgroundColor: '#1D3724', // Deep hunter/forest green matching the uploaded image
    borderRadius: 36, // Fully rounded floating pill / capsule
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 8,
  },
  barContainerDark: {
    backgroundColor: '#112215',
    borderWidth: 1,
    borderColor: '#223826',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    paddingTop: 8,
  },
  iconWrapper: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 2,
  },
  badgePill: {
    position: 'absolute',
    top: -3,
    right: -7,
    backgroundColor: '#E66722', // Vibrant orange notification badge
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#1D3724', // Matches capsule background
  },
  badgeNumber: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  tabLabel: {
    fontSize: 11.5,
    letterSpacing: 0.1,
  },
  indicatorDash: {
    width: 14,
    height: 3.5,
    borderRadius: 2,
    marginTop: 2.5,
  },
});
