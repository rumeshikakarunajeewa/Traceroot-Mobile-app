import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ImageBackground,
  Image,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import { MemberHistory } from '@/components/admin/MemberHistory';
import { MemberDetails } from '@/components/admin/MemberDetails';
import { useAdminMembers } from '@/hooks/useAdminMembers';
import type { AdminMemberItem } from '@/services/admin.service';
import { UserRole } from '@/types/auth.types';

type RoleFilterOption = 'all' | 'farmer' | 'buyer' | 'supplier';

const ROLE_FILTERS: { label: string; value: RoleFilterOption }[] = [
  { label: 'All', value: 'all' },
  { label: 'Farmers', value: 'farmer' },
  { label: 'Buyers', value: 'buyer' },
  { label: 'Suppliers', value: 'supplier' },
];

type MemberRole = 'farmer' | 'buyer' | 'supplier';

/** The three groups "All members" is split into, in display order. */
const ROLE_GROUPS: {
  role: MemberRole;
  label: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  tint: string;
  countKey: 'farmers' | 'buyers' | 'suppliers';
}[] = [
  { role: 'farmer', label: 'Farmers', icon: 'sprout', tint: '#2E7D32', countKey: 'farmers' },
  { role: 'buyer', label: 'Buyers', icon: 'crown-outline', tint: '#D97706', countKey: 'buyers' },
  { role: 'supplier', label: 'Suppliers', icon: 'storefront-outline', tint: '#854D0E', countKey: 'suppliers' },
];

