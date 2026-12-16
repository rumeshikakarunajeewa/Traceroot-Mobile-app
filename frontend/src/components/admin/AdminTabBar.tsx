import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useDarkMode } from '@/store/uiStore';

export interface AdminTabBarProps {
<<<<<<< HEAD
  activeTab?: 'overview' | 'users' | 'records' | 'reports' | 'profile';
=======
  activeTab?: 'overview' | 'users' | 'records' | 'reports';
>>>>>>> origin/main
}

/**
 * Bottom tab bar for the Admin panel.
<<<<<<< HEAD
 * Represents the 5-tab shell matching the design reference:
 * [Overview] [Users] [Records] [Reports] [Profile]
 *
 * Enables five-way navigation between:
=======
 * Provides navigation between Overview, Users, Records and Reports.
 *
 * Enables navigation between:
>>>>>>> origin/main
 * - Overview (/(admin))
 * - Users (/(admin)/users)
 * - Records (/(admin)/records)
 * - Reports (/(admin)/reports)
<<<<<<< HEAD
 * - Profile (/(admin)/profile)
=======
>>>>>>> origin/main
 */
export const AdminTabBar: React.FC<AdminTabBarProps> = ({ activeTab = 'overview' }) => {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const bottomMargin = Math.max(insets.bottom, Platform.OS === 'ios' ? 12 : 16);

<<<<<<< HEAD
  const navigateTo = (tab: 'overview' | 'users' | 'records' | 'reports' | 'profile') => {
=======
  const navigateTo = (tab: 'overview' | 'users' | 'records' | 'reports') => {
>>>>>>> origin/main
    if (tab === activeTab) return;
    if (tab === 'overview') {
      router.replace('/(admin)' as any);
    } else if (tab === 'users') {
      router.replace('/(admin)/users' as any);
    } else if (tab === 'records') {
      router.replace('/(admin)/records' as any);
    } else if (tab === 'reports') {
      router.replace('/(admin)/reports' as any);
<<<<<<< HEAD
    } else if (tab === 'profile') {
      router.replace('/(admin)/profile' as any);
=======
>>>>>>> origin/main
    }
  };

  return (
    <View style={styles.outerWrapper} pointerEvents="box-none">
      <View style={[styles.barContainer, isDark && styles.barContainerDark, { marginBottom: bottomMargin }]}>
        {/* Tab 1: Overview */}
        <TouchableOpacity
          style={styles.tabItem}
          activeOpacity={0.8}
          onPress={() => navigateTo('overview')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'overview' }}
          accessibilityLabel="Overview tab"
        >
          <MaterialCommunityIcons
            name="view-dashboard"
            size={22}
            color={activeTab === 'overview' ? '#FFFFFF' : '#88A38E'}
          />
          <Text style={[styles.tabLabel, activeTab === 'overview' && styles.tabLabelActive]}>
            Overview
          </Text>
          <View style={activeTab === 'overview' ? styles.activeIndicator : styles.inactiveIndicator} />
        </TouchableOpacity>

        {/* Tab 2: Users */}
        <TouchableOpacity
          style={styles.tabItem}
          activeOpacity={0.8}
          onPress={() => navigateTo('users')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'users' }}
          accessibilityLabel="Users tab"
        >
          <Feather
            name="users"
            size={20}
            color={activeTab === 'users' ? '#FFFFFF' : '#88A38E'}
          />
          <Text style={[styles.tabLabel, activeTab === 'users' && styles.tabLabelActive]}>
            Users
          </Text>
          <View style={activeTab === 'users' ? styles.activeIndicator : styles.inactiveIndicator} />
        </TouchableOpacity>

        {/* Tab 3: Records */}
        <TouchableOpacity
          style={styles.tabItem}
          activeOpacity={0.8}
          onPress={() => navigateTo('records')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'records' }}
          accessibilityLabel="Records tab"
        >
          <MaterialCommunityIcons
            name="file-document-outline"
            size={20}
            color={activeTab === 'records' ? '#FFFFFF' : '#88A38E'}
          />
          <Text style={[styles.tabLabel, activeTab === 'records' && styles.tabLabelActive]}>
            Records
          </Text>
          <View style={activeTab === 'records' ? styles.activeIndicator : styles.inactiveIndicator} />
        </TouchableOpacity>

        {/* Tab 4: Reports */}
        <TouchableOpacity
          style={styles.tabItem}
          activeOpacity={0.8}
          onPress={() => navigateTo('reports')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'reports' }}
          accessibilityLabel="Reports tab"
        >
          <MaterialCommunityIcons
            name="chart-bar"
            size={20}
            color={activeTab === 'reports' ? '#FFFFFF' : '#88A38E'}
          />
          <Text style={[styles.tabLabel, activeTab === 'reports' && styles.tabLabelActive]}>
            Reports
          </Text>
          <View style={activeTab === 'reports' ? styles.activeIndicator : styles.inactiveIndicator} />
        </TouchableOpacity>

<<<<<<< HEAD
        {/* Tab 5: Profile */}
        <TouchableOpacity
          style={styles.tabItem}
          activeOpacity={0.8}
          onPress={() => navigateTo('profile')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'profile' }}
          accessibilityLabel="Profile tab"
        >
          <MaterialCommunityIcons
            name="account-cowboy-hat-outline"
            size={22}
            color={activeTab === 'profile' ? '#FFFFFF' : '#88A38E'}
          />
          <Text style={[styles.tabLabel, activeTab === 'profile' && styles.tabLabelActive]}>
            Profile
          </Text>
          <View style={activeTab === 'profile' ? styles.activeIndicator : styles.inactiveIndicator} />
        </TouchableOpacity>
=======
>>>>>>> origin/main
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
    backgroundColor: '#183821',
    width: '92%',
    height: 64,
    borderRadius: 34,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  barContainerDark: {
    backgroundColor: '#142517',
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
  tabLabel: {
    fontSize: 10,
    marginTop: 2,
    color: '#88A38E',
    fontWeight: '500',
  },
  tabLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  activeIndicator: {
    width: 16,
    height: 3.5,
    borderRadius: 1.75,
    marginTop: 3,
    backgroundColor: '#E57338',
  },
  inactiveIndicator: {
    width: 16,
    height: 3.5,
    borderRadius: 1.75,
    marginTop: 3,
    backgroundColor: 'transparent',
  },
});
