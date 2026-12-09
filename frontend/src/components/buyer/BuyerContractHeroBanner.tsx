import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import {
  ImageBackground,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useDarkMode } from '../../store/uiStore';

interface BuyerContractHeroBannerProps {
  heroImageUrl: string;
  onNewRequirementPress: () => void;
}

/**
 * Hero banner for the Buyer Contract Farming screen matching the "Secure your supply" design.
 */
export const BuyerContractHeroBanner: React.FC<BuyerContractHeroBannerProps> = ({
  heroImageUrl,
  onNewRequirementPress,
}) => {
  const [isDark] = useDarkMode();

  return (
    <View style={[styles.cardWrapper, isDark && styles.cardWrapperDark]}>
      <ImageBackground
        source={{ uri: heroImageUrl }}
        style={styles.imageBackground}
        imageStyle={styles.imageStyle}
        resizeMode="cover"
      >
        <View style={[styles.overlay, isDark && styles.overlayDark]} />

        <View style={styles.contentContainer}>
          {/* Top Eyebrow Label */}
          <View style={styles.topTagRow}>
            <MaterialCommunityIcons
              name="account-multiple-outline"
              size={15}
              color="#DDECE0"
            />
            <Text style={styles.topTagText}>Secure your supply</Text>
          </View>

          {/* Serif Headline with Italic Accent */}
          <Text style={styles.headline}>
            Reserve the harvest{' '}
            <Text style={styles.headlineItalic}>before{'\n'}it&apos;s sown</Text>
          </Text>

          {/* Burnt-orange Pill CTA Button */}
          <TouchableOpacity
            activeOpacity={0.86}
            onPress={onNewRequirementPress}
            style={styles.ctaButton}
            accessibilityRole="button"
            accessibilityLabel="New requirement"
          >
            <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
            <Text style={styles.ctaButtonText}>New requirement</Text>
          </TouchableOpacity>
        </View>
      </ImageBackground>
    </View>
  );
};

const styles = StyleSheet.create({
  cardWrapper: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#1F3B26',
    marginBottom: 24,
    shadowColor: '#14291A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 5,
  },
  cardWrapperDark: {
    borderWidth: 1,
    borderColor: '#29422F',
    shadowOpacity: 0.3,
  },
  imageBackground: {
    width: '100%',
    minHeight: 196,
    justifyContent: 'center',
  },
  imageStyle: {
    borderRadius: 24,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20, 44, 24, 0.68)',
  },
  overlayDark: {
    backgroundColor: 'rgba(14, 30, 17, 0.74)',
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  topTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  topTagText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#E6F0E8',
    letterSpacing: 0.2,
  },
  headline: {
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    marginBottom: 18,
    textShadowColor: 'rgba(0, 0, 0, 0.28)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  headlineItalic: {
    fontStyle: 'italic',
    fontWeight: '500',
  },
  ctaButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DF752B',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },
  ctaButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.15,
  },
});