/** Shows "—" until the first load arrives, then a grouped number. */
function formatCount(value: number | undefined): string {
  return value === undefined ? '—' : value.toLocaleString();
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function roleLabel(role: UserRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function timeAgo(iso: string | undefined): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function AdminUsersScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<RoleFilterOption>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<'details' | 'history'>('details');
  const [collapsedGroups, setCollapsedGroups] = useState<Partial<Record<MemberRole, boolean>>>({});

  const { data, isLoading, isRefreshing, isLive, error, refresh, changeVersion } = useAdminMembers(
    selectedFilter,
    searchQuery
  );
  const counts = data?.counts;
  const members = data?.members ?? [];
  const hasFilters = searchQuery.trim().length > 0 || selectedFilter !== 'all';

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedFilter('all');
  };

  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case 'farmer':
        return <MaterialCommunityIcons name="sprout" size={13} color="#2E7D32" />;
      case 'buyer':
        return <MaterialCommunityIcons name="crown-outline" size={13} color="#D97706" />;
      case 'supplier':
        return <MaterialCommunityIcons name="storefront-outline" size={13} color="#854D0E" />;
      default:
        return <MaterialCommunityIcons name="account-outline" size={13} color="#6B7E6C" />;
    }
  };

  const renderStatusPill = (member: AdminMemberItem) => {
    if (member.role !== 'supplier') return null;
    if (member.isVerified) {
      return (
        <View style={styles.activeStatusPill}>
          <View style={styles.activeDot} />
          <Text style={styles.activeStatusText}>Verified</Text>
        </View>
      );
    }
    if (member.hasPendingVerification) {
      return (
        <View style={[styles.activeStatusPill, styles.pendingPill]}>
          <View style={[styles.activeDot, styles.pendingDot]} />
          <Text style={[styles.activeStatusText, styles.pendingText]}>Pending</Text>
        </View>
      );
    }
    return (
      <View style={[styles.activeStatusPill, styles.unverifiedPill]}>
        <View style={[styles.activeDot, styles.unverifiedDot]} />
        <Text style={[styles.activeStatusText, styles.unverifiedText]}>Unverified</Text>
      </View>
    );
  };

  const renderEmpty = () => {
    let icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] = 'account-search-outline';
    let title = 'No Members Found';
    let subtitle = '';

    if (!data && isLoading) {
      icon = 'progress-clock';
      title = 'Loading Members…';
      subtitle = 'Fetching registered members.';
    } else if (!data && error) {
      icon = 'alert-circle-outline';
      title = "Couldn't Load Members";
      subtitle = `${error}. Pull down to retry.`;
    } else if (hasFilters) {
      subtitle = `No members matched${searchQuery.trim() ? ` "${searchQuery.trim()}"` : ''}${
        selectedFilter !== 'all' ? ` in ${selectedFilter}s` : ''
      }.`;
    } else {
      title = 'No Members Yet';
      subtitle = 'Farmers, buyers and suppliers will appear here as soon as they register.';
    }

    return (
      <View style={[styles.emptyStateCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
        <MaterialCommunityIcons name={icon} size={38} color={isDark ? '#A2BBA6' : '#88A38E'} />
        <Text style={[styles.emptyStateTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>{title}</Text>
        <Text style={[styles.emptyStateSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>{subtitle}</Text>
        {data && hasFilters && (
          <TouchableOpacity
            style={styles.resetButton}
            onPress={handleClearFilters}
            accessibilityLabel="Clear search and role filters"
          >
            <Text style={styles.resetButtonText}>Clear Filters</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0E1710' : '#F8F5F0' }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 120,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
      >
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.subHeaderRow}>
              <MaterialCommunityIcons
                name="account-group-outline"
                size={14}
                color={isDark ? '#A2BBA6' : '#6B7E6C'}
              />
              <Text style={[styles.subHeaderSubtitle, { color: isDark ? '#A2BBA6' : '#6B7E6C' }]}>
                TraceRoot community
              </Text>
            </View>
            <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>Users</Text>
          </View>

          {/* Realtime connection status */}
          <View style={[styles.livePill, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
            <View style={[styles.liveDot, isLive && styles.liveDotOn]} />
            <Text style={[styles.livePillText, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
              {isLive ? 'Live' : 'Connecting…'}
            </Text>
          </View>
        </View>

        {/* Farm-Image Summary Hero Card */}
        <View style={styles.heroCardContainer}>
          <ImageBackground
            source={require('@/assets/images/farm_card_bg.jpg')}
            style={styles.heroCardBackground}
            imageStyle={styles.heroCardImage}
          >
            <LinearGradient
              colors={['rgba(16, 40, 22, 0.45)', 'rgba(10, 25, 14, 0.85)']}
              style={styles.heroGradient}
            >
              {/* Member Metric */}
              <View style={styles.heroTopRow}>
                <Text style={styles.memberMetricLabel}>Registered members</Text>
                <View style={styles.memberMetricRow}>
                  <Text style={styles.memberCountNumber}>{formatCount(counts?.total)}</Text>
                  {counts && (
                    <Text style={styles.memberCountSubtext}>
                      {counts.joinedLast7Days > 0
                        ? `+${counts.joinedLast7Days} this week`
                        : `${counts.suppliers.toLocaleString()} suppliers`}
                    </Text>
                  )}
                </View>
              </View>

              {/* Roles Breakdown Shelf */}
              <View style={styles.rolesShelf}>
                <View style={styles.roleStatCol}>
                  <MaterialCommunityIcons name="sprout" size={15} color="#A6C0A1" />
                  <Text style={styles.roleStatNumber}>{formatCount(counts?.farmers)}</Text>
                  <Text style={styles.roleStatLabel}>Farmers</Text>
                </View>
                <View style={styles.roleStatCol}>
                  <MaterialCommunityIcons name="crown-outline" size={15} color="#A6C0A1" />
                  <Text style={styles.roleStatNumber}>{formatCount(counts?.buyers)}</Text>
                  <Text style={styles.roleStatLabel}>Buyers</Text>
                </View>
                <View style={styles.roleStatCol}>
                  <MaterialCommunityIcons name="storefront-outline" size={15} color="#A6C0A1" />
                  <Text style={styles.roleStatNumber}>{formatCount(counts?.suppliers)}</Text>
                  <Text style={styles.roleStatLabel}>Suppliers</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        {/* "All members" Section */}
        <View style={styles.sectionContainer}>
          <Text style={[styles.sectionTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>All members</Text>
          <Text style={[styles.sectionSubtitle, { color: isDark ? '#A2BBA6' : '#738275' }]}>
            {data
              ? `${data.matched.toLocaleString()} ${data.matched === 1 ? 'member' : 'members'}${
                  hasFilters ? ' found' : ''
                } · grouped by role · most recently active first · tap for full details`
              : 'Tap a member to see their full details and history'}
          </Text>

          {/* Search Bar Input */}
          <View style={[styles.searchBarWrapper, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
            <Feather name="search" size={18} color={isDark ? '#A2BBA6' : '#88A38E'} style={styles.searchIcon} />
            <TextInput
              style={[styles.searchInput, { color: isDark ? '#F0F5F1' : '#16301A' }]}
              placeholder="Search name, company, email, phone or location..."
              placeholderTextColor={isDark ? '#738C77' : '#94A396'}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Clear search input"
              >
                <Feather name="x" size={16} color={isDark ? '#A2BBA6' : '#88A38E'} />
              </TouchableOpacity>
            )}
          </View>

          {/* Role Filter Chips Row */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRowContainer}>
            {ROLE_FILTERS.map((filter) => {
              const isSelected = selectedFilter === filter.value;
              return (
                <TouchableOpacity
                  key={filter.value}
                  activeOpacity={0.8}
                  onPress={() => setSelectedFilter(filter.value)}
                  style={[
                    styles.filterChip,
                    isSelected
                      ? styles.filterChipSelected
                      : [styles.filterChipUnselected, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }],
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Filter by ${filter.label}`}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      isSelected
                        ? styles.filterChipTextSelected
                        : [styles.filterChipTextUnselected, { color: isDark ? '#A2BBA6' : '#5C6E60' }],
                    ]}
                  >
                    {filter.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Members grouped by role, or Empty State */}
          {members.length > 0 ? (
            <View style={styles.groupsList}>
              {ROLE_GROUPS.filter((g) => selectedFilter === 'all' || g.role === selectedFilter).map((group) => {
                const groupMembers = members.filter((m) => m.role === group.role);
                const collapsed = Boolean(collapsedGroups[group.role]);
                const matchedCount = data?.matchedByRole[group.role] ?? groupMembers.length;
                const totalCount = counts?.[group.countKey];
                return (
                  <View key={group.role} style={styles.roleGroup}>
                    {/* Group header */}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => setCollapsedGroups((prev) => ({ ...prev, [group.role]: !collapsed }))}
                      style={[styles.groupHeader, { backgroundColor: isDark ? '#1F3224' : '#EEF2ED' }]}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: !collapsed }}
                      accessibilityLabel={`${group.label}, ${matchedCount} members. ${collapsed ? 'Show' : 'Hide'} list`}
                    >
                      <View style={[styles.groupIcon, { backgroundColor: group.tint }]}>
                        <MaterialCommunityIcons name={group.icon} size={16} color="#FFFFFF" />
                      </View>
                      <Text style={[styles.groupTitle, { color: isDark ? '#F0F5F1' : '#16301A' }]}>{group.label}</Text>
                      <View style={[styles.groupCountPill, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
                        <Text style={[styles.groupCountText, { color: isDark ? '#F0F5F1' : '#16301A' }]}>
                          {hasFilters && totalCount !== undefined && totalCount !== matchedCount
                            ? `${matchedCount.toLocaleString()} of ${totalCount.toLocaleString()}`
                            : matchedCount.toLocaleString()}
                        </Text>
                      </View>
                      <Feather
                        name={collapsed ? 'chevron-down' : 'chevron-up'}
                        size={16}
                        color={isDark ? '#A2BBA6' : '#6B7E6C'}
                        style={styles.groupChevron}
                      />
                    </TouchableOpacity>

                    {!collapsed &&
                      (groupMembers.length === 0 ? (
                        <Text style={[styles.groupEmptyText, { color: isDark ? '#A2BBA6' : '#738275' }]}>
                          {hasFilters
                            ? `No ${group.label.toLowerCase()} match your search.`
                            : `No ${group.label.toLowerCase()} registered yet.`}
                        </Text>
                      ) : (
                        <View style={styles.cardsList}>
                          {groupMembers.map((member) => {
                            const expanded = expandedId === member.id;
                            const place = [
                              member.businessName || member.farmName,
                              [member.district, member.province].filter(Boolean).join(', '),
                            ]
                              .filter(Boolean)
                              .join(' • ');
                            return (
                              <View
                                key={member.id}
                                style={[styles.memberCard, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}
                              >
                                <TouchableOpacity
                                  activeOpacity={0.85}
                                  onPress={() => setExpandedId(expanded ? null : member.id)}
                                  style={styles.memberRow}
                                  accessibilityRole="button"
                                  accessibilityState={{ expanded }}
                                  accessibilityLabel={`${member.fullName}, ${roleLabel(member.role)}. ${
                                    expanded ? 'Hide' : 'Show'
                                  } details and activity history`}
                                >
                                  {/* Avatar with Role Badge */}
                                  <View style={styles.avatarWrapper}>
                                    {member.avatarUrl ? (
                                      <Image source={{ uri: member.avatarUrl }} style={styles.avatarCircle} />
                                    ) : (
                                      <View
                                        style={[
                                          styles.avatarCircle,
                                          {
                                            backgroundColor:
                                              member.role === 'buyer'
                                                ? isDark
                                                  ? '#3A2710'
                                                  : '#FCEFE9'
                                                : isDark
                                                  ? '#283D2C'
                                                  : '#E6EAE5',
                                          },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.avatarText,
                                            {
                                              color:
                                                member.role === 'buyer' ? '#D97706' : isDark ? '#F0F5F1' : '#2D4432',
                                            },
                                          ]}
                                        >
                                          {initialsOf(member.fullName)}
                                        </Text>
                                      </View>
                                    )}
                                    <View style={[styles.roleBadgePill, { backgroundColor: isDark ? '#18271C' : '#FFFFFF' }]}>
                                      {getRoleIcon(member.role)}
                                    </View>
                                  </View>
            
                                  {/* Name and details */}
                                  <View style={styles.memberInfoCol}>
                                    <Text style={[styles.memberNameText, { color: isDark ? '#F0F5F1' : '#16301A' }]} numberOfLines={1}>
                                      {member.fullName}
                                    </Text>
                                    <Text style={[styles.memberSubtext, { color: isDark ? '#A2BBA6' : '#738275' }]} numberOfLines={1}>
                                      {place || roleLabel(member.role)}
                                    </Text>
                                    <Text style={[styles.memberActivityText, { color: isDark ? '#88A38E' : '#94A396' }]} numberOfLines={1}>
                                      {member.lastActivityAt
                                        ? `Active ${timeAgo(member.lastActivityAt)} · joined ${timeAgo(member.createdAt)}`
                                        : `Joined ${timeAgo(member.createdAt)}`}
                                    </Text>
                                  </View>
            
                                  {renderStatusPill(member)}
            
                                  <Feather
                                    name={expanded ? 'chevron-up' : 'chevron-down'}
                                    size={16}
                                    color={isDark ? '#738C77' : '#94A396'}
                                    style={styles.chevronIcon}
                                  />
                                </TouchableOpacity>
            
                                {/* Live member details and activity history */}
                                {expanded && (
                                  <View style={[styles.historyPanel, { borderTopColor: isDark ? '#283D2C' : '#EEF2ED' }]}>
                                    <View style={[styles.panelTabs, { backgroundColor: isDark ? '#1F3224' : '#F1F4F1' }]}>
                                      {(['details', 'history'] as const).map((tab) => {
                                        const active = panelTab === tab;
                                        return (
                                          <TouchableOpacity
                                            key={tab}
                                            onPress={() => setPanelTab(tab)}
                                            activeOpacity={0.8}
                                            style={[styles.panelTab, active && styles.panelTabActive]}
                                            accessibilityRole="tab"
                                            accessibilityState={{ selected: active }}
                                          >
                                            <Text
                                              style={[
                                                styles.panelTabText,
                                                { color: active ? '#FFFFFF' : isDark ? '#A2BBA6' : '#5C6E60' },
                                              ]}
                                            >
                                              {tab === 'details' ? 'Details' : 'History'}
                                            </Text>
                                          </TouchableOpacity>
                                        );
                                      })}
                                    </View>
                                    {panelTab === 'details' ? (
                                      <MemberDetails userId={member.id} changeVersion={changeVersion} isDark={isDark} />
                                    ) : (
                                      <MemberHistory userId={member.id} changeVersion={changeVersion} isDark={isDark} />
                                    )}
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      ))}
                  </View>
                );
              })}
            </View>
          ) : (
            renderEmpty()
          )}
        </View>
      </ScrollView>

      {/* 5-Tab Floating Shell with Users Active */}
      <AdminTabBar activeTab="users" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  headerLeft: {
    justifyContent: 'center',
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  subHeaderSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  heroCardContainer: {
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
    marginBottom: spacing.lg,
  },
  heroCardBackground: {
    width: '100%',
    minHeight: 185,
  },
  heroCardImage: {
    borderRadius: 22,
  },
  heroGradient: {
    padding: spacing.md,
    borderRadius: 22,
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTopRow: {
    marginBottom: spacing.sm,
  },
  memberMetricLabel: {
    color: '#E8F5E9',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  memberMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  memberCountNumber: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: -1,
  },
  memberCountSubtext: {
    color: '#F4D068',
    fontSize: 14,
    fontWeight: '700',
    fontStyle: 'italic',
  },
  rolesShelf: {
    flexDirection: 'row',
    backgroundColor: 'rgba(16, 38, 22, 0.65)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  roleStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  roleStatNumber: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  roleStatLabel: {
    color: '#A6C0A1',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  sectionContainer: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  cardsList: {
    gap: spacing.sm,
  },

  // Role groups
  groupsList: {
    gap: spacing.md,
  },
  roleGroup: {
    gap: spacing.sm,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.full,
  },
  groupIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  groupTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  groupCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  groupCountText: {
    fontSize: 12,
    fontWeight: '700',
  },
  groupChevron: {
    marginLeft: 8,
  },
  groupEmptyText: {
    fontSize: 12,
    fontStyle: 'italic',
    paddingHorizontal: 12,
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 10,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
  },
  roleBadgePill: {
    position: 'absolute',
    bottom: -2,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  emptyStateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  emptyStateSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  resetButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
  },
  resetButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2C5E3D',
  },

  // Lower Section: Search Bar
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    marginTop: 6,
    marginBottom: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    paddingVertical: 0,
  },

  // Lower Section: Role Filter Chips
  filterRowContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    marginBottom: spacing.md,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipSelected: {
    backgroundColor: '#2E5E3A',
  },
  filterChipUnselected: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  filterChipText: {
    fontSize: 12,
  },
  filterChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterChipTextUnselected: {
    fontWeight: '600',
  },

  // Lower Section: Active Member Cards
  memberCard: {
    padding: 14,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  memberInfoCol: {
    flex: 1,
  },
  memberNameText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  memberSubtext: {
    fontSize: 12,
    fontWeight: '400',
  },
  activeStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EEF5EF',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.full,
    marginRight: 6,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2E7D32',
  },
  activeStatusText: {
    color: '#2E7D32',
    fontSize: 11,
    fontWeight: '700',
  },
  chevronIcon: {
    marginLeft: 2,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  memberActivityText: {
    fontSize: 11,
    marginTop: 2,
  },
  pendingPill: {
    backgroundColor: '#FDF1EB',
  },
  pendingDot: {
    backgroundColor: '#E66926',
  },
  pendingText: {
    color: '#C45A1A',
  },
  unverifiedPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  unverifiedDot: {
    backgroundColor: '#94A396',
  },
  unverifiedText: {
    color: '#6B7E6C',
  },
  historyPanel: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  panelTabs: {
    flexDirection: 'row',
    borderRadius: radius.full,
    padding: 3,
    marginBottom: 12,
  },
  panelTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  panelTabActive: {
    backgroundColor: '#2E5E3A',
  },
  panelTabText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Header: realtime status
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#A6C0A1',
  },
  liveDotOn: {
    backgroundColor: '#4CAF50',
  },
  livePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
