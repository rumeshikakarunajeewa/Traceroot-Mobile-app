// src/services/messages.service.ts
// Supabase Real-Time Messaging Service for TraceRoot Participants

import { supabase } from '../lib/supabase';
import { uniqueChannelName } from '../lib/realtimeChannelName';
import { BuyerMessageThread } from '../types/buyer.types';

export interface ChatMessageItem {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface MessagingContact {
  id: string;
  fullName: string;
  avatarUrl?: string;
  role: string;
  contextLabel?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id?: string | null): id is string {
  return Boolean(id && UUID_REGEX.test(id.trim()));
}

class MessagesService {
  /**
   * Fetch all active conversation threads for a given user.
   */
  async fetchConversations(userId: string): Promise<BuyerMessageThread[]> {
    try {
      if (!isValidUuid(userId)) return [];

      // Query all messages sent to or received by the user
      let rows: any[] | null = null;
      const { data, error } = await supabase
        .from('messages')
        .select(`
          id,
          sender_id,
          receiver_id,
          content,
          is_read,
          created_at,
          hidden_for,
          sender:profiles!messages_sender_id_fkey(id, full_name, avatar_url, role),
          receiver:profiles!messages_receiver_id_fkey(id, full_name, avatar_url, role)
        `)
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .order('created_at', { ascending: false });

      if (!error && data) {
        rows = data;
      } else {
        // Fallback when FK join hints aren't resolved in schema cache
        console.warn('[MessagesService] Joined fetchConversations fallback:', error?.message);
        const { data: rawRows, error: rawErr } = await supabase
          .from('messages')
          .select('id, sender_id, receiver_id, content, is_read, created_at, hidden_for')
          .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
          .order('created_at', { ascending: false });

        if (rawErr || !rawRows) {
          console.warn('[MessagesService] fetchConversations raw fallback error:', rawErr?.message);
          return [];
        }

        const partnerIds = Array.from(
          new Set(
            rawRows
              .map((r: any) => (r.sender_id === userId ? r.receiver_id : r.sender_id))
              .filter((id: string) => isValidUuid(id))
          )
        );

        const profileMap = new Map<string, any>();
        if (partnerIds.length > 0) {
          const { data: partnerProfiles } = await supabase
            .from('profiles')
            .select('id, full_name, avatar_url, role')
            .in('id', partnerIds);
          if (Array.isArray(partnerProfiles)) {
            for (const p of partnerProfiles) {
              profileMap.set(p.id, p);
            }
          }
        }

        rows = rawRows.map((r: any) => ({
          ...r,
          sender: profileMap.get(r.sender_id) || null,
          receiver: profileMap.get(r.receiver_id) || null,
        }));
      }

      // Group by the other participant and count unread incoming messages
      const threadsMap = new Map<string, BuyerMessageThread>();

      for (const row of rows) {
        if (Array.isArray(row.hidden_for) && row.hidden_for.includes(userId)) continue;

        const isSentByMe = row.sender_id === userId;
        const otherParty = isSentByMe ? (row.receiver as any) : (row.sender as any);
        const partnerId = isSentByMe ? row.receiver_id : row.sender_id;

        if (!partnerId) continue;

        const rowIsUnread = !isSentByMe && !row.is_read;
        const existing = threadsMap.get(partnerId);

        if (existing) {
          if (rowIsUnread) {
            existing.isUnread = true;
            existing.unreadCount = (existing.unreadCount || 0) + 1;
            existing.status = 'New';
          }
          continue;
        }

        const partnerName = otherParty?.full_name || 'TraceRoot User';
        const partnerAvatar = otherParty?.avatar_url || '';
        const partnerRole = otherParty?.role ? String(otherParty.role).toLowerCase() : undefined;

        threadsMap.set(partnerId, {
          id: row.id,
          senderId: partnerId,
          senderName: partnerName,
          partnerRole,
          avatarUrl: partnerAvatar,
          category: partnerRole === 'buyer' || partnerRole === 'farmer' ? 'Request' : 'Note',
          status: rowIsUnread ? 'New' : isSentByMe ? 'Pending' : 'Replied',
          timestamp: this.formatMessageTimestamp(row.created_at),
          messageSnippet: row.content || '',
          isOnline: false,
          isUnread: rowIsUnread,
          unreadCount: rowIsUnread ? 1 : 0,
        });
      }

      return Array.from(threadsMap.values());
    } catch (err) {
      console.warn('[MessagesService] fetchConversations exception:', err);
      return [];
    }
  }

