import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const plants = [
  { x: 78, height: 32, delay: 600 },
  { x: 150, height: 45, delay: 1200 },
  { x: 232, height: 59, delay: 1800 },
  { x: 312, height: 74, delay: 2400 },
];
const position = (x: number): `${number}%` => `${(x / 370) * 100}%`;

function useLoop(duration: number, running: boolean) {
  const [clock] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!running) {
      clock.setValue(duration * 0.6);
      return;
    }
    clock.setValue(0);
    const loop = Animated.loop(Animated.timing(clock, {
      toValue: duration,
      duration,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [clock, duration, running]);
  return clock;
}

export const SeedToSuccess = React.memo(function SeedToSuccess({ active }: { active: boolean }) {
  const reducedMotion = useReducedMotion();
  const time = useLoop(7500, active && !reducedMotion);
  const rain = useLoop(1500, active && !reducedMotion);
  const drift = time.interpolate({ inputRange: [0, 3750, 7500], outputRange: [-10, 10, -10] });

  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#2E5236', '#1B3A28', '#102418']} style={styles.sky} />
      <Animated.View style={[styles.haze, { transform: [{ translateX: drift }] }]}>
        <LinearGradient
          colors={['#6E9B4A66', '#4F6F3A22', '#A9BFA044']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <LinearGradient colors={['#CFEFFF00', '#DFF6FFCC']} style={styles.stream} />
      {[0, 500, 1000].map((delay, i) => {
        const phase = Animated.modulo(Animated.add(rain, 1500 - delay), 1500);
        return (
          <Animated.View key={delay} style={[styles.drop, {
            left: position(147 + i * 3),
            opacity: phase.interpolate({ inputRange: [0, 150, 1250, 1500], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateY: phase.interpolate({ inputRange: [0, 1500], outputRange: [0, 134] }) }],
          }]} />
        );
      })}
      <View style={styles.seed} />
      {plants.map(({ x, height, delay }) => {
        const growth = time.interpolate({
          inputRange: [delay, delay + 1500, 6100 + delay / 5, 6900 + delay / 5],
          outputRange: [0, 1, 1, 0],
          extrapolate: 'clamp',
        });
        const spread = time.interpolate({
          inputRange: [delay + 450, delay + 1650, 6100 + delay / 5, 6900 + delay / 5],
          outputRange: [0, 1, 1, 0],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View key={x} style={[styles.stem, {
            left: position(x), height, opacity: growth,
            transform: [{ scaleY: growth }],
          }]}>
            <Animated.View style={[styles.leaves, { transform: [{ scaleX: spread }] }]}>
              {[-1, 1].map(side => (
                <LinearGradient key={side} colors={['#B7D77A', '#5E8A3A']}
                  style={[styles.leaf, { transform: [{ rotate: `${-side * 17}deg` }] }]} />
              ))}
            </Animated.View>
          </Animated.View>
        );
      })}
      {[48, 112, 196, 270, 340].map((x, i) => {
        const phase = Animated.modulo(Animated.add(time, 7500 - i * 900), 7500);
        return (
          <Animated.View key={x} style={[styles.glint, {
            left: position(x),
            opacity: phase.interpolate({ inputRange: [0, 1300, 3900, 7500], outputRange: [0, 1, 0, 0] }),
            transform: [{ translateY: phase.interpolate({ inputRange: [0, 4500], outputRange: [0, -55] }) }],
          }]} />
        );
      })}
      <LinearGradient colors={['#3A2A1C', '#1A120B']} style={styles.soil} />
    </View>
  );
});

const styles = StyleSheet.create({
  sky: { position: 'absolute', top: -260, bottom: 10, width: '100%' },
  haze: { position: 'absolute', top: -260, bottom: 10, left: -12, right: -12 },
  stream: { position: 'absolute', left: position(150), top: -92, height: 52, width: 2 },
  drop: { position: 'absolute', top: -40, width: 3, height: 5, borderRadius: 2, backgroundColor: '#DFF6FF' },
  seed: { position: 'absolute', left: position(34), bottom: 10, width: 8, height: 5, borderRadius: 4, backgroundColor: '#F1E8D2' },
  stem: {
    position: 'absolute', bottom: 10, width: 3, backgroundColor: '#8DAF5A',
    transformOrigin: 'bottom center',
  },
  leaves: { position: 'absolute', top: -9, left: -22.5, flexDirection: 'row', width: 48 },
  leaf: { width: 24, height: 13, borderRadius: 12 },
  glint: { position: 'absolute', bottom: 6, width: 4, height: 4, borderRadius: 2, backgroundColor: '#FFE3BF' },
  soil: { position: 'absolute', top: 94, height: 220, width: '100%' },
});
