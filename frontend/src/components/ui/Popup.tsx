import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import {
  Keyboard, Modal as NativeModal, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type ModalProps,
} from 'react-native';
import { useDarkMode } from '../../store/uiStore';
import { currentPopup, finish, registerLayer, subscribe, type Popup, type PopupTone } from './popupQueue';

const tones = {
  success: { icon: 'check', color: '#146645', tint: '#D4F4E1', night: '#163E30' },
  error: { icon: 'alert-circle', color: '#B13940', tint: '#FFE1DC', night: '#49262A' },
  warning: { icon: 'alert-triangle', color: '#97500E', tint: '#FFEBC6', night: '#493620' },
  info: { icon: 'info', color: '#20617A', tint: '#D9EEF6', night: '#193C49' },
  confirm: { icon: 'help-circle', color: '#23624B', tint: '#DAF1E0', night: '#1E3C30' },
} as const;

export function PopupCard({ tone, dark, children, compact = false }: React.PropsWithChildren<{
  tone: PopupTone; dark: boolean; compact?: boolean;
}>) {
  const palette = tones[tone];
  const base = dark ? '#15231F' : '#FCFDF9';
  return (
    <View style={[styles.shadow, { backgroundColor: base }]}>
      <LinearGradient
        colors={[dark ? palette.night : palette.tint, base]}
        locations={[0, 0.58]}
        style={[styles.surface, { borderColor: dark ? '#FFFFFF20' : '#FFFFFFCC' }]}
      >
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <View style={[styles.halo, compact && styles.compactHalo, { backgroundColor: palette.color + '1C' }]}>
            <View style={[styles.badge, { backgroundColor: dark ? palette.tint : palette.color }]}>
              <Feather name={palette.icon} size={compact ? 22 : 28} color={dark ? palette.night : '#FFFFFF'} />
            </View>
          </View>
          {children}
        </ScrollView>
      </LinearGradient>
    </View>
  );
}

function Message({ popup }: { popup: Popup }) {
  const [themeDark] = useDarkMode();
  const mode = popup.options?.userInterfaceStyle;
  const dark = mode === 'dark' || (mode !== 'light' && themeDark);
  const { width, fontScale } = useWindowDimensions();
  const { title, message, buttons, tone } = popup;
  const stack = buttons.length > 2 || width < 350 || fontScale > 1.2 ||
    buttons.some(button => (button.text?.length ?? 0) > 14);
  const preferred = buttons.find(button => button.isPreferred) ??
    buttons.find(button => button.style === 'destructive') ??
    [...buttons].reverse().find(button => button.style !== 'cancel');

  useEffect(() => { Keyboard.dismiss(); }, [popup]);

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => finish(popup)} />
      <PopupCard tone={tone} dark={dark}>
        <View accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
          {!!title && <Text style={[styles.title, dark && styles.titleDark]}>{title}</Text>}
          {!!message && <Text style={[styles.body, dark && styles.bodyDark]}>{message}</Text>}
        </View>
        <View style={[styles.actions, !stack && styles.row]}>
          {buttons.map((button, index) => {
            const danger = button.style === 'destructive';
            const primary = danger || button === preferred;
            const backgroundColor = danger ? '#B33540' : primary ? '#176347' : dark ? '#293D35' : '#EAF0EA';
            return (
              <Pressable
                key={index}
                accessibilityRole="button"
                onPress={() => finish(popup, button)}
                style={({ pressed }) => [
                  styles.button, !stack && styles.grow, { backgroundColor }, pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.label, (primary || dark) && styles.labelLight]}>
                  {button.text || 'OK'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </PopupCard>
    </View>
  );
}

export function PopupHost() {
  const popup = useSyncExternalStore(subscribe, currentPopup, currentPopup);
  if (!popup) return null;
  return (
    <NativeModal transparent animationType="fade" statusBarTranslucent onRequestClose={() => finish(popup)}>
      <Message key={popup.id} popup={popup} />
    </NativeModal>
  );
}

// Display validation and confirmation messages inside an already open sheet.
export function AppModal({ visible = true, children, onRequestClose, ...props }: ModalProps) {
  const [layer] = useState(() => Symbol('modal'));
  useLayoutEffect(() => visible ? registerLayer(layer) : undefined, [visible, layer]);
  const popup = useSyncExternalStore(subscribe, () => currentPopup(layer), () => undefined);
  return (
    <NativeModal
      {...props}
      visible={visible}
      onRequestClose={popup ? () => finish(popup) : onRequestClose}
    >
      {children}
      {popup && <Message key={popup.id} popup={popup} />}
    </NativeModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill, justifyContent: 'center', paddingHorizontal: 22,
    paddingVertical: 36, backgroundColor: 'rgba(6, 22, 18, 0.62)', zIndex: 1000, elevation: 32,
  },
  shadow: {
    alignSelf: 'center', width: '100%', maxWidth: 384, maxHeight: '100%', borderRadius: 28,
    shadowColor: '#041911', shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.24,
    shadowRadius: 26, elevation: 16,
  },
  surface: { flexShrink: 1, overflow: 'hidden', borderRadius: 28, borderWidth: 1 },
  content: { padding: 22 },
  halo: { width: 70, height: 70, borderRadius: 35, padding: 8, alignSelf: 'center', marginBottom: 16 },
  compactHalo: { width: 52, height: 52, padding: 6, marginBottom: 10 },
  badge: { flex: 1, borderRadius: 30, justifyContent: 'center', alignItems: 'center' },
  title: { textAlign: 'center', color: '#142F25', fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  titleDark: { color: '#F5FBF6' },
  body: { textAlign: 'center', marginTop: 8, fontSize: 15, lineHeight: 22, color: '#52655D' },
  bodyDark: { color: '#C0D1C9' },
  actions: { gap: 10, marginTop: 23 },
  row: { flexDirection: 'row' },
  grow: { flex: 1 },
  button: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center', borderRadius: 15 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  label: { textAlign: 'center', fontWeight: '700', fontSize: 15, color: '#264A39' },
  labelLight: { color: '#FFFFFF' },
});
