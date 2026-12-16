import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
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
 * a confirmation for each. Returns `modal` (the reject-reason sheet) to render.
 */
export function useAgreements({ role, userId, isDark, onStockChanged }: Options) {
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Agreement | null>(null);
  const [rejectReason, setRejectReason] = useState('');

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
          `You agree to deliver ${summary} for LKR ${formatAmount(agreement.total)} by ${formatAgreementDate(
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
      case 'reject':
        setRejectReason('');
        setRejecting(agreement);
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
      case 'cancel': {
        const pending = agreement.status === 'pending';
        confirm(
          pending ? 'Withdraw request?' : 'Cancel agreement?',
          pending
            ? `Your request for ${summary} will be withdrawn.`
            : `The agreement for ${summary} will be cancelled and the other party notified.${
                role === 'farmer' ? ' The reserved stock goes back to your listing.' : ''
              }`,
          pending ? 'Withdraw' : 'Cancel agreement',
          true,
          () =>
            void run(
              agreement,
              () => agreementsService.cancelAgreement(agreement.id),
              'Could not cancel',
              undefined,
              !pending
            )
        );
        return;
      }
    }
  };

  const submitReject = async () => {
    if (!rejecting) return;
    const reason = rejectReason.trim();
    if (reason.length < 3) {
      Alert.alert('Add a reason', 'Tell the buyer briefly why you are declining.');
      return;
    }
    const target = rejecting;
    setRejecting(null);
    await run(target, () => agreementsService.rejectAgreement(target.id, reason), 'Could not reject');
  };

  const modal = (
    <Modal visible={!!rejecting} transparent animationType="fade" onRequestClose={() => setRejecting(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={[styles.dialog, isDark && styles.dialogDark]}>
          <View style={styles.dialogHeader}>
            <Text style={[styles.dialogTitle, isDark && styles.textDark]}>Reject request</Text>
            <TouchableOpacity onPress={() => setRejecting(null)} accessibilityLabel="Close">
              <Feather name="x" size={20} color={isDark ? '#E5EFE7' : '#203E26'} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.dialogText, isDark && styles.mutedDark]}>
            {rejecting
              ? `${rejecting.buyer.name} asked for ${formatAmount(rejecting.quantity)} ${rejecting.unit} of ${rejecting.cropName}. Let them know why you can't take it.`
              : ''}
          </Text>
          <View style={styles.reasonRow}>
            {['Not enough stock', 'Price too low', 'Date not possible'].map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setRejectReason(r)}
                style={[styles.reasonChip, isDark && styles.reasonChipDark, rejectReason === r && styles.reasonChipActive]}
              >
                <Text style={[styles.reasonText, isDark && styles.mutedDark, rejectReason === r && styles.reasonTextActive]}>
                  {r}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            value={rejectReason}
            onChangeText={setRejectReason}
            placeholder="Reason for the buyer"
            placeholderTextColor="#8A9E8D"
            maxLength={300}
            multiline
            style={[styles.input, isDark && styles.inputDark]}
          />
          <TouchableOpacity style={styles.rejectBtn} onPress={() => void submitReject()}>
            <Text style={styles.rejectBtnText}>Reject request</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );

  return { agreements, isLoading, error, reload, busyId, handleAction, modal };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: '#FBF9F4', borderRadius: 22, padding: 18 },
  dialogDark: { backgroundColor: '#111D14' },
  dialogHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dialogTitle: { fontSize: 18, fontWeight: '800', color: '#1C3723' },
  dialogText: { fontSize: 13, color: '#5A6E5D', lineHeight: 19, marginTop: 6 },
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
