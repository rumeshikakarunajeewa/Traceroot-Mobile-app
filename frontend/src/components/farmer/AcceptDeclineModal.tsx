import { AppModal as Modal, PopupCard } from '@/components/ui/Popup';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { useDarkMode } from '../../store/uiStore';
import { Order } from '../../lib/api/orders';

interface AcceptDeclineModalProps {
  action: 'accept' | 'decline';
  order: Order;
  onCancel: () => void;
  onConfirm: (reason?: string) => void;
}

export default function AcceptDeclineModal({
  action,
  order,
  onCancel,
  onConfirm,
}: AcceptDeclineModalProps) {
  const [reason, setReason] = useState('');

  const [dark] = useDarkMode();
  const isAccept = action === 'accept';

  const handleConfirm = () => {
    if (isAccept) {
      onConfirm();
    } else {
      onConfirm(reason.trim() || undefined);
    }
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onCancel}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.backdrop}>
          <PopupCard dark={dark} tone={isAccept ? 'confirm' : 'warning'}>
            <Text style={[styles.title, dark && styles.lightText]}>
              {isAccept ? 'Accept Buyer Order' : 'Decline Buyer Order'}
            </Text>

            <Text style={[styles.subtitle, dark && styles.lightText]}>
              {order.id} • {order.crop_name} ({order.quantity} {order.unit})
            </Text>

            <Text style={[styles.buyerInfo, dark && styles.lightText]}>
              Buyer: {order.buyer_name} • Total: LKR {order.total_price.toLocaleString()}
            </Text>

            {isAccept ? (
              <Text style={[styles.confirmPrompt, dark && styles.darkField]}>
                By accepting this order, you commit to preparing and packaging the requested quantity for delivery.
              </Text>
            ) : (
              <View style={styles.inputWrapper}>
                <Text style={[styles.inputLabel, dark && styles.lightText]}>Reason for declining (optional):</Text>
                <TextInput
                  style={[styles.input, dark && styles.darkField]}
                  placeholder="e.g. Stock exhausted, weather delay..."
                  placeholderTextColor="#9AADA0"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  numberOfLines={3}
                />
              </View>
            )}

            <View style={styles.buttonsRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onCancel}
                activeOpacity={0.7}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.confirmBtn,
                  { backgroundColor: isAccept ? '#225129' : '#C8402A' },
                ]}
                onPress={handleConfirm}
                activeOpacity={0.85}
              >
                <Text style={styles.confirmBtnText}>
                  {isAccept ? 'Confirm Accept' : 'Decline Order'}
                </Text>
              </TouchableOpacity>
            </View>
          </PopupCard>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 30, 18, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  lightText: { color: '#EEF8F1' },
  darkField: { backgroundColor: '#22372E', color: '#EEF8F1', borderColor: '#405E50' },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#16351E',
    marginBottom: 4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3B5742',
    textAlign: 'center',
  },
  buyerInfo: {
    fontSize: 12,
    color: '#768B7A',
    marginTop: 4,
    marginBottom: 14,
    textAlign: 'center',
  },
  confirmPrompt: {
    fontSize: 13,
    color: '#4B6251',
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 18,
    backgroundColor: '#F7FAF7',
    padding: 12,
    borderRadius: 14,
  },
  inputWrapper: {
    width: '100%',
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    color: '#4B6251',
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D4E0D6',
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    color: '#16351E',
    minHeight: 70,
    textAlignVertical: 'top',
    backgroundColor: '#FAFBF9',
  },
  buttonsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#EAEFEA',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    color: '#455F4A',
    fontSize: 14,
    fontWeight: '700',
  },
  confirmBtn: {
    flex: 1.3,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
