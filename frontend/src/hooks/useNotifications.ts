import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { notificationsService } from '../services/notifications.service';

export function useUnreadCount(userId?: string) {
  const [count, setCount] = useState(0);
  useFocusEffect(useCallback(() => {
    setCount(0);
    if (!userId) return;
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      try {
        const unread = await notificationsService.getUnreadCount(userId);
        if (request === version) setCount(unread);
      } catch (error) {
        console.warn('Could not load unread count', error);
      }
    };
    void refresh();
    const unsubscribe = notificationsService.subscribeToNotifications(userId, refresh);
    return () => {
      version++;
      unsubscribe();
    };
  }, [userId]));
  return count;
}
