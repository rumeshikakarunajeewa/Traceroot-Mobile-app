import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AgreementStatus } from '../../services/agreements.service';

export const AGREEMENT_STATUS_META: Record<AgreementStatus, { label: string; bg: string; fg: string }> = {
  pending: { label: 'Requested', bg: '#FEF3C7', fg: '#B45309' },
  accepted: { label: 'Accepted', bg: '#DBEAFE', fg: '#1D4ED8' },
  delivered: { label: 'Delivered', bg: '#E0E7FF', fg: '#4338CA' },
  completed: { label: 'Completed', bg: '#DCFCE7', fg: '#15803D' },
  rejected: { label: 'Rejected', bg: '#FEE2E2', fg: '#B91C1C' },
  cancelled: { label: 'Cancelled', bg: '#F3F4F6', fg: '#4B5563' },
};

export function ContractStatusBadge({ status }: { status: AgreementStatus }) {
  const meta = AGREEMENT_STATUS_META[status];
  return (
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <Text style={[styles.text, { color: meta.fg }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  text: { fontSize: 10.5, fontWeight: '800' },
});

export default ContractStatusBadge;
