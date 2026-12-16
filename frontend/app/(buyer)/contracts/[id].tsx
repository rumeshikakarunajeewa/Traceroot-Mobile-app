import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CancellationRequest,
  cancellationService,
} from '../../../src/services/cancellation.service';
import { BuybackAgreement, contractsService } from '../../../src/services/contracts.service';
import { useAuth } from '../../../src/store/authStore';
import { useDarkMode } from '../../../src/store/uiStore';

const SERIF_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

const STATUS_META: Record<
  BuybackAgreement['status'],
  { label: string; bg: string; fg: string; icon: keyof typeof MaterialCommunityIcons.glyphMap; help: string }
> = {
  pending: {
    label: 'Awaiting farmer',
    bg: '#FEF3C7',
    fg: '#B45309',
    icon: 'clock-outline',
    help: 'The farmer has not responded yet. You can withdraw the offer until they accept.',
  },
  active: {
    label: 'Accepted',
    bg: '#DCFCE7',
    fg: '#15803D',
    icon: 'handshake-outline',
    help: 'The farmer accepted. Mark it fulfilled once you have received the produce.',
  },
  fulfilled: {
    label: 'Fulfilled',
    bg: '#DBEAFE',
    fg: '#1E40AF',
    icon: 'check-decagram-outline',
    help: 'This agreement is complete.',
  },
  rejected: {
    label: 'Declined',
    bg: '#FEE2E2',
    fg: '#B91C1C',
    icon: 'close-circle-outline',
    help: 'The farmer declined this offer. You can send them a new one.',
  },
  cancelled: {
    label: 'Withdrawn',
    bg: '#F1F5F9',
    fg: '#475569',
    icon: 'cancel',
    help: 'This agreement was withdrawn or cancelled.',
  },
};

