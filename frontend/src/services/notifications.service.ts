import { supabase } from '../lib/supabase';

export type BuyerNotificationType =
  | 'order'
  | 'contract'
  | 'message'
  | 'verification'
  | 'sync'
  | 'system';

export interface BuyerNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: BuyerNotificationType;
  ref_id: string | null;
  ref_key: string | null;
  is_read: boolean;
  created_at: string;
}

class NotificationsService {
  async fetchBuyerNotifications(userId: string): Promise<BuyerNotification[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, user_id, title, body, type, ref_id, ref_key, is_read, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new Error(`Failed to load notifications: ${error.message}`);
    }

    return (data || []) as BuyerNotification[];
  }

  async getUnreadCount(userId: string): Promise<number> {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) {
      throw new Error(`Failed to load unread notification count: ${error.message}`);
    }

    return count || 0;
  }

  async markAsRead(userId: string, notificationId: string): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Failed to mark notification as read: ${error.message}`);
    }
  }

  async markAllAsRead(userId: string): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) {
      throw new Error(`Failed to mark notifications as read: ${error.message}`);
    }
  }

  subscribeToBuyerNotifications(userId: string, onChange: () => void) {
    const channel = supabase
      .channel(`buyer-notifications-${userId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        onChange
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }
}

export const notificationsService = new NotificationsService();