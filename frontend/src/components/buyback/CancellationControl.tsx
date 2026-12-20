// src/components/buyback/CancellationControl.tsx
// Shows the latest request's state (waiting for admin, rejected, approved) and
// lets the farmer / supplier send a request with a reason or withdraw their own.

import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal, PopupCard } from '@/components/ui/Popup';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  cancellationService,
  CancellationRequest,
  CancellationTargetType,
} from '../../services/cancellation.service';

const MIN_REASON = 10;

interface Props {
  targetType: CancellationTargetType;
  targetId: string;
  targetLabel: string;
  /** Latest request for this target, if any. */
  request?: CancellationRequest;
  currentUserId?: string;
  isDark: boolean;
  /** Extra line under the button, e.g. what approval will do. */
  approvalNote?: string;
  /** Called after a request is sent or withdrawn. */
  onChanged?: () => void;
  supplierRejection?: boolean;
  compact?: boolean;
}

function formatDate(iso?: string) {
  return iso ? new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

export function CancellationControl({
  targetType,
  targetId,
  targetLabel,
  request,
  currentUserId,
  isDark,
  approvalNote,
  onChanged,
  supplierRejection = false,
  compact,
}: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const muted = isDark ? '#A2BBA6' : '#6B7E6C';
  const main = isDark ? '#F0F5F1' : '#16301A';
  const trimmed = reason.trim();
  const action = supplierRejection ? 'Request rejection' : 'Request cancellation';
  const kind = supplierRejection ? 'Rejection' : 'Cancellation';

  const submit = async () => {
    if (trimmed.length < MIN_REASON || submitting) return;
    setSubmitting(true);
    try {
      const res = await cancellationService.requestCancellation(targetType, targetId, trimmed, supplierRejection);
      if (!res.success) {
        Alert.alert('Request not sent', res.error || 'Please try again.');
        return;
      }
      setModalOpen(false);
      setReason('');
      Alert.alert(
        'Request sent to admin',
        `Your ${kind.toLowerCase()} request ${res.request?.requestCode ?? ''} for ${targetLabel} is waiting for admin approval. The ${targetType} stays active until an admin approves it.`
      );
      onChanged?.();
    } catch (error) {
      console.warn('[CancellationControl] Failed to send cancellation request:', error);
      Alert.alert(
        'Request not sent',
        error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const withdraw = () => {
    if (!request) return;
    Alert.alert('Withdraw request', `Withdraw ${kind.toLowerCase()} request ${request.requestCode}?`, [
      { text: 'Keep request', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          setWithdrawing(true);
          try {
            const res = await cancellationService.withdrawRequest(request.id);
            if (!res.success) Alert.alert('Could not withdraw', res.error || 'Please try again.');
            else onChanged?.();
          } finally {
            setWithdrawing(false);
          }
        },
      },
    ]);
  };

  const isMine = !!request && request.requestedBy === currentUserId;
  const status = request?.status;

  // Waiting for admin
  if (status === 'pending') {
    return (
      <View style={[styles.banner, styles.bannerPending, isDark && styles.bannerPendingDark]}>
        <MaterialCommunityIcons name="clock-alert-outline" size={18} color="#B45309" />
        <View style={styles.bannerBody}>
          <Text style={[styles.bannerTitle, { color: isDark ? '#FBBF24' : '#92400E' }]}>
            {kind} awaiting admin approval
          </Text>
          <Text style={[styles.bannerText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
            {request!.requestCode} · requested by {isMine ? 'you' : `the ${request!.requesterRole}`} on{' '}
            {formatDate(request!.createdAt)}
          </Text>
          {!compact && (
            <Text style={[styles.bannerText, { color: isDark ? '#FCD34D' : '#92400E' }]} numberOfLines={3}>
              Reason: {request!.reason}
            </Text>
          )}
          {isMine && (
            <TouchableOpacity onPress={withdraw} disabled={withdrawing} style={styles.linkBtn}>
              {withdrawing ? (
                <ActivityIndicator size="small" color="#B45309" />
              ) : (
                <Text style={styles.linkText}>Withdraw request</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  // Approved: the target is cancelled
  if (status === 'approved') {
    return (
      <View style={[styles.banner, styles.bannerApproved, isDark && styles.bannerApprovedDark]}>
        <MaterialCommunityIcons name="check-decagram-outline" size={18} color="#B91C1C" />
        <View style={styles.bannerBody}>
          <Text style={[styles.bannerTitle, { color: isDark ? '#FCA5A5' : '#991B1B' }]}>
            Cancelled with admin approval
          </Text>
          <Text style={[styles.bannerText, { color: isDark ? '#FECACA' : '#991B1B' }]}>
            {request!.requestCode} · approved {formatDate(request!.reviewedAt)}
            {request!.adminNotes ? ` · ${request!.adminNotes}` : ''}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View>
      {status === 'rejected' && (
        <View style={[styles.banner, styles.bannerRejected, isDark && styles.bannerRejectedDark]}>
          <MaterialCommunityIcons name="close-octagon-outline" size={18} color="#4B5563" />
          <View style={styles.bannerBody}>
            <Text style={[styles.bannerTitle, { color: main }]}>{kind} request denied</Text>
            <Text style={[styles.bannerText, { color: muted }]}>
              {request!.requestCode} · {formatDate(request!.reviewedAt)}
              {request!.adminNotes ? ` · Admin: ${request!.adminNotes}` : ''}
            </Text>
          </View>
        </View>
      )}

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => setModalOpen(true)}
        style={[styles.requestBtn, isDark && styles.requestBtnDark]}
        accessibilityRole="button"
        accessibilityLabel={`${action} of ${targetLabel}`}
      >
        <MaterialCommunityIcons name="file-cancel-outline" size={17} color="#B91C1C" />
        <Text style={styles.requestBtnText}>{action}</Text>
      </TouchableOpacity>
      <Text style={[styles.hint, { color: muted }]}>
        {supplierRejection ? 'The farmer stays enrolled until an admin approves your request.' : targetType === 'application'
          ? 'An admin must approve your cancellation request before this application is cancelled.'
          : `This ${targetType} has started, so cancelling needs admin approval.`}
        {approvalNote ? ` ${approvalNote}` : ''}
      </Text>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => !submitting && setModalOpen(false)} />
          <PopupCard compact tone="warning" dark={!!isDark}>
            <Text style={[styles.sheetTitle, { color: main }]}>{action}</Text>
            <Text style={[styles.sheetText, { color: muted }]}>
              {`An admin will review your request to ${supplierRejection ? "reject" : "cancel"} ${targetLabel}. It stays active until the request is approved.`}
              {approvalNote ? `\n\n${approvalNote}` : ''}
            </Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder={supplierRejection ? 'Why should this application be rejected?' : 'Why does this need to be cancelled?'}
              placeholderTextColor={muted}
              multiline
              maxLength={500}
              editable={!submitting}
              style={[
                styles.input,
                { color: main, borderColor: isDark ? '#2F4A35' : '#D6DED4', backgroundColor: isDark ? '#0E1710' : '#F8F5F0' },
              ]}
              accessibilityLabel={`Reason for ${kind.toLowerCase()}`}
            />
            <Text style={[styles.counter, { color: trimmed.length < MIN_REASON ? '#B45309' : muted }]}>
              {trimmed.length < MIN_REASON
                ? `At least ${MIN_REASON} characters (${trimmed.length}/${MIN_REASON})`
                : `${trimmed.length}/500`}
            </Text>
            <View style={styles.sheetActions}>
              <TouchableOpacity
                onPress={() => setModalOpen(false)}
                disabled={submitting}
                style={[styles.sheetBtn, { borderColor: isDark ? '#2F4A35' : '#D6DED4' }]}
              >
                <Text style={[styles.sheetBtnText, { color: main }]}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={submit}
                disabled={submitting || trimmed.length < MIN_REASON}
                style={[
                  styles.sheetBtn,
                  styles.sheetBtnDanger,
                  (submitting || trimmed.length < MIN_REASON) && styles.disabled,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.sheetBtnText, { color: '#FFFFFF' }]}>Send to admin</Text>
                )}
              </TouchableOpacity>
            </View>
          </PopupCard>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    marginTop: 10,
  },
  bannerBody: { flex: 1 },
  bannerPending: { backgroundColor: '#FEF3C7' },
  bannerPendingDark: { backgroundColor: '#3A2A0C' },
  bannerApproved: { backgroundColor: '#FEE2E2' },
  bannerApprovedDark: { backgroundColor: '#3A1515' },
  bannerRejected: { backgroundColor: '#F3F4F6' },
  bannerRejectedDark: { backgroundColor: '#1F2A22' },
  bannerTitle: { fontSize: 13, fontWeight: '800', marginBottom: 2 },
  bannerText: { fontSize: 12, lineHeight: 17 },
  linkBtn: { marginTop: 6, alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' },
  linkText: { color: '#B45309', fontSize: 12, fontWeight: '800', textDecorationLine: 'underline' },
  requestBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    backgroundColor: '#FFF5F5',
  },
  requestBtnDark: { backgroundColor: '#2A1515', borderColor: '#7F1D1D' },
  requestBtnText: { color: '#B91C1C', fontSize: 14, fontWeight: '700' },
  hint: { fontSize: 11, textAlign: 'center', marginTop: 6, lineHeight: 15 },
  overlay: { flex: 1, backgroundColor: 'rgba(6, 22, 18, 0.62)', justifyContent: 'center', padding: 20 },
  sheetTitle: { textAlign: 'center', fontSize: 20, fontWeight: '800', marginBottom: 6 },
  sheetText: { textAlign: 'center', fontSize: 14, lineHeight: 21, marginBottom: 12 },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  counter: { fontSize: 11, marginTop: 6, textAlign: 'right' },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  sheetBtn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBtnDanger: { backgroundColor: '#B91C1C', borderColor: '#B91C1C' },
  sheetBtnText: { fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
