import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuyerMessageItem } from '../../../src/types/buyer.types';
import { BuyerMessageCard } from '../../../src/components/buyer/BuyerMessageCard';
import { useDarkMode } from '../../../src/store/uiStore';
import { useAuth } from '../../../src/store/authStore';
import { useLanguage } from '../../../src/i18n/languageStore';
import { authService } from '../../../src/services/auth.service';
import { messagesService } from '../../../src/services/messages.service';
import { AppAlert as Alert } from '../../../src/components/ui/popupQueue';

type MessageFilterTab = 'All' | 'Farmers' | 'Suppliers' | 'Unread';
type ContactRoleTab = 'farmer' | 'supplier';

export default function BuyerMessagesScreen() {
  const [isDark] = useDarkMode();
  const { t } = useLanguage();
  const { user } = useAuth();
  const userId = user?.id;

  const [activeTab, setActiveTab] = useState<MessageFilterTab>('All');
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [threads, setThreads] = useState<BuyerMessageItem[]>([]);

  const loadConversations = useCallback(async () => {
    try {
      setLoadError(null);
      const uid = userId || (await authService.getSession())?.user?.id;
      if (!uid) {
        setThreads([]);
        return;
      }
      const data = await messagesService.fetchConversations(uid);
      const mapped: BuyerMessageItem[] = data.map((thread) => ({
        id: thread.id,
        senderId: thread.senderId,
        senderName: thread.senderName,
        partnerRole: thread.partnerRole,
        avatarUrl: thread.avatarUrl || '',
        timestamp: thread.timestamp,
        tag: thread.category,
        status: thread.status,
        snippet: thread.messageSnippet,
        isUnread: thread.isUnread,
        unreadCount: thread.unreadCount,
      }));
      setThreads(mapped);
    } catch (err: any) {
      console.warn('[BuyerMessages] Failed to load conversations:', err);
      setLoadError(err?.message || 'Unable to load conversations right now.');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void loadConversations();
      const pollTimer = setInterval(() => {
        void loadConversations();
      }, 6000);
      return () => {
        clearInterval(pollTimer);
      };
    }, [loadConversations])
  );

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = messagesService.subscribeToMessages(userId, () => {
      loadConversations();
    });
    return () => {
      unsubscribe();
    };
  }, [userId, loadConversations]);

  const unreadCount = useMemo(() => {
    return threads.filter((item) => item.isUnread).length;
  }, [threads]);

  const filteredThreads = useMemo(() => {
    return threads.filter((thread) => {
      if (activeTab === 'Farmers' && thread.partnerRole !== 'farmer') return false;
      if (activeTab === 'Suppliers' && thread.partnerRole !== 'supplier') return false;
      if (activeTab === 'Unread' && !thread.isUnread) return false;

      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase().trim();
        return (
          thread.senderName.toLowerCase().includes(q) ||
          thread.snippet.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [threads, activeTab, searchQuery]);

  const onRefresh = () => {
    setRefreshing(true);
    loadConversations();
  };

  const handleDeleteThread = async (thread: BuyerMessageItem) => {
    if (!thread.senderId) return;
    try {
      await messagesService.hideConversation(thread.senderId);
      setThreads((current) => current.filter((item) => item.senderId !== thread.senderId));
    } catch (error) {
      console.warn('[BuyerMessages] Failed to delete conversation:', error);
      Alert.alert('Delete failed', 'Could not delete this chat. Please try again.');
    }
  };

  const openChatScreen = (chatParams: {
    userId: string;
    name: string;
    category: string;
    role: string;
    avatar: string;
  }) => {
    router.push({
      pathname: '/(buyer)/messages/[userId]',
      params: chatParams,
    } as any);
  };

  const handleOpenThread = (thread: BuyerMessageItem) => {
    if (!thread.senderId) return;
    openChatScreen({
      userId: thread.senderId,
      name: thread.senderName,
      category:
        thread.partnerRole === 'supplier'
          ? 'Supplier'
          : thread.partnerRole === 'farmer'
          ? 'Farmer'
          : thread.tag,
      role: thread.partnerRole || '',
      avatar: thread.avatarUrl || '',
    });
  };

  const handleOpenContactsPicker = (defaultRole?: ContactRoleTab) => {
    const roleTab =
      defaultRole || (activeTab === 'Suppliers' ? 'supplier' : 'farmer');
    router.push({
      pathname: '/(buyer)/messages/select',
      params: { defaultRole: roleTab },
    } as any);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* TOP HEADER CARD */}
      <View style={[styles.topHeaderCard, isDark && styles.topHeaderCardDark]}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => router.back()}
              style={styles.backButton}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <MaterialCommunityIcons
                name="arrow-left"
                size={24}
                color={isDark ? '#F0F5F1' : '#162C1A'}
              />
            </TouchableOpacity>

            <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
              {t('messagesTitle')}
            </Text>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setIsSearchVisible((prev) => !prev)}
              style={[
                styles.iconCircleButton,
                isDark && styles.iconCircleButtonDark,
                isSearchVisible &&
                  (isDark ? styles.iconCircleButtonActiveDark : styles.iconCircleButtonActive),
              ]}
              accessibilityRole="button"
              accessibilityLabel="Search messages"
            >
              <MaterialCommunityIcons
                name="magnify"
                size={20}
                color={isSearchVisible ? '#FFFFFF' : isDark ? '#E5EFE7' : '#2C402E'}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => handleOpenContactsPicker()}
              style={[styles.iconCircleButton, isDark && styles.iconCircleButtonDark]}
              accessibilityRole="button"
              accessibilityLabel="New message"
            >
              <MaterialCommunityIcons
                name="square-edit-outline"
                size={20}
                color={isDark ? '#E5EFE7' : '#2C402E'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {isSearchVisible && (
          <View style={[styles.searchBar, isDark && styles.searchBarDark]}>
            <MaterialCommunityIcons
              name="magnify"
              size={18}
              color={isDark ? '#7E9684' : '#8E9F90'}
              style={{ marginRight: 8 }}
            />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('searchMessagesPlaceholder')}
              placeholderTextColor={isDark ? '#6E8572' : '#9E9A8E'}
              style={[styles.searchInput, isDark && styles.searchInputDark]}
              autoFocus
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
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
        )}

        {/* Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          {(['All', 'Farmers', 'Suppliers', 'Unread'] as MessageFilterTab[]).map((tab) => {
            const isActive = activeTab === tab;
            const label =
              tab === 'All'
                ? t('filterAll')
                : tab === 'Unread'
                ? t('tabUnread')
                : tab;
            return (
              <TouchableOpacity
                key={tab}
                activeOpacity={0.8}
                onPress={() => setActiveTab(tab)}
                style={[
                  styles.filterPill,
                  isActive
                    ? isDark
                      ? styles.filterPillActiveDark
                      : styles.filterPillActive
                    : isDark
                    ? styles.filterPillInactiveDark
                    : styles.filterPillInactive,
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    isActive
                      ? styles.filterPillTextActive
                      : isDark
                      ? styles.filterPillTextInactiveDark
                      : styles.filterPillTextInactive,
                  ]}
                >
                  {label}
                </Text>
                {tab === 'Unread' && unreadCount > 0 && (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>{unreadCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* THREADS LIST */}
      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#4ADE80' : '#1E4D2B'}
          />
        }
      >
        {loadError && threads.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="alert-circle-outline" size={44} color="#DC2626" />
            <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
              Could not load messages
            </Text>
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
              {loadError}
            </Text>
            <TouchableOpacity
              style={[styles.composeBtn, isDark && styles.composeBtnDark]}
              onPress={() => {
                setIsLoading(true);
                void loadConversations();
              }}
            >
              <Text style={styles.composeBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : isLoading && threads.length === 0 ? (
          <View style={styles.emptyState}>
            <ActivityIndicator size="large" color={isDark ? '#4ADE80' : '#1E4D2B'} />
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark, { marginTop: 12 }]}>
              Loading conversations...
            </Text>
          </View>
        ) : filteredThreads.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons
              name="chat-outline"
              size={46}
              color={isDark ? '#4ADE80' : '#A0ADA2'}
            />
            <Text style={[styles.emptyTitle, isDark && styles.emptyTitleDark]}>
              {activeTab !== 'All' ? t('noMessagesFound') : 'No messages yet'}
            </Text>
            <Text style={[styles.emptySubtitle, isDark && styles.emptySubtitleDark]}>
              {searchQuery.trim()
                ? 'No messages match your search.'
                : 'Connect with farmers and suppliers for real-time supply updates and continuous feedback.'}
            </Text>
            {activeTab !== 'All' ? (
              <TouchableOpacity
                style={[styles.composeBtn, isDark && styles.composeBtnDark]}
                onPress={() => {
                  setActiveTab('All');
                  setSearchQuery('');
                }}
              >
                <Text style={styles.composeBtnText}>View All Messages</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.composeBtn, isDark && styles.composeBtnDark]}
                onPress={() => handleOpenContactsPicker()}
              >
                <Text style={styles.composeBtnText}>Message Farmer or Supplier</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          filteredThreads.map((thread) => (
            <BuyerMessageCard
              key={thread.senderId || thread.id}
              message={thread}
              onPress={handleOpenThread}
              onDelete={handleDeleteThread}
            />
          ))
        )}

        <View style={{ height: 100 }} />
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
  topHeaderCard: {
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
    zIndex: 10,
  },
  topHeaderCardDark: {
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#162C1A',
  },
  headerTitleDark: {
    color: '#F0F5F1',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  iconCircleButtonActive: {
    backgroundColor: '#224528',
  },
  iconCircleButtonActiveDark: {
    backgroundColor: '#2D6036',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F2EB',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E0D5',
  },
  searchBarDark: {
    backgroundColor: '#122015',
    borderColor: '#253B2A',
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#162C1A',
    paddingVertical: 4,
  },
  searchInputDark: {
    color: '#F0F5F1',
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterPill: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterPillActive: {
    backgroundColor: '#1E4D2B',
  },
  filterPillActiveDark: {
    backgroundColor: '#2E6930',
  },
  filterPillInactive: {
    backgroundColor: '#F3F4F6',
  },
  filterPillInactiveDark: {
    backgroundColor: '#122015',
    borderWidth: 1,
    borderColor: '#253B2A',
  },
  filterPillText: {
    fontSize: 13,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filterPillTextInactive: {
    color: '#4B5563',
    fontWeight: '500',
  },
  filterPillTextInactiveDark: {
    color: '#98B39B',
  },
  unreadBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E66826',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 12,
    marginBottom: 4,
  },
  emptyTitleDark: {
    color: '#F0F5F1',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 16,
  },
  emptySubtitleDark: {
    color: '#98B39B',
  },
  composeBtn: {
    backgroundColor: '#1E4D2B',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 18,
  },
  composeBtnDark: {
    backgroundColor: '#2E6930',
  },
  composeBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
