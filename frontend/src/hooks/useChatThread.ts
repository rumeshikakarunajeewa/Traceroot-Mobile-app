import { useState, useEffect, useCallback, useRef } from 'react';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { authService } from '../services/auth.service';
import { messagesService, ChatMessageItem } from '../services/messages.service';

export interface ChatBubbleItem {
  id: string;
  sender: 'other' | 'me';
  text: string;
  time: string;
  pending?: boolean;
}

function formatBubbleTime(dateStr: string): string {
  const d = new Date(dateStr);
  return !isNaN(d.getTime())
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Just now';
}

function toBubble(item: ChatMessageItem, currentUserId: string): ChatBubbleItem {
  return {
    id: item.id,
    sender: item.senderId === currentUserId ? 'me' : 'other',
    text: item.content,
    time: formatBubbleTime(item.createdAt),
    pending: false,
  };
}

interface UseChatThreadOptions {
  authUserId?: string;
  otherUserId?: string;
  fallbackRoute: string;
  logPrefix: string;
}

export function useChatThread({
  authUserId,
  otherUserId,
  fallbackRoute,
  logPrefix,
}: UseChatThreadOptions) {
  const navigation = useNavigation<any>();
  const [resolvedUserId, setResolvedUserId] = useState<string | undefined>(authUserId);
  const [messages, setMessages] = useState<ChatBubbleItem[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [sendError, setSendError] = useState<string | null>(null);

  const pendingOptimisticRef = useRef<Map<string, ChatBubbleItem>>(new Map());
  const inFlightSendCountRef = useRef(0);
  const history = useRef({ requested: 0, applied: 0 });
  const [isSending, setIsSending] = useState(false);

  const userId = authUserId || resolvedUserId;

  useEffect(() => {
    let active = true;
    if (authUserId) {
      Promise.resolve().then(() => {
        if (active) setResolvedUserId(authUserId);
      });
    } else {
      void authService.getSession().then((session) => {
        if (!active) return;
        if (session?.user?.id) {
          setResolvedUserId(session.user.id);
        } else {
          setIsLoading(false);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [authUserId]);

  const mergeWithPending = useCallback((serverBubbles: ChatBubbleItem[]): ChatBubbleItem[] => {
    if (pendingOptimisticRef.current.size === 0) {
      return serverBubbles;
    }
    const serverIds = new Set(serverBubbles.map((m) => m.id));
    const remainingPending: ChatBubbleItem[] = [];
    for (const [tempId, pendingBubble] of pendingOptimisticRef.current.entries()) {
      if (!serverIds.has(tempId)) {
        remainingPending.push(pendingBubble);
      } else {
        pendingOptimisticRef.current.delete(tempId);
      }
    }
    return [...serverBubbles, ...remainingPending];
  }, []);

  const loadHistory = useCallback(async () => {
    const version = ++history.current.requested;
    const activeId = userId || (await authService.getSession())?.user?.id;
    if (!activeId || !otherUserId) {
      setIsLoading(false);
      return;
    }
    try {
      const items = await messagesService.fetchMessagesBetween(activeId, otherUserId);
      if (version <= history.current.applied) return;
      history.current.applied = version;
      const serverBubbles = items.map((m) => toBubble(m, activeId));
      setMessages(mergeWithPending(serverBubbles));

      const hasUnreadIncoming = items.some((m) => m.receiverId === activeId && !m.isRead);
      if (hasUnreadIncoming) {
        await messagesService.markConversationAsRead(activeId, otherUserId);
      }
    } catch (err) {
      console.warn(`[${logPrefix}] Error loading chat:`, err);
    } finally {
      setIsLoading(false);
    }
  }, [userId, otherUserId, mergeWithPending, logPrefix]);

  // Reset local thread view & load history + subscribe whenever partner changes
  useEffect(() => {
    pendingOptimisticRef.current.clear();
    inFlightSendCountRef.current = 0;

    if (!userId || !otherUserId) {
      Promise.resolve().then(() => {
        setMessages([]);
        setInputMessage('');
        setSendError(null);
      });
      return;
    }

    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        setMessages([]);
        setInputMessage('');
        setSendError(null);
        setIsLoading(true);
        void loadHistory();
      }
    });

    const versions = history.current;
    const unsubscribe = messagesService.subscribeToMessages(userId, (newMsg: any) => {
      if (newMsg?.sender_id === otherUserId || newMsg?.receiver_id === otherUserId) {
        void loadHistory();
      }
    });

    return () => {
      active = false;
      versions.applied = versions.requested;
      unsubscribe();
    };
  }, [userId, otherUserId, loadHistory]);

  // Focus-aware fallback sync so continuous replies arrive even if Realtime drops
  useFocusEffect(
    useCallback(() => {
      if (!userId || !otherUserId) return;
      void loadHistory();
      const pollTimer = setInterval(() => {
        void loadHistory();
      }, 3000);

      return () => {
        clearInterval(pollTimer);
      };
    }, [userId, otherUserId, loadHistory])
  );

  const handleSend = useCallback(async () => {
    const trimmed = inputMessage.trim();
    if (!trimmed) return;

    const activeSenderId = userId || (await authService.getSession())?.user?.id;
    if (!activeSenderId || !otherUserId) {
      setSendError('Unable to send message: missing user session or recipient.');
      return;
    }

    setSendError(null);
    setInputMessage('');

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticBubble: ChatBubbleItem = {
      id: tempId,
      sender: 'me',
      text: trimmed,
      time: 'Just now',
      pending: true,
    };

    pendingOptimisticRef.current.set(tempId, optimisticBubble);
    setMessages((prev) => [...prev, optimisticBubble]);

    inFlightSendCountRef.current += 1;
    setIsSending(true);

    const res = await messagesService.sendMessage(activeSenderId, otherUserId, trimmed);

    inFlightSendCountRef.current = Math.max(0, inFlightSendCountRef.current - 1);
    if (inFlightSendCountRef.current === 0) {
      setIsSending(false);
    }

    if (!res.success) {
      console.warn(`[${logPrefix}] Failed to send message:`, res.error);
      pendingOptimisticRef.current.delete(tempId);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputMessage((current) => (current ? current : trimmed));
      setSendError(res.error || 'Failed to send message. Please try again.');
      return;
    }

    pendingOptimisticRef.current.delete(tempId);
    if (res.message) {
      // A poll started before this send may still return the old history.
      history.current.applied = history.current.requested;
      const confirmedBubble = toBubble(res.message, activeSenderId);
      setMessages((prev) => prev.some((m) => m.id === confirmedBubble.id)
        ? prev.filter((m) => m.id !== tempId)
        : prev.map((m) => (m.id === tempId ? confirmedBubble : m))
      );
    } else {
      void loadHistory();
    }
  }, [inputMessage, userId, otherUserId, loadHistory, logPrefix]);

  const handleGoBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      router.replace(fallbackRoute as any);
    }
  }, [navigation, fallbackRoute]);

  return {
    userId,
    messages,
    inputMessage,
    setInputMessage,
    isLoading,
    isSending,
    sendError,
    setSendError,
    handleSend,
    handleGoBack,
  };
}
