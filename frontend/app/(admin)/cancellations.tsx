import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal, PopupCard } from '@/components/ui/Popup';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDarkMode } from '@/store/uiStore';
import { colors, darkColors, spacing, radius } from '@/lib/theme';
import { AdminTabBar } from '@/components/admin/AdminTabBar';
import {
  AdminCancellationRequest,
  CancellationStatus,
  cancellationService,
} from '@/services/cancellation.service';

type Filter = 'pending' | 'approved' | 'rejected' | 'all';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

const lkr = (n?: number) => `LKR ${Math.round(n ?? 0).toLocaleString()}`;
const when = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';

const STATUS_STYLE: Record<CancellationStatus, { bg: string; fg: string; label: string }> = {
  pending: { bg: '#FEF3C7', fg: '#92400E', label: 'Waiting' },
  approved: { bg: '#DCFCE7', fg: '#166534', label: 'Approved' },
  rejected: { bg: '#FEE2E2', fg: '#991B1B', label: 'Rejected' },
  withdrawn: { bg: '#E5E7EB', fg: '#374151', label: 'Withdrawn' },
};

export default function AdminCancellationsScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const theme = isDark ? darkColors : colors;

  const [filter, setFilter] = useState<Filter>('pending');
  const [requests, setRequests] = useState<AdminCancellationRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [decision, setDecision] = useState<{ request: AdminCancellationRequest; kind: 'approve' | 'reject' } | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const mounted = useRef(true);
  const card = isDark ? '#18271C' : '#FFFFFF';
  const main = isDark ? '#F0F5F1' : '#16301A';
  const muted = isDark ? '#A2BBA6' : '#6B7E6C';

  const load = useCallback(async () => {
    try {
      const rows = await cancellationService.adminListRequests();
      if (!mounted.current) return;
      setRequests(rows);
      setError(null);
    } catch (err: any) {
      if (mounted.current) setError(err?.message || 'Could not load cancellation requests.');
    } finally {
      if (mounted.current) {
        setLoaded(true);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const t = setTimeout(load, 0);
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = cancellationService.subscribe(
      () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(load, 500);
      },
      setIsLive
    );
    // Safety net in case a realtime event is missed.
    const poll = setInterval(load, 60_000);
    return () => {
      mounted.current = false;
      clearTimeout(t);
      if (debounce) clearTimeout(debounce);
      clearInterval(poll);
      unsubscribe();
    };
  }, [load]);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, all: requests.length };
    requests.forEach((r) => {
      if (r.status === 'pending' || r.status === 'approved' || r.status === 'rejected') c[r.status] += 1;
    });
    return c;
  }, [requests]);

  const visible = useMemo(
    () => (filter === 'all' ? requests : requests.filter((r) => r.status === filter)),
    [requests, filter]
  );

  const openDecision = (request: AdminCancellationRequest, kind: 'approve' | 'reject') => {
    setNotes('');
    setDecision({ request, kind });
  };

  const submitDecision = async () => {
    if (!decision || submitting) return;
    if (decision.kind === 'reject' && notes.trim().length === 0) return;
    setSubmitting(true);
    try {
      const res = await cancellationService.adminReview(decision.request, decision.kind, notes);
      if (!res.success) {
        Alert.alert('Decision not saved', res.error || 'Please try again.');
        return;
      }
      const r = decision.request;
      setDecision(null);
      Alert.alert(
        decision.kind === 'approve' ? 'Cancellation approved' : 'Cancellation rejected',
        r.targetType === 'agreement'
          ? decision.kind === 'approve'
            ? `Agreement ${r.targetCode} has been cancelled. The buyer and farmer have been notified.`
            : `The agreement stays in place. The ${r.requesterRole} can see your reason.`
          : decision.kind === 'approve'
          ? r.targetType === 'application'
            ? r.requesterRole === 'supplier' ? 'The application was rejected and the slot released.' : `The farmer's selection for project ${r.targetCode} has been cancelled.`
            : `Project ${r.targetCode} is closed.`
          : r.targetType === 'application'
            ? `The farmer's selection for project ${r.targetCode} remains active. The ${r.requesterRole} can see your reason.`
            : `${r.targetCode} stays active. The ${r.requesterRole} can see your reason.`
      );
      void load();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#0E1710' : '#F8F5F0' }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + 120 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={theme.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(admin)' as any))}
            style={[styles.backBtn, { backgroundColor: card }]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Feather name="chevron-left" size={20} color={main} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.headerSub, { color: muted }]}>Projects and long-term agreements</Text>
            <Text style={[styles.headerTitle, { color: isDark ? '#F0F5F1' : '#114B25' }]}>Cancellation requests</Text>
          </View>
        </View>

        <View style={[styles.liveBadge, { backgroundColor: isDark ? '#1C3122' : '#E8F5E9' }]}>
          <View style={[styles.liveDot, isLive && styles.liveDotOn]} />
          <Text style={[styles.liveText, { color: isDark ? '#A2BBA6' : '#2E5E3A' }]}>
            {isLive ? 'Live' : 'Connecting…'} · Review project and agreement cancellations
          </Text>
        </View>

        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const selected = f.key === filter;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[styles.chip, selected ? styles.chipOn : { backgroundColor: card }]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.chipText, { color: selected ? '#FFFFFF' : muted }]}>
                  {f.label} {counts[f.key] > 0 ? `· ${counts[f.key]}` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {error && (
          <View style={styles.errorBox}>
            <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#C45A1A" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {!loaded ? (
          <ActivityIndicator style={{ marginTop: spacing.xl }} color={theme.primary} />
        ) : visible.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: card }]}>
            <MaterialCommunityIcons name="check-circle-outline" size={34} color={muted} />
            <Text style={[styles.emptyText, { color: muted }]}>
              {filter === 'pending' ? 'No cancellation requests are waiting for review.' : 'No requests here.'}
            </Text>
          </View>
        ) : (
          visible.map((r) => {
            const st = STATUS_STYLE[r.status];
            return (
              <View key={r.id} style={[styles.card, { backgroundColor: card }]}>
                <View style={styles.cardTop}>
                  <View style={[styles.typeIcon, { backgroundColor: '#EDE9FE' }]}>
                    <MaterialCommunityIcons
                      name="sprout-outline"
                      size={18}
                      color="#6D28D9"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: main }]}>
                      {r.targetType === 'agreement' ? 'Agreement ' : r.targetType === 'application' ? (r.requesterRole === 'supplier' ? 'Supplier rejection · ' : 'Farmer application · ') : 'Project '}
                      {r.targetCode} · {r.cropName}
                    </Text>
                    <Text style={[styles.cardSub, { color: muted }]}>
                      {r.requestCode} · {when(r.createdAt)}
                    </Text>
                  </View>
                  <View style={[styles.pill, { backgroundColor: st.bg }]}>
                    <Text style={[styles.pillText, { color: st.fg }]}>{st.label}</Text>
                  </View>
                </View>

                <View style={[styles.detailBox, { backgroundColor: isDark ? '#0E1710' : '#F6F8F5' }]}>
                  <Text style={[styles.detail, { color: main }]}>
                    Requested by <Text style={styles.bold}>{r.requesterName}</Text> ({r.requesterRole})
                  </Text>
                  <Text style={[styles.detail, { color: muted }]}>
                    {r.targetType === 'agreement'
                      ? r.requesterRole === 'farmer' ? `Buyer: ${r.buyerName}` : `Farmer: ${r.farmerName}`
                      : `Supplier: ${r.supplierName}`}
                  </Text>
                    <Text style={[styles.detail, { color: muted }]}>
                      {r.targetType === 'agreement'
                        ? `${r.quantity} ${r.unit} · Delivery ${r.deliveryDate}`
                        : `${lkr(r.price)}/${r.unit}`}
                    </Text>
                  <Text style={[styles.detail, { color: muted }]}>Current status: {r.targetStatus}</Text>
                </View>

                <Text style={[styles.reasonLabel, { color: muted }]}>Reason</Text>
                <Text style={[styles.reason, { color: main }]}>{r.reason}</Text>

                {r.status !== 'pending' && (r.adminNotes || r.reviewerName) && (
                  <Text style={[styles.reviewNote, { color: muted }]}>
                    {r.status === 'withdrawn' ? 'Withdrawn' : `Reviewed by ${r.reviewerName ?? 'admin'}`} {when(r.reviewedAt)}
                    {r.adminNotes ? ` · ${r.adminNotes}` : ''}
                  </Text>
                )}

                {r.status === 'pending' && (
                  <View style={styles.actions}>
                    <TouchableOpacity
                      onPress={() => openDecision(r, 'reject')}
                      style={[styles.actionBtn, { borderColor: isDark ? '#3A5A40' : '#2E5E3A' }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Reject cancellation ${r.requestCode}`}
                    >
                      <Feather name="x" size={16} color={isDark ? '#CFE3D2' : '#2E5E3A'} />
                      <Text style={[styles.actionText, { color: isDark ? '#CFE3D2' : '#2E5E3A' }]}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => openDecision(r, 'approve')}
                      style={[styles.actionBtn, styles.approveBtn]}
                      accessibilityRole="button"
                      accessibilityLabel={`Approve cancellation ${r.requestCode}`}
                    >
                      <Feather name="check" size={16} color="#FFFFFF" />
                      <Text style={[styles.actionText, { color: '#FFFFFF' }]}>Approve cancellation</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={!!decision} transparent animationType="fade" onRequestClose={() => setDecision(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => !submitting && setDecision(null)} />
          {decision && (
            <PopupCard compact tone="warning" dark={!!isDark}>
              <Text style={[styles.sheetTitle, { color: main }]}>
                {decision.kind === 'approve' ? 'Approve cancellation?' : 'Reject cancellation?'}
              </Text>
              <Text style={[styles.sheetText, { color: muted }]}>
                {decision.kind === 'approve'
                  ? decision.request.targetType === 'agreement'
                    ? `Agreement ${decision.request.targetCode} will be cancelled. This cannot be undone.`
                    : `Project ${decision.request.targetCode} will be closed. This cannot be undone.`
                  : `${decision.request.targetCode} stays active. Tell the ${decision.request.requesterRole} why.`}
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder={decision.kind === 'approve' ? decision.request.targetType === 'agreement' ? `Note for the ${decision.request.requesterRole} (optional)` : 'Note for both parties (optional)' : 'Reason for rejecting (required)'}
                placeholderTextColor={muted}
                multiline
                maxLength={500}
                editable={!submitting}
                style={[
                  styles.input,
                  { color: main, borderColor: isDark ? '#2F4A35' : '#D6DED4', backgroundColor: isDark ? '#0E1710' : '#F8F5F0' },
                ]}
                accessibilityLabel="Admin note"
              />
              <View style={styles.actions}>
                <TouchableOpacity
                  onPress={() => setDecision(null)}
                  disabled={submitting}
                  style={[styles.actionBtn, { borderColor: isDark ? '#2F4A35' : '#D6DED4' }]}
                >
                  <Text style={[styles.actionText, { color: main }]}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={submitDecision}
                  disabled={submitting || (decision.kind === 'reject' && notes.trim().length === 0)}
                  style={[
                    styles.actionBtn,
                    decision.kind === 'approve' ? styles.dangerBtn : styles.approveBtn,
                    (submitting || (decision.kind === 'reject' && notes.trim().length === 0)) && { opacity: 0.5 },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={[styles.actionText, { color: '#FFFFFF' }]}>
                      {decision.kind === 'approve' ? 'Approve & cancel' : 'Reject request'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </PopupCard>
          )}
        </KeyboardAvoidingView>
      </Modal>

      <AdminTabBar activeTab="overview" />
    </View>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 6,
  elevation: 2,
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  backBtn: { width: 40, height: 40, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', ...shadow },
  headerText: { flex: 1 },
  headerSub: { fontSize: 12, fontWeight: '500' },
  headerTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#A6C0A1' },
  liveDotOn: { backgroundColor: '#2E7D32' },
  liveText: { flex: 1, fontSize: 11, fontWeight: '600' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, ...shadow },
  chipOn: { backgroundColor: '#2E5E3A' },
  chipText: { fontSize: 12, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(196, 90, 26, 0.1)',
    padding: 10,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  errorText: { flex: 1, color: '#C45A1A', fontSize: 12, fontWeight: '600' },
  empty: { alignItems: 'center', padding: spacing.xl, borderRadius: 20, gap: 8, ...shadow },
  emptyText: { fontSize: 13, textAlign: 'center' },
  card: { borderRadius: 20, padding: 14, marginBottom: spacing.sm, ...shadow },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  typeIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardSub: { fontSize: 11, marginTop: 2 },
  pill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.full },
  pillText: { fontSize: 10, fontWeight: '800' },
  detailBox: { borderRadius: 12, padding: 10, marginTop: 10, gap: 3 },
  detail: { fontSize: 12, lineHeight: 17 },
  bold: { fontWeight: '800' },
  reasonLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 10 },
  reason: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  reviewNote: { fontSize: 11, marginTop: 8, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 44,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtn: { backgroundColor: '#1E3523', borderColor: '#1E3523' },
  dangerBtn: { backgroundColor: '#B91C1C', borderColor: '#B91C1C' },
  actionText: { fontSize: 13, fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(6, 22, 18, 0.62)', justifyContent: 'center', padding: 20 },
  sheetTitle: { textAlign: 'center', fontSize: 20, fontWeight: '800', marginBottom: 6 },
  sheetText: { textAlign: 'center', fontSize: 14, lineHeight: 21, marginBottom: 12 },
  input: { minHeight: 90, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 14, textAlignVertical: 'top' },
});
