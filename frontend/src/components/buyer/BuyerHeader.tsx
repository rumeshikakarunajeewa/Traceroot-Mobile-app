import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BuyerProfile } from '../../types/buyer.types';
import { useDarkMode } from '../../store/uiStore';

interface BuyerHeaderProps {
  profile: BuyerProfile;
  unreadNotificationsCount?: number;
  onPressProfile?: () => void;
  onNotificationPress?: () => void;
}

export const BuyerHeader: React.FC<BuyerHeaderProps> = ({
  profile,
  unreadNotificationsCount = 0,
  onPressProfile,
  onNotificationPress,
}) => {
  const [isDark] = useDarkMode();

  return (
    <View style={styles.container}>
      <TouchableOpacity
        activeOpacity={onPressProfile ? 0.75 : 1}
        onPress={onPressProfile}
        style={styles.leftContainer}
        disabled={!onPressProfile}
      >
        <View style={styles.avatarBorder}>
          {profile.avatarUrl && profile.avatarUrl.trim() !== '' ? (
            <Image
              source={{ uri: profile.avatarUrl }}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.avatarImage, styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
              <Text style={styles.avatarText}>{profile.initials || 'TR'}</Text>
            </View>
          )}
        </View>

        <View style={styles.greetingContainer}>
          <Text style={[styles.welcomeSubtitle, isDark && styles.welcomeSubtitleDark]}>Welcome back! 🍃</Text>
          <Text numberOfLines={1} style={[styles.userName, isDark && styles.userNameDark]}>
            {profile.fullName}
          </Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onNotificationPress}
        hitSlop={7}
        style={[styles.actionButton, isDark && styles.actionButtonDark]}
        accessibilityRole="button"
        accessibilityLabel={
          unreadNotificationsCount > 0
            ? `Notifications, ${unreadNotificationsCount} unread`
            : 'Notifications'
        }
      >
        <Feather name="bell" size={16} color={isDark ? '#E5EFE7' : '#203E26'} />
        {Boolean(unreadNotificationsCount) && (
          <View style={[styles.notificationDot, isDark && styles.notificationDotDark]}>
            <Text style={styles.notificationCount}>
              {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    marginBottom: 16,
  },
  leftContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    flexShrink: 1,
  },
  avatarBorder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#2D6B3C',
    padding: 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarFallback: {
    backgroundColor: '#1E3C25',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackDark: {
    backgroundColor: '#1C3B24',
  },
  avatarText: {
    color: '#E5EFE7',
    fontSize: 15,
    fontWeight: '700',
  },
  greetingContainer: {
    justifyContent: 'center',
    flex: 1,
    flexShrink: 1,
  },
  welcomeSubtitle: {
    fontSize: 12,
    color: '#657E6B',
    fontWeight: '500',
    marginBottom: 2,
  },
  welcomeSubtitleDark: {
    color: '#9CB3A0',
  },
  userName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#15321B',
    fontFamily: 'Georgia',
    letterSpacing: -0.3,
  },
  userNameDark: {
    color: '#F0F5F1',
  },
  actionButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  actionButtonDark: {
    backgroundColor: '#18271C',
  },
  notificationDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#E86629',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notificationDotDark: {
    borderColor: '#18271C',
    borderWidth: 1,
  },
  notificationCount: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 12,
  },
});
