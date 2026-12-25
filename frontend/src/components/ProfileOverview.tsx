import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import {
  ActivityIndicator, Image, ImageBackground, RefreshControl, ScrollView, StyleSheet, Switch,
  Text, TouchableOpacity, View, type ImageSourcePropType,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/languageStore';

type Icon = keyof typeof MaterialCommunityIcons.glyphMap;
type Entry = { icon: Icon; label: string; value: string | number | null | undefined };

interface ProfileOverviewProps {
  dark: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onEdit: () => void;
  name: string;
  avatar?: ImageSourcePropType | null;
  background: ImageSourcePropType;
  role: string;
  verified?: boolean;
  subtitle: string;
  bio?: string;
  stats: Entry[];
  details: Entry[];
  location: React.ReactNode;
  locating: boolean;
  onLocate: () => void;
  children: React.ReactNode;
  onExpand?: (expanded: boolean) => void;
  notifications: boolean;
  onNotifications: (value: boolean) => void;
  onDarkMode: (value: boolean) => void;
  onLogout: () => void;
}

function GoldSweep() {
  const reducedMotion = useReducedMotion();
  const position = useSharedValue(-65);
  useFocusEffect(useCallback(() => {
    if (reducedMotion) return;
    position.value = -65;
    position.value = withRepeat(
      withSequence(
        withTiming(65, { duration: 1700, easing: Easing.linear }),
        withDelay(3000, withTiming(-65, { duration: 0 })),
      ),
      -1,
    );
    return () => cancelAnimation(position);
  }, [position, reducedMotion]));

  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: `${position.value}%` as const }],
  }));
  if (reducedMotion) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, motion]}>
      <LinearGradient
        colors={['#FFCC4400', '#FFCC4440', '#FFF2AABF', '#FFCC4440', '#FFCC4400']}
        locations={[0.39, 0.48, 0.5, 0.52, 0.61]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.sweep}
      />
    </Animated.View>
  );
}

