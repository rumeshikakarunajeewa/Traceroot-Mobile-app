import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing, TouchableOpacity } from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { SeedToSuccess } from './SeedToSuccess';
import { WeatherMetrics } from '../../types/farmer.types';

export type WeatherStatus = 'loading' | 'ok' | 'no-location' | 'error';

interface FarmerWeatherCardProps {
  weather: WeatherMetrics | null;
  status?: WeatherStatus;
  /** Farmer type from the profile, shown after the location */
  farmerType?: string;
  /** Location text from the farmer profile, shown in the location pill */
  locationLabel?: string;
  isFocused?: boolean;
  /** Called when the farmer taps the prompt to add a farm location */
  onSetLocation?: () => void;
}

function conditionIcon(condition: string): React.ComponentProps<typeof Feather>['name'] {
  const c = condition.toLowerCase();
  if (c.includes('thunder')) return 'cloud-lightning';
  if (c.includes('drizzle')) return 'cloud-drizzle';
  if (c.includes('rain')) return 'cloud-rain';
  if (c.includes('snow')) return 'cloud-snow';
  if (c.includes('cloud')) return 'cloud';
  if (['mist', 'fog', 'haze', 'smoke', 'dust', 'sand'].some((k) => c.includes(k))) return 'wind';
  return 'sun';
}

