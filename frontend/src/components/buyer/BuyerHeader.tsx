import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BuyerProfile } from '../../types/buyer.types';
import { useDarkMode } from '../../store/uiStore';

interface BuyerHeaderProps {
  profile: BuyerProfile;
  unreadNotificationsCount?: number;
  onPressProfile?: () => void;
  onSearchPress?: () => void;
  onNotificationPress?: () => void;
}

export const BuyerHeader: React.FC<BuyerHeaderProps> = ({
  profile,
  unreadNotificationsCount = 0,
  onPressProfile,
  onSearchPress,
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

      <View style={styles.actions}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onSearchPress}
          style={[styles.actionButton, isDark && styles.actionButtonDark]}
          accessibilityRole="button"
          accessibilityLabel="Search"
        >
          <Feather name="search" size={21} color={isDark ? '#E5EFE7' : '#203E26'} />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onNotificationPress}
          style={[styles.actionButton, isDark && styles.actionButtonDark]}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Feather name="bell" size={20} color={isDark ? '#E5EFE7' : '#203E26'} />
          {Boolean(unreadNotificationsCount) && (
            <View style={[styles.notificationDot, isDark && styles.notificationDotDark]} />
          )}
        </TouchableOpacity>
      </View>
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
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: '#2D6B3C',
    padding: 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 60,
    height: 60,
    borderRadius: 30,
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
    fontSize: 15,
    color: '#657E6B',
    fontWeight: '500',
    marginBottom: 2,
  },
  welcomeSubtitleDark: {
    color: '#9CB3A0',
  },
  userName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#15321B',
    fontFamily: 'Georgia',
    letterSpacing: -0.3,
  },
  userNameDark: {
    color: '#F0F5F1',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: 12,
  },
  actionButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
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
    top: 14,
    right: 14,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E86629',
  },
  notificationDotDark: {
    borderColor: '#18271C',
    borderWidth: 1,
  },
});
