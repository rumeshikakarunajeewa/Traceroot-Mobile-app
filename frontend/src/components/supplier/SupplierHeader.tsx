import { NotificationBadge } from '../NotificationBadge';
import { Feather } from '@expo/vector-icons';
import React from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SupplierProfile } from '../../types/supplier.types';
import { useDarkMode } from '../../store/uiStore';

interface SupplierHeaderProps {
  profile: SupplierProfile;
  onProfilePress: () => void;
  onStorePress?: () => void;
  onNotificationPress?: () => void;
}

export const SupplierHeader: React.FC<SupplierHeaderProps> = ({
  profile,
  onProfilePress,
  onStorePress,
  onNotificationPress,
}) => {
  const [isDark] = useDarkMode();

  return (
    <View style={styles.container}>
      <View style={styles.leftContainer}>
        <TouchableOpacity
          style={styles.avatarBorder}
          onPress={onProfilePress}
          accessibilityRole="button"
          accessibilityLabel="Open supplier profile"
        >
          {profile.avatarUrl ? (
            <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
          ) : (
            <View style={[styles.avatarImage, styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
              <Text style={styles.avatarText}>
                {(profile.name || 'S').trim().charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.greetingContainer}
          activeOpacity={0.75}
          onPress={onStorePress}
          disabled={!onStorePress}
          accessibilityRole="button"
          accessibilityLabel="Supplier Store"
        >
          <Text style={[styles.welcomeSubtitle, isDark && styles.welcomeSubtitleDark]}>
            Welcome back! 🍃
          </Text>
          <Text numberOfLines={1} style={[styles.userName, isDark && styles.userNameDark]}>
            {profile.name}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onNotificationPress}
        hitSlop={7}
        style={[styles.actionButton, isDark && styles.actionButtonDark]}
        accessibilityRole="button"
        accessibilityLabel="Notifications"
      >
        <Feather name="bell" size={16} color={isDark ? '#E5EFE7' : '#203E26'} />
        {Boolean(profile.unreadNotificationsCount) && (
          <NotificationBadge count={profile.unreadNotificationsCount ?? 0} />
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
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E86629',
  },
});