function formatDate(iso?: string): string {
  if (!iso) return 'Not set';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export default function BuyerAgreementDetailScreen() {
  const [isDark] = useDarkMode();
  const { user } = useAuth();
  const buyerId = user?.id;
  const { id } = useLocalSearchParams<{ id: string }>();

  const [agreement, setAgreement] = useState<BuybackAgreement | null>(null);
  const [cancelRequest, setCancelRequest] = useState<CancellationRequest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    if (!id || !buyerId) {
      setIsLoading(false);
      return;
    }
    try {
      setLoadError(null);
      const row = await contractsService.getBuyerAgreementById(id, buyerId);
      setAgreement(row);
      if (row) {
        const latest = await cancellationService.getLatestRequests('agreement', [row.id]);
        setCancelRequest(latest[row.id] ?? null);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this agreement.');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [id, buyerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  // Live: the farmer accepting or declining updates this screen
  useEffect(() => {
    if (!buyerId) return;
    return contractsService.subscribeToBuybacks(buyerId, () => void load());
  }, [buyerId, load]);

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace('/(buyer)/contracts' as any);

  const changeStatus = (status: 'cancelled' | 'fulfilled') => {
    if (!agreement) return;
    const withdraw = status === 'cancelled';
    Alert.alert(
      withdraw ? 'Withdraw offer?' : 'Mark as fulfilled?',
      withdraw
        ? `${agreement.farmerName} will no longer be able to accept ${agreement.agreementCode}.`
        : `Confirm you have received ${agreement.targetQuantity} ${agreement.unit} of ${agreement.cropName}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: withdraw ? 'Withdraw' : 'Mark fulfilled',
          style: withdraw ? 'destructive' : 'default',
          onPress: async () => {
            setBusy(true);
            try {
              const res = await contractsService.updateBuybackStatus(agreement.id, status);
              if (!res.success) {
                Alert.alert('Could not update agreement', res.error || 'Please try again.');
                return;
              }
              await load();
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const submitCancellation = async () => {
    if (!agreement) return;
    const reason = cancelReason.trim();
    if (reason.length < 10) {
      Alert.alert('Add a reason', 'Please explain why in at least 10 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await cancellationService.requestCancellation('agreement', agreement.id, reason);
      if (!res.success) {
        Alert.alert('Could not send request', res.error || 'Please try again.');
        return;
      }
      setCancelRequest(res.request ?? null);
      setShowCancelForm(false);
      setCancelReason('');
      Alert.alert('Request sent', 'An admin will review your cancellation request.');
    } finally {
      setBusy(false);
    }
  };

  const withdrawCancellation = async () => {
    if (!cancelRequest) return;
    setBusy(true);
    try {
      const res = await cancellationService.withdrawRequest(cancelRequest.id);
      if (!res.success) {
        Alert.alert('Could not withdraw request', res.error || 'Please try again.');
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openChat = () => {
    if (!agreement) return;
    router.push({
      pathname: '/(buyer)/messages/[userId]',
      params: { userId: agreement.farmerId, name: agreement.farmerName, category: 'Request' },
    } as any);
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={[styles.backBtn, isDark && styles.cardDark]} accessibilityLabel="Go back">
        <Feather name="arrow-left" size={20} color={isDark ? '#F0F5F1' : '#162C1A'} />
      </TouchableOpacity>
      <Text style={[styles.headerTitle, isDark && styles.textDark]}>Agreement</Text>
    </View>
  );

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top']}>
        {header}
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color={isDark ? '#4ADE80' : '#1E462C'} />
      </SafeAreaView>
    );
  }

  if (!agreement) {
    return (
      <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top']}>
        {header}
        <View style={[styles.card, styles.emptyCard, isDark && styles.cardDark]}>
          <MaterialCommunityIcons name="file-question-outline" size={40} color="#8A9E8D" />
          <Text style={[styles.emptyTitle, isDark && styles.textDark]}>Agreement not found</Text>
          <Text style={[styles.muted, isDark && styles.mutedDark]}>
            {loadError || 'It may have been removed, or it belongs to another account.'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const meta = STATUS_META[agreement.status];
  const pendingCancel = cancelRequest?.status === 'pending' ? cancelRequest : null;
  const timeline: { label: string; done: boolean }[] = [
    { label: 'Offer sent', done: true },
    {
      label: agreement.status === 'rejected' ? 'Declined by farmer' : 'Accepted by farmer',
      done: ['active', 'fulfilled', 'rejected'].includes(agreement.status),
    },
    { label: 'Produce delivered', done: agreement.status === 'fulfilled' },
  ];

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]} edges={['top']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {header}
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
      >
        {/* Summary */}
        <View style={[styles.card, isDark && styles.cardDark]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.code, isDark && styles.mutedDark]}>{agreement.agreementCode}</Text>
            <View style={[styles.badge, { backgroundColor: meta.bg }]}>
              <MaterialCommunityIcons name={meta.icon} size={13} color={meta.fg} />
              <Text style={[styles.badgeText, { color: meta.fg }]}>{meta.label}</Text>
            </View>
          </View>
          <Text style={[styles.crop, isDark && styles.textDark]}>{agreement.cropName}</Text>
          <Text style={[styles.muted, isDark && styles.mutedDark]}>{meta.help}</Text>

          <View style={[styles.metrics, isDark && styles.metricsDark]}>
            <View style={styles.metric}>
              <Text style={[styles.metricLabel, isDark && styles.mutedDark]}>Quantity</Text>
              <Text style={[styles.metricValue, isDark && styles.textDark]}>
                {agreement.targetQuantity} {agreement.unit}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={[styles.metricLabel, isDark && styles.mutedDark]}>Price</Text>
              <Text style={[styles.metricValue, isDark && styles.textDark]}>
                LKR {agreement.agreedPrice}/{agreement.unit}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={[styles.metricLabel, isDark && styles.mutedDark]}>Total</Text>
              <Text style={[styles.metricValue, styles.accent, isDark && styles.accentDark]}>
                LKR {Math.round(agreement.totalCommitment).toLocaleString()}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <Feather name="calendar" size={14} color={isDark ? '#98B39B' : '#6B7E6F'} />
            <Text style={[styles.infoText, isDark && styles.mutedDark]}>
              Deliver by {formatDate(agreement.deadline)}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Feather name="send" size={14} color={isDark ? '#98B39B' : '#6B7E6F'} />
            <Text style={[styles.infoText, isDark && styles.mutedDark]}>Sent {formatDate(agreement.createdAt)}</Text>
          </View>
          {agreement.notes ? (
            <View style={[styles.notes, isDark && styles.metricsDark]}>
              <Text style={[styles.notesText, isDark && styles.mutedDark]}>{agreement.notes}</Text>
            </View>
          ) : null}
        </View>

        {/* Farmer */}
        <Text style={[styles.section, isDark && styles.mutedDark]}>Farmer</Text>
        <View style={[styles.card, styles.farmerCard, isDark && styles.cardDark]}>
          {agreement.farmerAvatar ? (
            <Image source={{ uri: agreement.farmerAvatar }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarText}>{initials(agreement.farmerName)}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.farmerName, isDark && styles.textDark]}>{agreement.farmerName}</Text>
            <Text style={[styles.muted, isDark && styles.mutedDark]}>{agreement.farmerDistrict}</Text>
          </View>
          <TouchableOpacity style={[styles.chatBtn, isDark && styles.chatBtnDark]} onPress={openChat}>
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={isDark ? '#4ADE80' : '#1E462C'} />
            <Text style={[styles.chatText, isDark && styles.accentDark]}>Chat</Text>
          </TouchableOpacity>
        </View>

        {/* Progress */}
        <Text style={[styles.section, isDark && styles.mutedDark]}>Progress</Text>
        <View style={[styles.card, isDark && styles.cardDark]}>
          {timeline.map((step, i) => (
            <View key={step.label} style={styles.stepRow}>
              <View style={styles.stepRail}>
                <View
                  style={[
                    styles.stepDot,
                    step.done && styles.stepDotDone,
                    agreement.status === 'rejected' && i === 1 && styles.stepDotRejected,
                  ]}
                />
                {i < timeline.length - 1 ? (
                  <View style={[styles.stepLine, timeline[i + 1].done && styles.stepLineDone]} />
                ) : null}
              </View>
              <Text style={[styles.stepText, isDark && styles.textDark, !step.done && styles.stepTextTodo]}>
                {step.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Cancellation request status */}
        {cancelRequest && cancelRequest.status !== 'withdrawn' ? (
          <View style={[styles.card, styles.requestCard, isDark && styles.cardDark]}>
            <Text style={[styles.requestTitle, isDark && styles.textDark]}>
              Cancellation request {cancelRequest.requestCode} ·{' '}
              {cancelRequest.status === 'pending'
                ? 'awaiting admin review'
                : cancelRequest.status === 'approved'
                  ? 'approved'
                  : 'rejected'}
            </Text>
            <Text style={[styles.muted, isDark && styles.mutedDark]}>{cancelRequest.reason}</Text>
            {cancelRequest.adminNotes ? (
              <Text style={[styles.muted, isDark && styles.mutedDark]}>Admin: {cancelRequest.adminNotes}</Text>
            ) : null}
            {pendingCancel && cancelRequest.requestedBy === buyerId ? (
              <TouchableOpacity onPress={() => void withdrawCancellation()} disabled={busy}>
                <Text style={styles.link}>Withdraw request</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Actions */}
        {agreement.status === 'pending' ? (
          <TouchableOpacity
            style={[styles.secondaryBtn, styles.dangerBtn, busy && styles.disabled]}
            disabled={busy}
            onPress={() => changeStatus('cancelled')}
          >
            <Text style={styles.dangerText}>Withdraw offer</Text>
          </TouchableOpacity>
        ) : null}

        {agreement.status === 'active' ? (
          <>
            <TouchableOpacity
              style={[styles.primaryBtn, busy && styles.disabled]}
              disabled={busy || !!pendingCancel}
              onPress={() => changeStatus('fulfilled')}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Mark as fulfilled</Text>}
            </TouchableOpacity>

            {!pendingCancel ? (
              showCancelForm ? (
                <View style={[styles.card, isDark && styles.cardDark, { marginTop: 12 }]}>
                  <Text style={[styles.requestTitle, isDark && styles.textDark]}>Request cancellation</Text>
                  <Text style={[styles.muted, isDark && styles.mutedDark]}>
                    The farmer already accepted, so an admin reviews cancellations.
                  </Text>
                  <TextInput
                    value={cancelReason}
                    onChangeText={setCancelReason}
                    multiline
                    maxLength={500}
                    placeholder="Why do you need to cancel?"
                    placeholderTextColor="#9AA89C"
                    style={[styles.input, isDark && styles.inputDark]}
                  />
                  <View style={styles.rowGap}>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1, marginTop: 0 }]}
                      onPress={() => {
                        setShowCancelForm(false);
                        setCancelReason('');
                      }}
                    >
                      <Text style={styles.secondaryText}>Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, styles.dangerBtn, { flex: 1, marginTop: 0 }, busy && styles.disabled]}
                      disabled={busy}
                      onPress={() => void submitCancellation()}
                    >
                      <Text style={styles.dangerText}>Send request</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShowCancelForm(true)}>
                  <Text style={styles.secondaryText}>Request cancellation</Text>
                </TouchableOpacity>
              )
            ) : null}
          </>
        ) : null}

        {agreement.status === 'rejected' || agreement.status === 'cancelled' ? (
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() =>
              router.push({
                pathname: '/(buyer)/contracts/new' as any,
                params: {
                  farmerId: agreement.farmerId,
                  cropName: agreement.cropName,
                  price: String(agreement.agreedPrice),
                  unit: agreement.unit,
                },
              })
            }
          >
            <Text style={styles.primaryText}>Send a new offer</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F2EB' },
  safeDark: { backgroundColor: '#0E1710' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: '#162C1A', fontFamily: SERIF_FONT },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  scroll: { paddingHorizontal: 20, paddingBottom: 48 },

  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#ECE7DC', padding: 16 },
  cardDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  emptyCard: { margin: 20, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1C3723' },

  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 10, marginTop: 10 },
  code: { fontSize: 12, fontWeight: '800', color: '#6B7E6F', letterSpacing: 0.4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  crop: { fontSize: 24, fontWeight: '700', color: '#1C3723', fontFamily: SERIF_FONT, marginTop: 4 },
  muted: { fontSize: 12.5, color: '#6B7E6F', lineHeight: 18, marginTop: 3 },

  metrics: { flexDirection: 'row', backgroundColor: '#F7F5EE', borderRadius: 12, padding: 12, marginTop: 12 },
  metricsDark: { backgroundColor: '#1E2F22' },
  metric: { flex: 1 },
  metricLabel: { fontSize: 10.5, color: '#6B7E6F', marginBottom: 2 },
  metricValue: { fontSize: 13.5, fontWeight: '700', color: '#1C3723' },
  accent: { color: '#1E462C', fontWeight: '800' },

  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  infoText: { fontSize: 13, color: '#4F6253' },
  notes: { backgroundColor: '#F7F5EE', borderRadius: 12, padding: 12, marginTop: 12 },
  notesText: { fontSize: 13, color: '#4F6253', lineHeight: 19 },

  section: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6B7E6F',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  farmerCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  avatarFallback: { backgroundColor: '#E3EFE4', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '800', color: '#1E462C' },
  farmerName: { fontSize: 16, fontWeight: '700', color: '#1C3723' },
  chatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#EAF3E9',
  },
  chatBtnDark: { backgroundColor: '#1E2F22' },
  chatText: { fontSize: 13, fontWeight: '700', color: '#1E462C' },

  stepRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 34 },
  stepRail: { width: 22, alignItems: 'center' },
  stepDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#E2DED4', marginTop: 3 },
  stepDotDone: { backgroundColor: '#2F7A45' },
  stepDotRejected: { backgroundColor: '#DC2626' },
  stepLine: { width: 2, flex: 1, minHeight: 18, backgroundColor: '#E2DED4', marginVertical: 2 },
  stepLineDone: { backgroundColor: '#2F7A45' },
  stepText: { fontSize: 14, fontWeight: '600', color: '#1C3723', marginLeft: 8 },
  stepTextTodo: { color: '#A3B0A5' },

  requestCard: { marginTop: 14, borderColor: '#F5D9A8' },
  requestTitle: { fontSize: 14, fontWeight: '700', color: '#1C3723' },
  link: { fontSize: 13, fontWeight: '700', color: '#B45309', marginTop: 8 },

  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    padding: 12,
    minHeight: 80,
    textAlignVertical: 'top',
    fontSize: 14,
    color: '#1C3723',
    marginTop: 10,
  },
  inputDark: { backgroundColor: '#111D14', borderColor: '#2A402F', color: '#F0F5F1' },

  primaryBtn: {
    backgroundColor: '#1E462C',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#D6DFD3',
    backgroundColor: '#FFFFFF',
  },
  secondaryText: { color: '#1E462C', fontSize: 14, fontWeight: '700' },
  dangerBtn: { borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' },
  dangerText: { color: '#B91C1C', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
