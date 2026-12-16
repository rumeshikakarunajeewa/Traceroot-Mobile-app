import React from 'react';
import { Tabs } from 'expo-router';
import { BuyerBottomTabBar } from '@/components/buyer/BuyerBottomTabBar';
import { useDarkMode } from '@/store/uiStore';
import { useRoleGuard } from '@/hooks/useRoleGuard';

export default function BuyerTabsLayout() {
  useRoleGuard('buyer');
  const [isDark] = useDarkMode();

  return (
    <Tabs
      tabBar={(props) => <BuyerBottomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: isDark ? '#0E1710' : '#F5F2EB',
        },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
        },
      }}
    >
      {/* Hidden QR Scanner Screen */}
      <Tabs.Screen
        name="scan-qr"
        options={{
          href: null,
        }}
      />

      {/* 1. Home Screen */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
        }}
      />

      {/* 2. Market Screen (Explore) */}
      <Tabs.Screen
        name="explore/index"
        options={{
          title: 'Market',
        }}
      />

      {/* 3. Orders Screen */}
      <Tabs.Screen
        name="orders/index"
        options={{
          title: 'Orders',
        }}
      />

      {/* 4. Messages Screen */}
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
        }}
      />

      {/* 5. Profile Screen */}
      <Tabs.Screen
        name="profile/index"
        options={{
          title: 'Profile',
        }}
      />

      {/* Contracts subflow - hidden from bottom tabs */}
      <Tabs.Screen
        name="contracts/index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="contracts/new"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="contracts/[id]"
        options={{
          href: null,
        }}
      />

      <Tabs.Screen
        name="notifications"
        options={{
          href: null,
        }}
      />

      {/* Nested details - hidden from bottom tabs */}
      <Tabs.Screen
        name="explore/farmer/[id]"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="explore/farmer/[id]/harvest/[harvestId]"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="orders/[id]"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}