  /**
   * Fetch chat history between two users ordered chronologically.
   */
  async fetchMessagesBetween(userId: string, otherUserId: string): Promise<ChatMessageItem[]> {
    try {
      if (!isValidUuid(userId) || !isValidUuid(otherUserId)) return [];

      const { data, error } = await supabase
        .from('messages')
        .select('id, sender_id, receiver_id, content, is_read, created_at, hidden_for')
        .or(
          `and(sender_id.eq.${userId},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${userId})`
        )
        .order('created_at', { ascending: true });

      if (error || !data) {
        console.warn('[MessagesService] fetchMessagesBetween error:', error);
        return [];
      }

      return data
        .filter((m) => !Array.isArray(m.hidden_for) || !m.hidden_for.includes(userId))
        .map((m) => ({
          id: m.id,
          senderId: m.sender_id,
          receiverId: m.receiver_id,
          content: m.content,
          isRead: m.is_read ?? false,
          createdAt: m.created_at,
        }));
    } catch (err) {
      console.warn('[MessagesService] fetchMessagesBetween exception:', err);
      return [];
    }
  }

  /**
   * Hide a conversation from the current user's inbox without deleting the other user's history.
   */
  async hideConversation(partnerId: string): Promise<void> {
    if (!isValidUuid(partnerId)) {
      throw new Error('A valid conversation participant is required.');
    }

    const { error } = await supabase.rpc('hide_message_conversation', {
      p_partner_id: partnerId,
    });

    if (error) {
      console.warn('[MessagesService] hideConversation error:', error.message);
      throw error;
    }
  }

  /**
   * Mark all incoming messages from a specific partner as read.
   */
  async markConversationAsRead(userId: string, partnerId: string): Promise<void> {
    try {
      if (!isValidUuid(userId) || !isValidUuid(partnerId)) return;

      const { error } = await supabase
        .from('messages')
        .update({ is_read: true })
        .eq('receiver_id', userId)
        .eq('sender_id', partnerId)
        .eq('is_read', false);

      if (error) {
        console.warn('[MessagesService] markConversationAsRead error:', error.message);
      }
    } catch (err) {
      console.warn('[MessagesService] markConversationAsRead exception:', err);
    }
  }

