import React from 'react';
import { Tabs } from 'expo-router';
import { FarmerBottomTabBar } from '../../src/components/farmer/FarmerBottomTabBar';
import { useDarkMode } from '../../src/store/uiStore';
import { useRoleGuard } from '../../src/hooks/useRoleGuard';

export default function FarmerLayout() {
  useRoleGuard('farmer');
  const [isDark] = useDarkMode();

  return (
    <Tabs
      tabBar={(props) => <FarmerBottomTabBar {...props} />}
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
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
        }}
      />
      <Tabs.Screen
        name="crops"
        options={{
          title: 'Crops',
        }}
      />
      <Tabs.Screen
        name="marketplace/index"
        options={{
          title: 'Marketplace',
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
        }}
      />
      {/* Subroutes rendered without bottom bar */}
      <Tabs.Screen name="harvests/index" />
      <Tabs.Screen name="harvests/new" />
      <Tabs.Screen name="harvests/[id]" />
      <Tabs.Screen name="harvests/[id]/stage" />
      <Tabs.Screen name="buyers/[id]" options={{ href: null }} />
      <Tabs.Screen name="orders/[id]" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="contracts" />
      <Tabs.Screen name="suppliers" options={{ href: null }} />
      <Tabs.Screen name="buybacks" options={{ href: null, title: 'Buybacks' }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
        }}
      />
      <Tabs.Screen
        name="buyers/index"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
