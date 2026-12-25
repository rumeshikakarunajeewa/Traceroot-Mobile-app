import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useCallback, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '@/store/authStore';
import { useDarkMode } from '@/store/uiStore';
import {
  AppNotification,
  notificationsService,
} from '@/services/notifications.service';

const colors = {
  background: '#F6F8F5',
  surface: '#FFFFFF',
  text: '#203E26',
  secondary: '#718075',
  border: '#E4EAE3',
  unread: '#EDF6EC',
  accent: '#3B8C42',
  danger: '#B42318',
};

function notificationIcon(type: AppNotification['type']): keyof typeof Feather.glyphMap {
  switch (type) {
    case 'order':
      return 'shopping-bag';
    case 'contract':
      return 'file-text';
    case 'message':
      return 'message-circle';
    case 'verification':
      return 'check-circle';
    case 'system':
      return 'volume-2';
    default:
      return 'bell';
  }
}

function notificationDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export default function NotificationsScreen({ role, children }: {
  role: 'buyer' | 'farmer' | 'supplier';
  children?: React.ReactNode;
}) {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const userId = user?.id;

  const version = useRef(0);
  const loadNotifications = useCallback(async () => {
    const request = ++version.current;
    if (!userId) {
      setIsRefreshing(false);
      setNotifications([]);
      setIsLoading(false);
      return;
    }

    try {
      setErrorMessage(null);
      const rows = await notificationsService.fetchNotifications(userId);
      if (version.current === request) setNotifications(rows);
    } catch (error) {
      if (version.current !== request) return;
      const message = error instanceof Error ? error.message : 'Unable to load notifications.';
      setErrorMessage(message);
      console.warn('[AppNotifications] Failed to load notifications:', error);
    } finally {
      if (version.current === request) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      void loadNotifications();
      if (!userId) return;
      const unsubscribe = notificationsService.subscribeToNotifications(userId, () => {
        void loadNotifications();
      });
      return () => {
        version.current++;
        unsubscribe();
      };
    }, [loadNotifications, userId])
  );

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    void loadNotifications();
  }, [loadNotifications]);

  const confirmClearHistory = () => {
    if (!userId || isClearing) return;
    Alert.alert(
      'Clear notification history?',
      'This permanently deletes all your read and unread notifications.' +
        (role === 'farmer' ? ' Active harvest reminders will stay visible.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear history',
          style: 'destructive',
          onPress: async () => {
            setIsClearing(true);
            try {
              await notificationsService.clearHistory(userId);
              setNotifications([]);
              await loadNotifications();
            } catch {
              Alert.alert('Could not clear notification history', 'Please try again.');
            } finally {
              setIsClearing(false);
            }
          },
        },
      ]
    );
  };

  const handleMarkAllAsRead = async () => {
    if (!userId) return;
    try {
      await notificationsService.markAllAsRead(userId);
      setNotifications((current) =>
        current.map((notification) => ({ ...notification, is_read: true }))
      );
    } catch (error) {
      Alert.alert(
        'Could not update notifications',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  };

  const handleNotificationPress = async (notification: AppNotification) => {
    if (!userId) return;

    try {
      if (!notification.is_read) {
        await notificationsService.markAsRead(userId, notification.id);
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, is_read: true } : item
          )
        );
      }
    } catch (error) {
      Alert.alert(
        'Could not update notification',
        error instanceof Error ? error.message : 'Please try again.'
      );
      return;
    }

    const { type, ref_key: key, ref_id: id } = notification;
    if (type === 'message') {
      if (key) {
        router.push({ pathname: `/(${role})/messages/[userId]`, params: { userId: key } });
      } else {
        router.push(`/(${role})/messages`);
      }
    } else if (type === 'verification') {
      router.push(`/(${role})/profile`);
    } else if (role === 'farmer') {
      if (key?.startsWith('application-approved:') && id) {
        router.push({ pathname: '/(farmer)/buybacks', params: { applicationId: id } });
      } else if (key?.startsWith('application-')) {
        router.push('/(farmer)/buybacks');
      } else if (key?.startsWith('trace_qr:') && id) {
        router.push({ pathname: '/(farmer)/contracts', params: { id } });
      } else if (key?.startsWith('supplier-order:') && id) {
        router.push({ pathname: '/(farmer)/suppliers/orders/[id]', params: { id } });
      } else if (type === 'order' && key?.startsWith('ORD-')) {
        router.push({ pathname: '/(farmer)/orders/[id]', params: { id: key } });
      } else if (key?.startsWith('order:')) {
        router.push('/(farmer)/orders');
      } else if (type === 'contract') {
        router.push({ pathname: '/(farmer)/marketplace', params: { section: 'agreements' } });
      }
    } else if (role === 'supplier') {
      if (type === 'contract') router.push('/(supplier)/buyback');
      if (key?.startsWith('supplier-order:') && id) {
        router.push({ pathname: '/(supplier)/orders/[id]', params: { id } });
      } else if (type === 'order') router.push('/(supplier)/orders');
    } else if (type === 'order' && key && !key.includes(':')) {
      router.push({ pathname: '/(buyer)/orders/[id]', params: { id: key } });
    } else if (type === 'contract') {
      router.push({ pathname: '/(buyer)/explore', params: { tab: 'myAgreements' } });
    }
  };

  const theme = isDark
    ? {
        background: '#0E1710',
        surface: '#17221A',
        text: '#F0F5F1',
        secondary: '#AAB8AC',
        border: '#2A392D',
        unread: '#1C3220',
        accent: '#81C784',
      }
    : colors;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Notifications</Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={handleMarkAllAsRead}
          style={styles.action}
          disabled={isClearing || !notifications.some((notification) => !notification.is_read)}
          accessibilityRole="button"
          accessibilityLabel="Mark all notifications as read"
        >
          <Text
            style={[
              styles.markAll,
              { color: theme.accent },
              !notifications.some((notification) => !notification.is_read) && styles.disabledText,
            ]}
          >
            Mark all read
          </Text>
        </Pressable>
        <Pressable
          style={[styles.action, (isLoading || isClearing || !notifications.length) && styles.disabledText]}
          accessibilityRole="button"
          accessibilityLabel="Clear notification history"
          disabled={isLoading || isClearing || !notifications.length}
          onPress={confirmClearHistory}
        >
          <Feather name="trash-2" size={15} color={isDark ? '#FFAAA1' : colors.danger} />
          <Text style={[styles.markAll, { color: isDark ? '#FFAAA1' : colors.danger }]}>
            {isClearing ? 'Clearing…' : 'Clear history'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.accent}
          />
        }
      >
        {isLoading ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : errorMessage ? (
          <View style={styles.emptyState}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMessage}</Text>
            <Pressable onPress={() => void loadNotifications()} style={styles.retryButton}>
              <Text style={[styles.retryText, { color: theme.accent }]}>Try again</Text>
            </Pressable>
          </View>
        ) : notifications.length === 0 && !React.Children.count(children) ? (
          <View style={styles.emptyState}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.surface }]}>
              <Feather name="bell" size={28} color={theme.secondary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              You&apos;re all caught up
            </Text>
            <Text style={[styles.emptyBody, { color: theme.secondary }]}>
              Order updates will appear here.
            </Text>
          </View>
        ) : (
          notifications.map((notification) => (
            <Pressable
              key={notification.id}
              onPress={() => void handleNotificationPress(notification)}
              style={[
                styles.notification,
                {
                  backgroundColor: notification.is_read ? theme.surface : theme.unread,
                  borderColor: theme.border,
                },
              ]}
              accessibilityRole="button"
            >
              <View style={[styles.iconContainer, { backgroundColor: theme.background }]}>
                <Feather
                  name={notificationIcon(notification.type)}
                  size={19}
                  color={theme.accent}
                />
              </View>
              <View style={styles.notificationCopy}>
                <View style={styles.titleRow}>
                  <Text style={[styles.notificationTitle, { color: theme.text }]}>
                    {notification.title}
                  </Text>
                  {!notification.is_read && (
                    <View style={[styles.unreadDot, { backgroundColor: theme.accent }]} />
                  )}
                </View>
                <Text style={[styles.notificationBody, { color: theme.secondary }]}>
                  {notification.body}
                </Text>
                <Text style={[styles.date, { color: theme.secondary }]}>
                  {notificationDate(notification.created_at)}
                </Text>
              </View>
            </Pressable>
          ))
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: { width: 44, height: 44, justifyContent: 'center' },
  headerTitle: { flex: 1, marginRight: 44, textAlign: 'center', fontSize: 18, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  markAll: { fontSize: 13, fontWeight: '600' },
  disabledText: { opacity: 0.45 },
  content: { padding: 16, flexGrow: 1 },
  loader: { marginTop: 48 },
  notification: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  notificationCopy: { flex: 1, flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  notificationTitle: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  notificationBody: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  date: { fontSize: 12, marginTop: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 8 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 6 },
  errorText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retryButton: { paddingHorizontal: 16, paddingVertical: 10, marginTop: 6 },
  retryText: { fontSize: 14, fontWeight: '700' },
});
