import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';

export function StatsBox({ children, style, solid }: ViewProps & { solid?: boolean }) {
  return (
    <View style={[styles.box, solid && styles.solid, style]}>
      <GoldSweep />
      {children}
    </View>
  );
}

function GoldSweep() {
  const reducedMotion = useReducedMotion();
  const position = useSharedValue(-80);
  useFocusEffect(useCallback(() => {
    if (reducedMotion) return;
    position.set(-80);
    position.set(withRepeat(
      withSequence(
        withDelay(1600, withTiming(80, { duration: 800, easing: Easing.linear })),
        withDelay(2600, withTiming(-80, { duration: 0 })),
      ),
      -1,
    ));
    return () => cancelAnimation(position);
  }, [position, reducedMotion]));

  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: `${position.value}%` as const }],
  }));
  if (reducedMotion) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, motion]}>
      <LinearGradient
        colors={['#FFF1CE00', '#FFF1CE10', '#FFF1CE3D', '#FFF1CE10', '#FFF1CE00']}
        locations={[0.34, 0.40, 0.5, 0.60, 0.66]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.sweep}
      />
    </Animated.View>
  );
}

export const statStyles = StyleSheet.create({
  column: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 3 },
  value: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 25, lineHeight: 30, fontWeight: '700', color: '#FFFFFF', textAlign: 'center',
  },
  label: { fontSize: 12, color: '#FFFFFFBF', lineHeight: 16, textAlign: 'center' },
});

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', overflow: 'hidden',
    paddingVertical: 14, paddingHorizontal: 8, borderRadius: 24,
    borderWidth: 1, borderColor: '#FFFFFF26', backgroundColor: 'rgba(104, 126, 96, 0.48)',
  },
  solid: { backgroundColor: '#38543F' },
  sweep: { ...StyleSheet.absoluteFill, top: -32, bottom: -32, transform: [{ skewX: '-24deg' }] },
});
