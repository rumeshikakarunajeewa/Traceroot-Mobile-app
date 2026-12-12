import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { authService } from '../../services/auth.service';
import { messagesService, MessagingContact } from '../../services/messages.service';
import { useAuth } from '../../store/authStore';
import { useDarkMode } from '../../store/uiStore';

export type MessagingRole = 'buyer' | 'farmer' | 'supplier';
type ContactRoleOption = 'buyer' | 'farmer' | 'supplier';

interface RoleTabMeta {
  key: ContactRoleOption;
  label: string;
  searchPlaceholder: string;
  emptyText: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  activeColor: string;
  activeColorDark: string;
}

const ROLE_TABS_BY_USER: Record<MessagingRole, [RoleTabMeta, RoleTabMeta]> = {
  buyer: [
    {
      key: 'farmer',
      label: 'Farmers',
      searchPlaceholder: 'Search farmers...',
      emptyText: 'No farmers found.',
      icon: 'sprout-outline',
      activeColor: '#1E4D2B',
      activeColorDark: '#2E6930',
    },
    {
      key: 'supplier',
      label: 'Suppliers',
      searchPlaceholder: 'Search suppliers...',
      emptyText: 'No suppliers found.',
      icon: 'storefront-outline',
      activeColor: '#C97524',
      activeColorDark: '#D9822B',
    },
  ],
  farmer: [
    {
      key: 'buyer',
      label: 'Buyers',
      searchPlaceholder: 'Search buyers...',
      emptyText: 'No buyers found.',
      icon: 'storefront-outline',
      activeColor: '#1E4D2B',
      activeColorDark: '#2E6930',
    },
    {
      key: 'supplier',
      label: 'Suppliers',
      searchPlaceholder: 'Search suppliers...',
      emptyText: 'No suppliers found.',
      icon: 'package-variant-closed',
      activeColor: '#C97524',
      activeColorDark: '#D9822B',
    },
  ],
  supplier: [
    {
      key: 'farmer',
      label: 'Farmers',
      searchPlaceholder: 'Search farmers...',
      emptyText: 'No farmers found.',
      icon: 'sprout-outline',
      activeColor: '#1E4D2B',
      activeColorDark: '#2E6930',
    },
    {
      key: 'buyer',
      label: 'Buyers',
      searchPlaceholder: 'Search buyers...',
      emptyText: 'No buyers found.',
      icon: 'storefront-outline',
      activeColor: '#C97524',
      activeColorDark: '#D9822B',
    },
  ],
};

const HEADER_TITLES: Record<MessagingRole, string> = {
  buyer: 'Message Farmer or Supplier',
  farmer: 'Message Buyer or Supplier',
  supplier: 'Message Farmer or Buyer',
};

function getCategoryLabel(role: string): string {
  const normalized = role.toLowerCase();
  if (normalized === 'supplier') return 'Supplier';
  if (normalized === 'buyer') return 'Buyer';
  return 'Farmer';
}

interface ContactPickerScreenProps {
  myRole: MessagingRole;
}

/**
 * Shared contact selector screen for initiating a new chat window across Buyer, Farmer, and Supplier flows.
 */
