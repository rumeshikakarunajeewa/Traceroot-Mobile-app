import { StatsBox, statStyles } from '@/components/StatsBox';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import {
  ImageBackground,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SupplierStats } from '../../types/supplier.types';
import { useLanguage } from '../../i18n/languageStore';

interface SupplierHeroBannerProps {
  stats: SupplierStats;
}

export const SupplierHeroBanner: React.FC<SupplierHeroBannerProps> = ({ stats }) => {
  const { t } = useLanguage();

  return (
    <View style={styles.bannerWrapper}>
      <ImageBackground
        source={require('../../../assets/images/supplier_hero_banner.jpg')}
        style={styles.imageBackground}
        imageStyle={styles.imageStyle}
      >
        {/* Cinematic rich green gradient overlay for text readability */}
        <LinearGradient
          colors={[
            'rgba(14, 38, 22, 0.45)',
            'rgba(11, 30, 18, 0.72)',
            'rgba(8, 24, 14, 0.88)',
          ]}
          style={styles.gradientOverlay}
        >
          {/* Top Tag: Agricultural Raw Materials */}
          <View style={styles.tagRow}>
            <MaterialCommunityIcons name="leaf" size={14} color="#C4DFC6" />
            <Text style={styles.tagText}>{t('agriRawMaterials')}</Text>
          </View>

          {/* Elegant Headline with Italic Gold Accent */}
          <View style={styles.headlineContainer}>
            <Text style={styles.headline}>
              Every good harvest starts{'\n'}with{' '}
              <Text style={styles.headlineGoldItalic}>good seed</Text>
            </Text>
          </View>

          {/* Translucent Glassmorphic Stats Bar */}
          <StatsBox style={{ marginTop: 8 }}>
            {/* 1. Products */}
            <View style={statStyles.column}>
              <MaterialCommunityIcons
                name="package-variant-closed"
                size={18}
                color="#D9E8CAD1"

              />
              <Text style={statStyles.value} numberOfLines={1} adjustsFontSizeToFit>{stats.productsCount}</Text>
              <Text style={statStyles.label}>{t('dashboardProducts')}</Text>
            </View>

            {/* 2. Pending Orders */}
            <View style={statStyles.column}>
              <MaterialCommunityIcons
                name="basket-outline"
                size={18}
                color="#D9E8CAD1"

              />
              <Text style={statStyles.value} numberOfLines={1} adjustsFontSizeToFit>{stats.pendingOrdersCount}</Text>
              <Text style={statStyles.label}>{t('dashboardPendingOrders')}</Text>
            </View>

            {/* 3. Active Farmers */}
            <View style={statStyles.column}>
              <MaterialCommunityIcons
                name="account-cowboy-hat-outline"
                size={18}
                color="#D9E8CAD1"

              />
              <Text style={statStyles.value} numberOfLines={1} adjustsFontSizeToFit>{stats.activeFarmersCount}</Text>
              <Text style={statStyles.label}>{t('dashboardActiveFarmers')}</Text>
            </View>
          </StatsBox>
        </LinearGradient>
      </ImageBackground>
    </View>
  );
};

const styles = StyleSheet.create({
  bannerWrapper: {
    marginHorizontal: 16,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#0E2413',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
    marginBottom: 22,
  },
  imageBackground: {
    width: '100%',
    minHeight: 275,
  },
  imageStyle: {
    borderRadius: 28,
  },
  gradientOverlay: {
    flex: 1,
    padding: 20,
    justifyContent: 'space-between',
    minHeight: 275,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  tagText: {
    color: '#D2E8D5',
    fontSize: 12.5,
    fontWeight: '500',
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  headlineContainer: {
    marginVertical: 12,
  },
  headline: {
    fontSize: 27,
    lineHeight: 34,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 5,
  },
  headlineGoldItalic: {
    fontStyle: 'italic',
    fontWeight: '400',
    color: '#DEC98B', // Warm soft golden wheat tone matching Figma
  },
});