export function ProfileOverview(props: ProfileOverviewProps) {
  const { dark, name, avatar, role, stats, details } = props;
  const { t } = useLanguage();
  const { bottom } = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const ink = dark ? '#E7F2E9' : '#16351E';
  const muted = dark ? '#AEC6B5' : '#536F5E';
  const accent = dark ? '#93DBA8' : '#245C35';
  const surface = { backgroundColor: dark ? '#18291F' : '#FFFFFF' };
  const tint = { backgroundColor: dark ? '#253E2D' : '#EBF3ED' };
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: dark ? '#36503D' : '#DDE9DF' };
  const settings = [
    { icon: 'theme-light-dark', label: t('darkMode'), hint: dark ? t('on') : t('off'), value: dark, change: props.onDarkMode },
    { icon: 'bell-outline', label: t('notifications'), hint: t('notificationsSubtitle'), value: props.notifications, change: props.onNotifications },
  ] as const;

  return (
    <View style={[styles.screen, { backgroundColor: dark ? '#0E1710' : '#F5F2EB' }]}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" style={[styles.back, surface]} onPress={() => router.back()}>
          <Feather name="chevron-left" size={22} color={ink} />
        </TouchableOpacity>
        <View style={styles.flex}>
          <Text style={[styles.caption, { color: muted }]}>{t('yourAccount')}</Text>
          <Text style={[styles.title, { color: ink }]}>{t('my')} {t('profile')}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" style={styles.edit} onPress={props.onEdit}>
          <Feather name="edit-3" size={15} color="#FFFFFF" />
          <Text style={styles.editLabel}>{t('edit')}</Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 96 + Math.max(bottom, 20) }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={props.refreshing} onRefresh={props.onRefresh} tintColor={accent} colors={['#245C35']} />}
      >
        <ImageBackground source={props.background} style={styles.hero}>
          <View style={styles.scrim} />
          <View style={styles.identity}>
            {avatar ? <Image source={avatar} style={styles.avatar} /> : (
              <View style={[styles.avatar, styles.center]}>
                <Text style={styles.name}>{name.trim().slice(0, 2).toUpperCase()}</Text>
              </View>
            )}
            <View style={styles.flex}>
              <View style={styles.role}>
                {props.verified && <MaterialCommunityIcons name="shield-check" size={14} color="#245C35" />}
                <Text style={styles.roleLabel}>{role}</Text>
              </View>
              <Text style={styles.name}>{name}</Text>
              {!!props.subtitle && <Text style={styles.subtitle}>{props.subtitle}</Text>}
            </View>
          </View>
          {!!props.bio?.trim() && <Text style={styles.bio}>{props.bio}</Text>}
          <View style={styles.stats}>
            {role === 'Farmer' && <GoldSweep />}
            {stats.map(({ icon, label, value }, index) => (
              <View key={icon} style={[styles.stat, index > 0 && styles.statDivider]}>
                <MaterialCommunityIcons name={icon} size={17} color="#BAE5C4" />
                <Text style={styles.statValue}>{value}</Text>
                <Text style={styles.statLabel}>{label}</Text>
              </View>
            ))}
          </View>
        </ImageBackground>

        <View style={[styles.card, surface]}>
          {details.map(({ icon, label, value }, index) => (
            <View key={icon} style={[styles.row, index > 0 && divider]}>
              <View style={[styles.badge, tint]}>
                <MaterialCommunityIcons name={icon} size={18} color={accent} />
              </View>
              <Text style={[styles.label, { color: muted }]}>{label}</Text>
              <Text selectable style={[styles.value, { color: ink }]}>{value || '—'}</Text>
            </View>
          ))}
        </View>

        <View>
          {props.location}
          <TouchableOpacity accessibilityRole="button" disabled={props.locating} onPress={props.onLocate} style={styles.gps}>
            {props.locating ? <ActivityIndicator color={accent} /> : (
              <>
                <Feather name="crosshair" size={15} color={accent} />
                <Text style={[styles.label, { maxWidth: '90%', color: accent }]}>{t('currentGps')}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={[styles.card, styles.more, surface]}
          onPress={() => {
            setExpanded(!expanded);
            props.onExpand?.(!expanded);
          }}
        >
          <Feather name="layers" size={18} color={accent} />
          <Text style={[styles.flex, styles.strong, { color: ink }]}>{t('moreDetails')}</Text>
          <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={accent} />
        </TouchableOpacity>
        {expanded && props.children}

        <Text style={[styles.section, { color: ink }]}>{t('settings')}</Text>
        <View style={[styles.card, surface]}>
          {settings.map(({ icon, label, hint, value, change }, index) => (
            <View key={icon} style={[styles.row, index > 0 && divider]}>
              <View style={[styles.badge, tint]}>
                <MaterialCommunityIcons name={icon} size={18} color={accent} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.strong, { color: ink }]}>{label}</Text>
                <Text style={[styles.caption, { color: muted }]}>{hint}</Text>
              </View>
              <Switch accessibilityLabel={label} value={value} onValueChange={change}
                trackColor={{ false: dark ? '#385340' : '#DDE6DF', true: '#30834A' }} thumbColor="#FFFFFF" />
            </View>
          ))}
        </View>
        <TouchableOpacity accessibilityRole="button" style={[styles.logout, surface]} onPress={props.onLogout}>
          <Feather name="log-out" size={17} color={dark ? '#FFAB91' : '#AB451E'} />
          <Text style={[styles.strong, { color: dark ? '#FFAB91' : '#AB451E' }]}>{t('logOut')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 21, fontWeight: '800' },
  caption: { fontSize: 12, marginVertical: 2 },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, minHeight: 44, borderRadius: 24, backgroundColor: '#245C35' },
  editLabel: { color: '#FFFFFF', fontWeight: '700' },
  content: { paddingHorizontal: 16, gap: 12 },
  hero: { backgroundColor: '#173923', padding: 18, borderRadius: 24, overflow: 'hidden', gap: 16 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(4,30,15,0.72)' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#386A49' },
  role: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: '#DEF2D8', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 },
  roleLabel: { flexShrink: 1, color: '#20492E', fontSize: 11, fontWeight: '700' },
  name: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', marginVertical: 4 },
  subtitle: { color: '#E4F4E5', fontSize: 12, lineHeight: 17 },
  bio: { color: '#F5FAF6', fontSize: 14, lineHeight: 21 },
  stats: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, backgroundColor: '#FFFFFF1F', borderRadius: 16, overflow: 'hidden' },
  sweep: { ...StyleSheet.absoluteFill, top: -20, bottom: -20, transform: [{ rotate: '10deg' }] },
  stat: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 3 },
  statDivider: { borderLeftWidth: 1, borderColor: '#FFFFFF40' },
  statValue: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
  statLabel: { fontSize: 12, color: '#EDF7EB', textAlign: 'center' },
  card: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 5 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12 },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, maxWidth: '32%', fontWeight: '500' },
  value: { flex: 1, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54 },
  gps: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 8 },
  strong: { fontSize: 15, fontWeight: '600' },
  section: { fontSize: 18, fontWeight: '700', marginTop: 6 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 28, minHeight: 52 },
});
