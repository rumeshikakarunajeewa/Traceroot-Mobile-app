import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ordersService } from '@/services/orders.service';
import { useDarkMode } from '@/store/uiStore';
import { AppAlert } from './ui/popupQueue';

type Action = 'cancel' | 'request' | 'approve' | 'decline';
type Props = {
  id: string;
  mode: 'direct' | 'request' | 'review';
  state?: 'pending' | 'approved' | 'declined' | null;
  reason?: string | null;
  reload: () => Promise<void>;
};

export function OrderCancellation({ id, mode, state, reason, reload }: Props) {
  const [dark] = useDarkMode();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const review = mode === 'review';
  const pending = state === 'pending';
  const color = dark ? '#F2F6F1' : '#25392C';
  const danger = dark ? '#FFB3A6' : '#A13828';

  async function submit(action: Action) {
    if (busy) return;
    setBusy(true);
    try {
      await ordersService.changeCancellation(id, action, action === 'request' ? draft : undefined);
      setEditing(false);
      setDraft('');
    } catch (error) {
      AppAlert.alert('Could not update order', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      await reload();
      setBusy(false);
    }
  }

  function confirm(action: 'cancel' | 'approve') {
    AppAlert.alert('Cancel order ' + id + '?', 'This will cancel the order immediately.', [
      { text: 'Go back', style: 'cancel' },
      { text: 'Cancel order', style: 'destructive', onPress: () => void submit(action) },
    ]);
  }

  return (
    <View style={[styles.panel, { backgroundColor: dark ? '#202E25' : '#FFF' }]}>
      <Text style={{ color, fontWeight: '700' }}>
        {pending ? review ? 'Buyer requested cancellation' : 'Awaiting farmer review'
          : state === 'declined' ? 'Cancellation declined' : 'Order cancellation'}
      </Text>
      {(pending || state === 'declined') && <Text style={{ color }}>{reason}</Text>}
      {review ? (
        <View style={styles.actions}>
          <TouchableOpacity disabled={busy} onPress={() => confirm('approve')} style={styles.action}>
            <Text style={{ color: danger, fontWeight: '700' }}>Approve cancellation</Text>
          </TouchableOpacity>
          <TouchableOpacity disabled={busy} onPress={() => submit('decline')} style={styles.action}>
            <Text style={{ color }}>Decline request</Text>
          </TouchableOpacity>
        </View>
      ) : pending ? (
        <Text style={{ color }}>Your order remains active until the farmer approves.</Text>
      ) : mode === 'direct' ? (
        <TouchableOpacity disabled={busy} onPress={() => confirm('cancel')} style={styles.action}>
          <Text style={{ color: danger, fontWeight: '700' }}>Cancel order</Text>
        </TouchableOpacity>
      ) : editing ? (
        <>
          <Text style={{ color }}>The farmer must approve your request. Give a reason below.</Text>
          <TextInput multiline maxLength={500} value={draft} onChangeText={setDraft}
            editable={!busy} accessibilityLabel="Cancellation reason" placeholder="Reason for cancellation"
            placeholderTextColor={dark ? '#BECABF' : '#69756C'} style={[styles.input, { color }]} />
          <View style={styles.actions}>
            <TouchableOpacity disabled={busy || !draft.trim()} onPress={() => submit('request')} style={styles.action}>
              <Text style={{ color: danger, fontWeight: '700', opacity: draft.trim() ? 1 : 0.45 }}>Send request</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={busy} onPress={() => setEditing(false)} style={styles.action}>
              <Text style={{ color }}>Go back</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <TouchableOpacity disabled={busy} onPress={() => setEditing(true)} style={styles.action}>
          <Text style={{ color: danger, fontWeight: '700' }}>Request cancellation</Text>
        </TouchableOpacity>
      )}
      {busy && <Text style={{ color }}>Updating order…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, borderRadius: 18, marginVertical: 12, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  action: { minHeight: 44, justifyContent: 'center' },
  input: { minHeight: 80, padding: 12, textAlignVertical: 'top', borderWidth: 1, borderColor: '#839587', borderRadius: 12 },
});