export function ContactPickerScreen({ myRole }: ContactPickerScreenProps) {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { defaultRole } = useLocalSearchParams<{ defaultRole?: string }>();

  const userId = user?.id;
  const tabPair = ROLE_TABS_BY_USER[myRole];
  const initialRoleTab: ContactRoleOption =
    defaultRole && tabPair.some((tab) => tab.key === defaultRole)
      ? (defaultRole as ContactRoleOption)
      : tabPair[0].key;

  const [manualRole, setManualRole] = useState<ContactRoleOption | null>(null);
  const selectedContactRole = manualRole ?? initialRoleTab;
  const [contacts, setContacts] = useState<MessagingContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [contactSearch, setContactSearch] = useState('');

  const fetchContactsList = useCallback(async () => {
    const uid = userId || (await authService.getSession())?.user?.id;
    if (!uid) {
      return { error: 'Please sign in to view contacts.', list: [] as MessagingContact[] };
    }
    const list = await messagesService.fetchContactsForMessaging(uid, myRole);
    return { error: null as string | null, list };
  }, [userId, myRole]);

  useEffect(() => {
    let active = true;
    fetchContactsList()
      .then((res) => {
        if (!active) return;
        setContactsError(res.error);
        setContacts(res.list);
      })
      .catch((err: any) => {
        if (!active) return;
        console.warn(`[ContactPicker:${myRole}] Failed to load contacts:`, err);
        setContactsError(err?.message || 'Unable to load contacts.');
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });
    return () => {
      active = false;
    };
  }, [fetchContactsList, myRole]);

  const handleRetryContacts = async () => {
    setContactsError(null);
    setLoadingContacts(true);
    try {
      const res = await fetchContactsList();
      setContactsError(res.error);
      setContacts(res.list);
    } catch (err: any) {
      console.warn(`[ContactPicker:${myRole}] Failed to load contacts:`, err);
      setContactsError(err?.message || 'Unable to load contacts.');
    } finally {
      setLoadingContacts(false);
    }
  };

  const activeTabMeta =
    tabPair.find((tab) => tab.key === selectedContactRole) || tabPair[0];

  const countByRole = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of contacts) {
      const key = c.role.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const roleFiltered = contacts.filter(
      (c) => c.role.toLowerCase() === selectedContactRole
    );
    if (!contactSearch.trim()) return roleFiltered;
    const q = contactSearch.toLowerCase().trim();
    return roleFiltered.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.contextLabel && c.contextLabel.toLowerCase().includes(q))
    );
  }, [contacts, selectedContactRole, contactSearch]);

  const handleClose = () => {
    Keyboard.dismiss();
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      router.replace(`/(${myRole})/messages` as any);
    }
  };

  const handleSelectContact = (contact: MessagingContact) => {
    if (!contact?.id) return;
    Keyboard.dismiss();
    router.replace({
      pathname: `/(${myRole})/messages/[userId]`,
      params: {
        userId: contact.id,
        name: contact.fullName,
        category: getCategoryLabel(contact.role),
        role: contact.role,
        avatar: contact.avatarUrl || '',
      },
    } as any);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={[styles.headerCard, isDark && styles.headerCardDark]}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleClose}
            style={[styles.iconCircleButton, isDark && styles.iconCircleButtonDark]}
            accessibilityRole="button"
            accessibilityLabel="Close contact selector"
          >
            <Ionicons name="close" size={20} color={isDark ? '#F0F5F1' : '#162C1A'} />
          </TouchableOpacity>

          <Text
            style={[styles.headerTitle, isDark && styles.headerTitleDark]}
            numberOfLines={1}
          >
            {HEADER_TITLES[myRole]}
          </Text>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.roleSwitcherRow}>
          {tabPair.map((tab) => {
            const isActive = selectedContactRole === tab.key;
            const count = countByRole[tab.key] || 0;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.85}
                onPress={() => setManualRole(tab.key)}
                style={[
                  styles.roleSwitchBtn,
                  isActive
                    ? { backgroundColor: isDark ? tab.activeColorDark : tab.activeColor }
                    : isDark
                    ? styles.roleSwitchBtnInactiveDark
                    : styles.roleSwitchBtnInactive,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Select ${tab.label} contacts`}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={17}
                  color={isActive ? '#FFFFFF' : isDark ? '#A6C5A8' : '#2C402E'}
                />
                <Text
                  style={[
                    styles.roleSwitchBtnText,
                    isActive
                      ? styles.roleSwitchBtnTextActive
                      : isDark && styles.roleSwitchBtnTextInactiveDark,
                  ]}
                >
                  {tab.label} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.searchBar, isDark && styles.searchBarDark]}>
          <MaterialCommunityIcons
            name="magnify"
            size={18}
            color={isDark ? '#7E9684' : '#8E9F90'}
            style={{ marginRight: 8 }}
          />
          <TextInput
            value={contactSearch}
            onChangeText={setContactSearch}
            placeholder={activeTabMeta.searchPlaceholder}
            placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
            style={[styles.searchInput, isDark && styles.searchInputDark]}
            returnKeyType="search"
          />
          {contactSearch.length > 0 && (
            <TouchableOpacity
              onPress={() => setContactSearch('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons
                name="close-circle"
                size={16}
                color={isDark ? '#7E9684' : '#8E9F90'}
              />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {loadingContacts ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={isDark ? '#4ADE80' : '#1E4D2B'} />
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark, { marginTop: 12 }]}>
              Loading contacts...
            </Text>
          </View>
        ) : contactsError ? (
          <View style={styles.centerState}>
            <MaterialCommunityIcons name="alert-circle-outline" size={40} color="#DC2626" />
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark, { marginTop: 10 }]}>
              {contactsError}
            </Text>
            <TouchableOpacity
              style={[styles.retryBtn, isDark && styles.retryBtnDark]}
              onPress={() => void handleRetryContacts()}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : filteredContacts.length === 0 ? (
          <View style={styles.centerState}>
            <MaterialCommunityIcons
              name="account-search-outline"
              size={44}
              color={isDark ? '#4ADE80' : '#9CA3AF'}
            />
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark, { marginTop: 10 }]}>
              {activeTabMeta.emptyText}
            </Text>
          </View>
        ) : (
          filteredContacts.map((contact) => (
            <TouchableOpacity
              key={contact.id}
              activeOpacity={0.8}
              onPress={() => handleSelectContact(contact)}
              style={[styles.contactRow, isDark && styles.contactRowDark]}
            >
              {contact.avatarUrl ? (
                <Image source={{ uri: contact.avatarUrl }} style={styles.contactAvatar} />
              ) : (
                <View
                  style={[
                    styles.contactAvatarFallback,
                    isDark && styles.contactAvatarFallbackDark,
                  ]}
                >
                  <Text style={styles.contactAvatarText}>
                    {contact.fullName.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.contactInfo}>
                <Text style={[styles.contactName, isDark && styles.contactNameDark]}>
                  {contact.fullName}
                </Text>
                {!!contact.contextLabel && (
                  <Text style={[styles.contactContext, isDark && styles.contactContextDark]}>
                    {contact.contextLabel}
                  </Text>
                )}
              </View>
              <MaterialCommunityIcons
                name="chat-plus-outline"
                size={20}
                color={isDark ? '#4ADE80' : '#1E4D2B'}
              />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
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
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  headerCardDark: {
    backgroundColor: '#18271C',
    borderBottomWidth: 1,
    borderColor: '#253B2A',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  iconCircleButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleButtonDark: {
    backgroundColor: '#203924',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17.5,
    fontWeight: '700',
    color: '#162C1A',
    marginHorizontal: 8,
  },
  headerTitleDark: {
    color: '#F0F5F1',
  },
  headerSpacer: {
    width: 38,
  },
  roleSwitcherRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  roleSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
  },
  roleSwitchBtnInactive: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  roleSwitchBtnInactiveDark: {
    backgroundColor: '#18271C',
    borderWidth: 1,
    borderColor: '#253B2A',
  },
  roleSwitchBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#2C402E',
  },
  roleSwitchBtnTextActive: {
    color: '#FFFFFF',
  },
  roleSwitchBtnTextInactiveDark: {
    color: '#A6C5A8',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F2EB',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: '#E5E0D5',
  },
  searchBarDark: {
    backgroundColor: '#122015',
    borderColor: '#253B2A',
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#162C1A',
    paddingVertical: 4,
  },
  searchInputDark: {
    color: '#F0F5F1',
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: '#6B7E6C',
    textAlign: 'center',
  },
  emptySubtitleDark: {
    color: '#98B39B',
  },
  retryBtn: {
    marginTop: 14,
    backgroundColor: '#1E4D2B',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 18,
  },
  retryBtnDark: {
    backgroundColor: '#2E6930',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECE9E2',
    marginBottom: 10,
  },
  contactRowDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  contactAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  contactAvatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2E6930',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarFallbackDark: {
    backgroundColor: '#203924',
  },
  contactAvatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  contactInfo: {
    flex: 1,
    marginLeft: 12,
  },
  contactName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#16301A',
  },
  contactNameDark: {
    color: '#F0F5F1',
  },
  contactContext: {
    fontSize: 12,
    color: '#6B7E6C',
    marginTop: 2,
  },
  contactContextDark: {
    color: '#98B39B',
  },
});
