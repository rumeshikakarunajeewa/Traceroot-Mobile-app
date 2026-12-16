import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppAlert as Alert } from '../ui/popupQueue';
import { BuyerMessageItem } from '../../types/buyer.types';
import { useDarkMode } from '../../store/uiStore';

interface BuyerMessageCardProps {
  message: BuyerMessageItem;
  onPress: (message: BuyerMessageItem) => void;
  onDelete?: (message: BuyerMessageItem) => void;
}

export const BuyerMessageCard: React.FC<BuyerMessageCardProps> = ({
  message,
  onPress,
  onDelete,
}) => {
  const [isDark] = useDarkMode();
  const isRequest = message.tag === 'Request';

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => onPress(message)}
        style={styles.messageContent}
        accessibilityRole="button"
        accessibilityLabel={`Open chat with ${message.senderName}`}
      >
        <View style={styles.avatarWrapper}>
          {message.avatarUrl && message.avatarUrl.trim() !== '' ? (
            <Image
              source={{ uri: message.avatarUrl }}
              style={[styles.avatarImage, isDark && styles.avatarImageDark]}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
              <Text style={styles.avatarFallbackText}>
                {(message.senderName || 'U').charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          {message.isUnread && <View style={[styles.unreadDot, isDark && styles.unreadDotDark]} />}
        </View>

        <View style={styles.contentContainer}>
          <View style={styles.topRow}>
            <Text style={[styles.senderName, isDark && styles.senderNameDark]} numberOfLines={1}>
              {message.senderName}
            </Text>
            <Text style={[styles.timestampText, isDark && styles.timestampTextDark]}>
              {message.timestamp}
            </Text>
          </View>

          <View style={styles.tagsRow}>
            <View
              style={[
                styles.tagPill,
                isRequest ? styles.requestTag : [styles.noteTag, isDark && styles.noteTagDark],
              ]}
            >
              <Text style={styles.tagText}>{message.tag}</Text>
            </View>

            <View style={styles.statusWrapper}>
              {message.status === 'New' && <Text style={styles.newStatusText}>✨ New</Text>}
              {message.status === 'Replied' && (
                <Text style={[styles.repliedStatusText, isDark && styles.repliedStatusTextDark]}>
                  ✓ Replied
                </Text>
              )}
              {message.status === 'Pending' && (
                <Text style={[styles.pendingStatusText, isDark && styles.pendingStatusTextDark]}>
                  ⏳ Pending
                </Text>
              )}
            </View>
          </View>

          <Text style={[styles.snippetText, isDark && styles.snippetTextDark]} numberOfLines={2}>
            {message.snippet}
          </Text>
        </View>
      </TouchableOpacity>

      {onDelete && (
        <TouchableOpacity
          activeOpacity={0.7}
          style={[styles.deleteButton, isDark && styles.deleteButtonDark]}
          onPress={() =>
            Alert.alert(
              'Delete chat?',
              `This will hide your conversation with ${message.senderName} from your inbox. The other participant will still have their message history.`,
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => onDelete(message) },
              ]
            )
          }
          accessibilityRole="button"
          accessibilityLabel={`Delete chat with ${message.senderName}`}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <MaterialCommunityIcons
            name="trash-can-outline"
            size={20}
            color={isDark ? '#FCA5A5' : '#B42318'}
          />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE9E2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  messageContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  deleteButton: {
    width: 36,
    height: 36,
    marginLeft: 8,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
  },
  deleteButtonDark: {
    backgroundColor: '#3A2020',
  },
  avatarWrapper: {
    width: 52,
    height: 52,
    borderRadius: 26,
    position: 'relative',
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E5E7EB',
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#2E6930',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackDark: {
    backgroundColor: '#203924',
    borderWidth: 1,
    borderColor: '#35543A',
  },
  avatarFallbackText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  unreadDot: {
    position: 'absolute',
    top: 0,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#D97706',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  contentContainer: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  senderName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2937',
    flex: 1,
    marginRight: 8,
  },
  timestampText: {
    fontSize: 11.5,
    color: '#6B7280',
    fontWeight: '500',
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 6,
  },
  tagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  requestTag: {
    backgroundColor: '#D97706', // Warm amber / orange
  },
  noteTag: {
    backgroundColor: '#1E4D2B', // Deep forest green
  },
  tagText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  statusWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  newStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  repliedStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  pendingStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },
  snippetText: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },

  /* Dark Mode Overrides */
  cardDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
  },
  avatarImageDark: {
    backgroundColor: '#203924',
  },
  unreadDotDark: {
    borderColor: '#18271C',
  },
  senderNameDark: {
    color: '#F0F5F1',
  },
  timestampTextDark: {
    color: '#98B39B',
  },
  noteTagDark: {
    backgroundColor: '#2E6930',
  },
  repliedStatusTextDark: {
    color: '#4ADE80',
  },
  pendingStatusTextDark: {
    color: '#93C5FD',
  },
  snippetTextDark: {
    color: '#98B39B',
  },
});
