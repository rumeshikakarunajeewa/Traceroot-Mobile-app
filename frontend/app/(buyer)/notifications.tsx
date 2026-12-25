import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useCallback, useState } from 'react';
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

import { useAuth } from '../../src/store/authStore';
import { useDarkMode } from '../../src/store/uiStore';
import {
  BuyerNotification,
  notificationsService,
} from '../../src/services/notifications.service';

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

function notificationIcon(type: BuyerNotification['type']): keyof typeof Feather.glyphMap {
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

export default function BuyerNotificationsScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<BuyerNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const userId = user?.id;

  const loadNotifications = useCallback(async () => {
    if (!userId) {
      setNotifications([]);
      setIsLoading(false);
      return;
    }

    try {
      setErrorMessage(null);
      setNotifications(await notificationsService.fetchBuyerNotifications(userId));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load notifications.';
      setErrorMessage(message);
      console.warn('[BuyerNotifications] Failed to load notifications:', error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      void loadNotifications();
      if (!userId) return;
      return notificationsService.subscribeToBuyerNotifications(userId, () => {
        void loadNotifications();
      });
    }, [loadNotifications, userId])
  );

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    void loadNotifications();
  }, [loadNotifications]);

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

  const handleNotificationPress = async (notification: BuyerNotification) => {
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

    if (notification.type === 'order') {
      // Admin notices (disputes, listings) use prefixed keys such as "dispute:<id>".
      if (!notification.ref_key || notification.ref_key.includes(':')) return;
      router.push({
        pathname: '/(buyer)/orders/[id]',
        params: { id: notification.ref_key },
      });
    } else if (notification.type === 'message') {
      if (notification.ref_key) {
        router.push({
          pathname: '/(buyer)/messages/[userId]',
          params: { userId: notification.ref_key },
        });
      } else {
        router.push('/(buyer)/messages');
      }
    } else if (notification.type === 'contract') {
      router.push({ pathname: '/(buyer)/explore', params: { tab: 'myAgreements' } } as any);
    } else if (notification.type === 'verification') {
      router.push('/(buyer)/profile');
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
        <Pressable
          onPress={handleMarkAllAsRead}
          disabled={!notifications.some((notification) => !notification.is_read)}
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
        ) : notifications.length === 0 ? (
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
  backButton: { width: 76, justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700' },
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
