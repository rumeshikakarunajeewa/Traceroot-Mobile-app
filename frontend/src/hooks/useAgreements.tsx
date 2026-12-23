import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal, PopupCard } from '@/components/ui/Popup';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import type { AgreementAction } from '../components/contract/ContractCard';
import {
  Agreement,
  AgreementRole,
  agreementsService,
  formatAgreementDate,
  formatAmount,
} from '../services/agreements.service';

type ActionResult = Awaited<ReturnType<typeof agreementsService.markDelivered>>;

interface Options {
  role: AgreementRole;
  userId?: string;
  isDark?: boolean;
  /** Called after a change that affects listing stock (accept / cancel). */
  onStockChanged?: () => void;
}

/**
 * Loads a user's agreements, keeps them live, and runs the step actions with
 * a confirmation for each. Returns `modal` (the reason dialog) to render.
 */
export function useAgreements({ role, userId, isDark, onStockChanged }: Options) {
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasonTarget, setReasonTarget] = useState<Agreement | null>(null);
  const [reasonTextValue, setReasonTextValue] = useState('');

  const reload = useCallback(async () => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    try {
      setError(null);
      const data =
        role === 'farmer'
          ? await agreementsService.getFarmerAgreements(userId)
          : await agreementsService.getBuyerAgreements(userId);
      setAgreements(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load agreements.');
    } finally {
      setIsLoading(false);
    }
  }, [role, userId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  useEffect(() => {
    if (!userId) return;
    return agreementsService.subscribeToAgreements(
      () => void reload(),
      role === 'farmer' ? { farmerId: userId } : { buyerId: userId }
    );
  }, [role, userId, reload]);

  const run = async (
    agreement: Agreement,
    task: () => Promise<ActionResult>,
    failTitle: string,
    successMessage?: string,
    affectsStock?: boolean
  ) => {
    setBusyId(agreement.id);
    try {
      const result = await task();
      if (!result.success) {
        Alert.alert(failTitle, result.error);
        void reload();
        return false;
      }
      setAgreements((prev) => prev.map((a) => (a.id === result.data.id ? result.data : a)));
      if (affectsStock) onStockChanged?.();
      if (successMessage) Alert.alert('Done', successMessage);
      return true;
    } finally {
      setBusyId(null);
    }
  };

  const confirm = (title: string, message: string, confirmText: string, destructive: boolean, onYes: () => void) =>
    Alert.alert(title, message, [
      { text: 'Not now', style: 'cancel' },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: onYes },
    ]);

  const handleAction = (agreement: Agreement, action: AgreementAction) => {
    const summary = `${formatAmount(agreement.quantity)} ${agreement.unit} of ${agreement.cropName}`;
    switch (action) {
      case 'message': {
        const partnerId = role === 'farmer' ? agreement.buyer.id : agreement.farmer.id;
        router.push(
          (role === 'farmer' ? `/(farmer)/messages/${partnerId}` : `/(buyer)/messages/${partnerId}`) as any
        );
        return;
      }
      case 'accept':
        confirm(
          'Accept agreement?',
          `You agree to deliver ${summary} by ${formatAgreementDate(
            agreement.deliveryDate
          )}, within the agreement period ${formatAgreementDate(agreement.startDate)} to ${formatAgreementDate(
            agreement.endDate
          )}. This quantity will be reserved from your listing.`,
          'Accept',
          false,
          () =>
            void run(
              agreement,
              () => agreementsService.acceptAgreement(agreement.id),
              'Could not accept',
              `The buyer has been notified. Deliver by ${formatAgreementDate(agreement.deliveryDate)}.`,
              true
            )
        );
        return;
      case 'cancel':
      case 'reject':
        setReasonTextValue('');
        setReasonTarget(agreement);
        return;
      case 'deliver':
        confirm(
          'Mark as delivered?',
          `Confirm that you delivered ${summary} to ${agreement.buyer.name}.`,
          'Mark delivered',
          false,
          () =>
            void run(
              agreement,
              () => agreementsService.markDelivered(agreement.id),
              'Could not update',
              'The buyer will be asked to confirm they received it.'
            )
        );
        return;
      case 'complete':
        confirm(
          'Confirm you received it?',
          `Confirm that ${summary} arrived as agreed. This completes the agreement.`,
          'Confirm received',
          false,
          () =>
            void run(
              agreement,
              () => agreementsService.confirmCompleted(agreement.id),
              'Could not complete',
              'Agreement completed. Thank you!'
            )
        );
        return;
    }
  };

  const isCancellation = role === 'buyer' || reasonTarget?.status === 'accepted';
  const submitReason = async () => {
    if (!reasonTarget || busyId) return;
    const reason = reasonTextValue.trim();
    if (isCancellation) {
      if (!reason) {
        Alert.alert('Add a reason', 'Tell the admin why you want to cancel this agreement.');
        return;
      }
      setBusyId(reasonTarget.id);
      try {
        await agreementsService.requestCancellation(reasonTarget.id, reason);
        setReasonTarget(null);
        Alert.alert('Request sent', 'Your agreement stays in place until an admin approves cancellation.');
        await reload();
      } catch (err) {
        Alert.alert('Request not sent', err instanceof Error ? err.message : 'Please try again.');
      } finally {
        setBusyId(null);
      }
      return;
    }
    if (reason.length < 3) {
      Alert.alert('Add a reason', 'Tell the buyer briefly why you are declining.');
      return;
    }
    const target = reasonTarget;
    setReasonTarget(null);
    await run(target, () => agreementsService.rejectAgreement(target.id, reason), 'Could not reject');
  };

  const modal = (
    <Modal visible={!!reasonTarget} transparent animationType="fade" onRequestClose={() => setReasonTarget(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <PopupCard compact tone="warning" dark={!!isDark}>
          <View style={styles.dialogHeader}>
            <Text style={[styles.dialogTitle, isDark && styles.textDark]}>{isCancellation ? 'Request cancellation' : 'Reject request'}</Text>
            <TouchableOpacity style={styles.close} hitSlop={10} onPress={() => setReasonTarget(null)} accessibilityLabel="Close">
              <Feather name="x" size={20} color={isDark ? '#E5EFE7' : '#203E26'} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.dialogText, isDark && styles.mutedDark]}>
            {isCancellation && reasonTarget
              ? `Explain why you want to cancel the ${reasonTarget.cropName} agreement. It stays in place until an admin approves.`
              : reasonTarget
              ? `${reasonTarget.buyer.name} asked for ${formatAmount(reasonTarget.quantity)} ${reasonTarget.unit} of ${reasonTarget.cropName}. Let them know why you can't take it.`
              : ''}
          </Text>
          {!isCancellation && <View style={styles.reasonRow}>
            {['Not enough stock', 'Date not possible'].map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setReasonTextValue(r)}
                style={[styles.reasonChip, isDark && styles.reasonChipDark, reasonTextValue === r && styles.reasonChipActive]}
              >
                <Text style={[styles.reasonText, isDark && styles.mutedDark, reasonTextValue === r && styles.reasonTextActive]}>
                  {r}
                </Text>
              </TouchableOpacity>
            ))}
          </View>}
          <TextInput
            value={reasonTextValue}
            onChangeText={setReasonTextValue}
            placeholder={isCancellation ? 'Reason for cancellation (required)' : 'Reason for the buyer'}
            placeholderTextColor="#8A9E8D"
            maxLength={300}
            multiline
            style={[styles.input, isDark && styles.inputDark]}
          />
          <TouchableOpacity style={styles.rejectBtn} disabled={!!busyId} onPress={() => void submitReason()}>
            <Text style={styles.rejectBtnText}>{busyId ? 'Sending...' : isCancellation ? 'Send to admin' : 'Reject request'}</Text>
          </TouchableOpacity>
        </PopupCard>
      </KeyboardAvoidingView>
    </Modal>
  );

  return { agreements, isLoading, error, reload, busyId, handleAction, modal };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(6, 22, 18, 0.62)', justifyContent: 'center', padding: 20 },
  close: { position: 'absolute', right: 0, top: 2 },
  dialogHeader: { alignItems: 'center', paddingHorizontal: 24 },
  dialogTitle: { textAlign: 'center', fontSize: 20, fontWeight: '800', color: '#1C3723' },
  dialogText: { textAlign: 'center', fontSize: 14, color: '#5A6E5D', lineHeight: 19, marginTop: 6 },
  reasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4DED1',
    backgroundColor: '#FFFFFF',
  },
  reasonChipDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  reasonChipActive: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  reasonText: { fontSize: 12, fontWeight: '600', color: '#4F6253' },
  reasonTextActive: { color: '#FFFFFF' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1C3723',
    minHeight: 72,
    textAlignVertical: 'top',
    marginTop: 12,
  },
  inputDark: { backgroundColor: '#17261B', borderColor: '#2A402F', color: '#F0F5F1' },
  rejectBtn: {
    backgroundColor: '#B91C1C',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  rejectBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
});