export const FarmerWeatherCard: React.FC<FarmerWeatherCardProps> = ({
  weather,
  status = weather ? 'ok' : 'loading',
  farmerType,
  locationLabel,
  isFocused = true,
  onSetLocation,
}) => {
  const hasWeather = !!weather;
  const iconName = weather ? conditionIcon(weather.weatherCondition) : 'sun';
  const isSunny = iconName === 'sun';

  // The pill always mirrors the location saved on the farmer profile
  const profileLocation = locationLabel?.trim() || weather?.location || '';
  const pillType = farmerType || weather?.farmerType || '';
  const pillText = profileLocation
    ? `${profileLocation}${pillType ? ` · ${pillType}` : ''}`
    : 'Add your farm location';
  const canSetLocation = !profileLocation && !!onSetLocation;

  const conditionLabel = weather
    ? weather.weatherCondition
    : status === 'no-location'
      ? 'No location set'
      : status === 'error'
        ? 'Weather unavailable'
        : 'Loading…';
  // Continuous smooth sun rotation & gentle pulsing glow animation
  const [sunRotation] = useState(() => new Animated.Value(0));
  const [sunPulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const rotateAnim = Animated.loop(
      Animated.timing(sunRotation, {
        toValue: 1,
        duration: 18000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(sunPulse, {
          toValue: 1.15,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(sunPulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    if (isFocused) {
      rotateAnim.start();
      pulseAnim.start();
    } else {
      rotateAnim.stop();
      pulseAnim.stop();
    }

    return () => {
      rotateAnim.stop();
      pulseAnim.stop();
    };
  }, [isFocused, sunRotation, sunPulse]);

  const spin = sunRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.cardContainer}>
      {/* 2. Top Location Pill (Frosted Glass with light border) */}
      <View style={styles.locationHeaderRow}>
        <TouchableOpacity
          style={styles.locationTag}
          activeOpacity={canSetLocation ? 0.7 : 1}
          disabled={!canSetLocation}
          onPress={onSetLocation}
        >
          <Feather name="map-pin" size={12} color="#D6F0D9" style={styles.iconGlow} />
          <Text style={styles.locationText} numberOfLines={1}>
            {pillText}
          </Text>
          {canSetLocation ? (
            <Feather name="chevron-right" size={12} color="#D6F0D9" />
          ) : null}
        </TouchableOpacity>
        {weather?.updatedAt ? (
          <Text style={styles.updatedText}>Updated {weather.updatedAt}</Text>
        ) : null}
      </View>

      {/* 3. Main Temp & Condition Weather Row with Frosted Backdrop Pods */}
      <View style={styles.temperatureRow}>
        {/* Highlighted Temperature Pill Container */}
        <View style={styles.tempHighlightPill}>
          <Text style={styles.tempValue}>{hasWeather ? weather.temperatureC : '--'}</Text>
          <Text style={styles.tempDegree}>°C</Text>
        </View>

        {/* Highlighted Weather Status Pod with animated condition icon */}
        <View style={styles.weatherRightPod}>
          <View style={styles.sunAnimationWrapper}>
            {/* Soft radiant ambient glow halo */}
            {isSunny ? (
              <Animated.View style={[styles.sunHalo, { transform: [{ scale: sunPulse }] }]} />
            ) : null}

            <Animated.View style={isSunny ? { transform: [{ rotate: spin }] } : undefined}>
              <Feather
                name={iconName}
                size={26}
                color={isSunny ? '#FFE066' : '#E3F1E6'}
                style={isSunny ? styles.sunIcon : undefined}
              />
            </Animated.View>
          </View>

          <Text style={styles.conditionText}>{conditionLabel}</Text>
          <Text style={styles.highLowText}>
            {hasWeather ? `H ${weather.highTempC}° · L ${weather.lowTempC}°` : 'H --° · L --°'}
          </Text>
        </View>
      </View>

      <View style={styles.centerSpacer}>
        <SeedToSuccess active={isFocused} />
      </View>

      {/* 5. Bottom Frosted-Glass Stats Panel */}
      <View style={styles.glassMetricsRow}>
        {/* Metric 1: Humidity */}
        <View style={styles.metricColumn}>
          <Ionicons name="water-outline" size={18} color="#C4ECCB" style={styles.statIcon} />
          <Text style={styles.metricValue}>{hasWeather ? `${weather.humidityPercent}%` : '--'}</Text>
          <Text style={styles.metricLabel}>Humidity</Text>
        </View>

        <View style={styles.metricDivider} />

        {/* Metric 2: Precipitation */}
        <View style={styles.metricColumn}>
          <Ionicons name="rainy-outline" size={18} color="#C4ECCB" style={styles.statIcon} />
          <Text style={styles.metricValue}>{hasWeather ? `${weather.precipitationPercent}%` : '--'}</Text>
          <Text style={styles.metricLabel}>Precip.</Text>
        </View>

        <View style={styles.metricDivider} />

        {/* Metric 3: Wind */}
        <View style={styles.metricColumn}>
          <MaterialCommunityIcons name="weather-windy" size={18} color="#C4ECCB" style={styles.statIcon} />
          <Text style={styles.metricValue}>{hasWeather ? `${weather.windSpeedKmh} km/h` : '--'}</Text>
          <Text style={styles.metricLabel}>Wind</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 28,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1E3C25',
  },
  // Location pill
  locationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    zIndex: 2,
  },
  locationTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(7, 24, 12, 0.72)', // Frosted dark glass tint
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 6,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.28)', // Clear glass border
    flexShrink: 1,
    maxWidth: '72%',
  },
  locationText: {
    flexShrink: 1,
    color: '#EAF6EC',
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  updatedText: {
    marginLeft: 'auto',
    color: 'rgba(234, 246, 236, 0.8)',
    fontSize: 10,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  iconGlow: {
    textShadowColor: 'rgba(124, 217, 88, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },

  // Temperature Row with highlighted pods
  temperatureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 4,
    zIndex: 2,
  },
  // Frosted pod for Temperature highlight
  tempHighlightPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(5, 20, 10, 0.75)', // High contrast frosted pod
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  tempValue: {
    fontSize: 48,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Georgia',
    lineHeight: 52,
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  tempDegree: {
    fontSize: 22,
    color: '#C6F6D5', // Bright refreshing mint accent
    fontWeight: '700',
    marginTop: 5,
    marginLeft: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },

  // Frosted pod for Weather condition & animated Sun
  weatherRightPod: {
    alignItems: 'flex-end',
    backgroundColor: 'rgba(5, 20, 10, 0.75)', // High contrast frosted pod
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  sunAnimationWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  sunHalo: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 213, 79, 0.28)', // Soft pulsing ambient aura
  },
  sunIcon: {
    textShadowColor: 'rgba(255, 204, 0, 0.85)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  conditionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  highLowText: {
    color: '#D4EED8',
    fontSize: 11,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },

  // Room for the tallest sprout above the metrics
  centerSpacer: {
    height: 104,
    marginHorizontal: -16,
  },

  // Bottom Frosted Glass Stats Panel
  glassMetricsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(6, 22, 11, 0.82)', // Deep frosted glass fill for maximum clarity
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.26)', // Crisp light glass border
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 2,
  },
  metricColumn: {
    flex: 1,
    alignItems: 'center',
  },
  statIcon: {
    marginBottom: 3,
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  metricValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 1,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  metricLabel: {
    color: '#C8ECCF', // Clear mint label
    fontSize: 11,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  metricDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
});