  /**
   * Count total unread incoming messages for tab bar / dashboard badges.
   */
  async getUnreadCount(userId: string): Promise<number> {
    try {
      if (!isValidUuid(userId)) return 0;

      const { count, error } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('receiver_id', userId)
        .eq('is_read', false)
        .not('hidden_for', 'cs', `{${userId}}`);

      if (error) {
        console.warn('[MessagesService] getUnreadCount error:', error.message);
        return 0;
      }

      return count ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * Fetch a single partner's public profile info when entering chat directly by userId.
   */
  async fetchPartnerProfile(partnerId: string): Promise<MessagingContact | null> {
    try {
      if (!isValidUuid(partnerId)) return null;

      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role')
        .eq('id', partnerId)
        .maybeSingle();

      if (error || !data) return null;

      return {
        id: data.id,
        fullName: data.full_name || 'TraceRoot User',
        avatarUrl: data.avatar_url || undefined,
        role: (data.role || 'farmer').toLowerCase(),
      };
    } catch {
      return null;
    }
  }

  private getRoleDisplayLabel(role: string): string {
    if (role === 'farmer') return 'Farmer · Verified Producer';
    if (role === 'supplier') return 'Supplier · Inputs & Tools';
    if (role === 'buyer') return 'Buyer · Wholesale';
    return 'TraceRoot User';
  }

  /**
   * Fetch contacts relevant for starting a new conversation across Farmer, Buyer, and Supplier roles.
   */
  async fetchContactsForMessaging(
    userId: string,
    myRole: 'buyer' | 'farmer' | 'supplier'
  ): Promise<MessagingContact[]> {
    try {
      if (!isValidUuid(userId)) return [];
      const contactsMap = new Map<string, MessagingContact>();

      // 1. Prioritize active order & buyback partners
      if (myRole === 'buyer' || myRole === 'farmer') {
        const orderColumn = myRole === 'buyer' ? 'buyer_id' : 'farmer_id';
        const partnerColumn = myRole === 'buyer' ? 'farmer_id' : 'buyer_id';
        const fallbackPartnerRole = myRole === 'buyer' ? 'farmer' : 'buyer';

        const { data: orderRows } = await supabase
          .from('orders')
          .select(`
            ${partnerColumn},
            linked_crop_batch,
            partner:profiles!orders_${partnerColumn}_fkey(id, full_name, avatar_url, role)
          `)
          .eq(orderColumn, userId)
          .order('created_at', { ascending: false })
          .limit(30);

        if (Array.isArray(orderRows)) {
          for (const row of orderRows as any[]) {
            const p = row.partner;
            if (p?.id && p.id !== userId && !contactsMap.has(p.id)) {
              const pRole = String(p.role || fallbackPartnerRole).toLowerCase();
              contactsMap.set(p.id, {
                id: p.id,
                fullName: p.full_name || 'TraceRoot Partner',
                avatarUrl: p.avatar_url || undefined,
                role: pRole,
                contextLabel: row.linked_crop_batch
                  ? `${pRole === 'farmer' ? 'Farmer' : 'Buyer'} · Order: ${row.linked_crop_batch}`
                  : `${pRole === 'farmer' ? 'Farmer' : 'Buyer'} · Active Order Partner`,
              });
            }
          }
        }
      }

      if (myRole === 'supplier' || myRole === 'farmer') {
        const supplyFilterCol = myRole === 'supplier' ? 'supplier_id' : 'farmer_id';
        const supplyPartnerCol = myRole === 'supplier' ? 'farmer_id' : 'supplier_id';
        const fallbackSupplyRole = myRole === 'supplier' ? 'farmer' : 'supplier';

        const { data: supplyRows } = await supabase
          .from('supplier_orders')
          .select(`
            ${supplyPartnerCol},
            partner:profiles!supplier_orders_${supplyPartnerCol}_fkey(id, full_name, avatar_url, role)
          `)
          .eq(supplyFilterCol, userId)
          .order('created_at', { ascending: false })
          .limit(30);

        if (Array.isArray(supplyRows)) {
          for (const row of supplyRows as any[]) {
            const p = row.partner;
            if (p?.id && p.id !== userId && !contactsMap.has(p.id)) {
              const pRole = String(p.role || fallbackSupplyRole).toLowerCase();
              contactsMap.set(p.id, {
                id: p.id,
                fullName: p.full_name || 'TraceRoot Partner',
                avatarUrl: p.avatar_url || undefined,
                role: pRole,
                contextLabel: `${pRole === 'farmer' ? 'Farmer' : 'Supplier'} · Supply Order Partner`,
              });
            }
          }
        }
      }

      if (myRole === 'supplier') {
        const { data: applicationRows } = await supabase
          .from('buyback_project_applications')
          .select(
            'farmer_id, program:buyback_programs(crop_name), farmer:profiles!buyback_project_applications_farmer_id_fkey(id, full_name, avatar_url, role)'
          )
          .eq('supplier_id', userId)
          .order('created_at', { ascending: false })
          .limit(30);

        if (Array.isArray(applicationRows)) {
          for (const row of applicationRows as any[]) {
            const p = row.farmer;
            if (p?.id && p.id !== userId && !contactsMap.has(p.id)) {
              const pRole = String(p.role || 'farmer').toLowerCase();
              contactsMap.set(p.id, {
                id: p.id,
                fullName: p.full_name || 'TraceRoot Farmer',
                avatarUrl: p.avatar_url || undefined,
                role: pRole,
                contextLabel: row.program?.crop_name
                  ? `Farmer · Buyback project (${row.program.crop_name})`
                  : 'Farmer · Project applicant',
              });
            }
          }
        }
      }

      // 2. Query each target role separately so one role's row count never crowds out another
      const targetRoles =
        myRole === 'supplier'
          ? ['farmer', 'buyer']
          : myRole === 'farmer'
          ? ['buyer', 'supplier']
          : ['farmer', 'supplier'];

      const roleResults = await Promise.all(
        targetRoles.map((targetRole) =>
          supabase
            .from('profiles')
            .select('id, full_name, avatar_url, role')
            .eq('role', targetRole)
            .neq('id', userId)
            .order('full_name', { ascending: true })
            .limit(50)
        )
      );

      roleResults.forEach((res, idx) => {
        const fallbackRole = targetRoles[idx];
        const profileRows = res.data;
        if (Array.isArray(profileRows)) {
          for (const p of profileRows) {
            if (p.id && !contactsMap.has(p.id)) {
              const pRole = String(p.role || fallbackRole).toLowerCase();
              contactsMap.set(p.id, {
                id: p.id,
                fullName: p.full_name || 'TraceRoot User',
                avatarUrl: p.avatar_url || undefined,
                role: pRole,
                contextLabel: this.getRoleDisplayLabel(pRole),
              });
            }
          }
        }
      });

      return Array.from(contactsMap.values());
    } catch (err) {
      console.warn('[MessagesService] fetchContactsForMessaging error:', err);
      return [];
    }
  }

  /**
   * Send a new message.
   */
  async sendMessage(
    senderId: string,
    receiverId: string,
    content: string
  ): Promise<{ success: boolean; messageId?: string; message?: ChatMessageItem; error?: string }> {
    try {
      if (!isValidUuid(senderId) || !isValidUuid(receiverId)) {
        return { success: false, error: 'Invalid sender or recipient account ID.' };
      }
      if (senderId === receiverId) {
        return { success: false, error: 'You cannot send a message to your own account.' };
      }
      if (!content.trim()) {
        return { success: false, error: 'Please enter a message before sending.' };
      }

      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: senderId,
          receiver_id: receiverId,
          content: content.trim(),
          is_read: false,
          created_at: new Date().toISOString(),
        })
        .select('id, sender_id, receiver_id, content, is_read, created_at')
        .single();

      if (error) {
        return { success: false, error: error.message };
      }

      return {
        success: true,
        messageId: data?.id,
        message: data
          ? {
              id: data.id,
              senderId: data.sender_id,
              receiverId: data.receiver_id,
              content: data.content,
              isRead: data.is_read ?? false,
              createdAt: data.created_at,
            }
          : undefined,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to send message.' };
    }
  }

  /**
   * Subscribe to real-time incoming, outgoing, and read-receipt message events for a user.
   */
  subscribeToMessages(userId: string, onMessageEvent: (message: any) => void) {
    if (!userId) return () => {};

    const channelName = uniqueChannelName(`user-messages-${userId}`);
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${userId}`,
        },
        (payload) => {
          onMessageEvent(payload.new);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `sender_id=eq.${userId}`,
        },
        (payload) => {
          onMessageEvent(payload.new);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${userId}`,
        },
        (payload) => {
          onMessageEvent(payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  private formatMessageTimestamp(dateStr: string): string {
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);

      if (diffHours < 1) {
        const mins = Math.max(1, Math.round(diffMs / (1000 * 60)));
        return `${mins}m ago`;
      }
      if (diffHours < 24) {
        return `${Math.round(diffHours)}h ago`;
      }
      if (diffHours < 48) {
        return 'Yesterday';
      }
      return date.toLocaleDateString();
    } catch {
      return '';
    }
  }
}

export const messagesService = new MessagesService();
