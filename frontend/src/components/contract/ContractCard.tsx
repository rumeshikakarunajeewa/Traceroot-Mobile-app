import { Feather } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import {
  Agreement,
  AgreementRole,
  formatAgreementDate,
  formatAmount,
  PAYMENT_TERMS_LABELS,
} from '../../services/agreements.service';
import { ContractProgressTracker } from './ContractProgressTracker';
import { ContractStatusBadge } from './ContractStatusBadge';

export type AgreementAction = 'accept' | 'reject' | 'deliver' | 'complete' | 'cancel' | 'message';

type ActionButton = {
  action: AgreementAction;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  kind: 'primary' | 'secondary' | 'danger';
};

/** What each side may do at each step. Mirrors the database transition rules. */
export function getAgreementActions(agreement: Agreement, role: AgreementRole): ActionButton[] {
  const { status } = agreement;
  const cancellationActions: ActionButton[] = agreement.cancellationPending
    ? []
    : [{ action: 'cancel', label: 'Request cancellation', icon: 'slash', kind: 'danger' }];
  if (role === 'farmer') {
    if (status === 'pending') {
      return [
        { action: 'reject', label: 'Reject', icon: 'x-circle', kind: 'danger' },
        { action: 'accept', label: 'Accept', icon: 'check-circle', kind: 'primary' },
      ];
    }
    if (status === 'accepted') {
      return [
        ...cancellationActions,
        { action: 'deliver', label: 'Mark delivered', icon: 'truck', kind: 'primary' },
      ];
    }
    return [];
  }
  if (status === 'pending' || status === 'accepted') {
    return cancellationActions;
  }
  if (status === 'delivered') {
    return [{ action: 'complete', label: 'Confirm received', icon: 'check-circle', kind: 'primary' }];
  }
  return [];
}

/** One line telling the viewer what happens next. */
function nextStepHint(agreement: Agreement, role: AgreementRole): string | undefined {
  const farmerSide = role === 'farmer';
  switch (agreement.status) {
    case 'pending':
      return farmerSide
        ? 'Review the terms. Accepting reserves this quantity from your listing.'
        : 'Waiting for the farmer to accept your request.';
    case 'accepted':
      return farmerSide
        ? `Deliver by ${formatAgreementDate(agreement.deliveryDate)}, then mark it delivered.`
        : `The farmer will deliver by ${formatAgreementDate(agreement.deliveryDate)}.`;
    case 'delivered':
      return farmerSide
        ? 'Waiting for the buyer to confirm they received it.'
        : 'Check the produce and confirm you received it.';
    default:
      return undefined;
  }
}

interface Props {
  agreement: Agreement;
  role: AgreementRole;
  isDark?: boolean;
  busy?: boolean;
  onAction: (agreement: Agreement, action: AgreementAction) => void;
}

export function ContractCard({ agreement, role, isDark, busy, onAction }: Props) {
  const counterpart = role === 'farmer' ? agreement.buyer : agreement.farmer;
  const actions = getAgreementActions(agreement, role);
  const hint = nextStepHint(agreement, role);
  const iconColor = isDark ? '#BFE5C7' : '#1E462C';

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <View style={styles.top}>
        <Image source={{ uri: agreement.imageUrl }} style={styles.image} />
        <View style={styles.info}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, isDark && styles.textDark]} numberOfLines={1}>
              {agreement.cropName}
            </Text>
            <ContractStatusBadge status={agreement.status} />
          </View>
          <Text style={[styles.meta, isDark && styles.mutedDark]} numberOfLines={1}>
            {role === 'farmer' ? 'Buyer' : 'Farmer'}: {counterpart.name}
            {counterpart.district ? ` · ${counterpart.district}` : ''}
          </Text>
          <Text style={[styles.total, isDark && styles.accentDark]}>
            {formatAmount(agreement.quantity)} {agreement.unit}
          </Text>
        </View>
      </View>

      <View style={[styles.terms, isDark && styles.termsDark]}>
        <TermRow
          icon="calendar"
          label="Agreement period"
          value={`${formatAgreementDate(agreement.startDate)} – ${formatAgreementDate(agreement.endDate)}`}
          isDark={isDark}
        />
        <TermRow icon="calendar" label="Delivery" value={formatAgreementDate(agreement.deliveryDate)} isDark={isDark} />
        {agreement.deliveryLocation ? (
          <TermRow icon="map-pin" label="Location" value={agreement.deliveryLocation} isDark={isDark} />
        ) : null}
        {agreement.paymentTerms ? (
          <TermRow
            icon="credit-card"
            label="Payment"
            value={PAYMENT_TERMS_LABELS[agreement.paymentTerms]}
            isDark={isDark}
          />
        ) : null}
        {agreement.buyerNote ? (
          <TermRow icon="message-square" label="Buyer note" value={agreement.buyerNote} isDark={isDark} />
        ) : null}
        {agreement.farmerNote ? (
          <TermRow
            icon="message-circle"
            label={agreement.status === 'rejected' ? 'Reason' : 'Farmer note'}
            value={agreement.farmerNote}
            isDark={isDark}
          />
        ) : null}
      </View>

      <ContractProgressTracker status={agreement.status} wasAccepted={!!agreement.acceptedAt} isDark={isDark} />

      {hint ? <Text style={[styles.hint, isDark && styles.mutedDark]}>{hint}</Text> : null}
      {agreement.cancellationPending ? (
        <Text style={[styles.hint, isDark && styles.mutedDark]}>
          Cancellation awaiting admin approval.
          {agreement.cancellation?.status === 'pending' ? ` Your reason: ${agreement.cancellation.reason}` : ''}
        </Text>
      ) : null}
      {!agreement.cancellationPending && agreement.status !== 'cancelled' && agreement.cancellation?.status === 'rejected' ? (
        <Text style={[styles.hint, isDark && styles.mutedDark]}>
          Cancellation rejected. {agreement.cancellation.admin_notes}
        </Text>
      ) : null}
      {agreement.status === 'cancelled' && agreement.cancelledBy ? (
        <Text style={[styles.hint, isDark && styles.mutedDark]}>
          {agreement.cancelledBy === agreement.farmer.id ? 'Cancelled by the farmer.'
            : agreement.cancelledBy === agreement.buyer.id ? 'Cancelled by the buyer.'
            : 'Cancellation approved by admin.'} {agreement.cancellation?.status === 'approved' && agreement.cancellation.admin_notes}
        </Text>
      ) : null}

      <View style={[styles.actions, isDark && styles.actionsDark]}>
        <TouchableOpacity
          style={[styles.btn, styles.btnSecondary, isDark && styles.btnSecondaryDark]}
          onPress={() => onAction(agreement, 'message')}
          disabled={busy}
          accessibilityLabel={`Message ${counterpart.name}`}
        >
          <Feather name="message-circle" size={15} color={iconColor} />
        </TouchableOpacity>
        {busy ? (
          <View style={[styles.btn, { flex: 1 }]}>
            <ActivityIndicator size="small" color={iconColor} />
          </View>
        ) : (
          actions.map((a) => (
            <TouchableOpacity
              key={a.action}
              onPress={() => onAction(agreement, a.action)}
              style={[
                styles.btn,
                { flex: 1 },
                a.kind === 'primary' && styles.btnPrimary,
                a.kind === 'danger' && styles.btnDanger,
                a.kind === 'danger' && isDark && styles.btnDangerDark,
              ]}
              accessibilityRole="button"
            >
              <Feather
                name={a.icon}
                size={14}
                color={a.kind === 'primary' ? '#FFFFFF' : a.kind === 'danger' ? '#B91C1C' : iconColor}
              />
              <Text
                style={[
                  styles.btnText,
                  a.kind === 'primary' && styles.btnTextPrimary,
                  a.kind === 'danger' && styles.btnTextDanger,
                ]}
                numberOfLines={2}
              >
                {a.label}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </View>
    </View>
  );
}

function TermRow({
  icon,
  label,
  value,
  isDark,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  value: string;
  isDark?: boolean;
}) {
  return (
    <View style={styles.termRow}>
      <Feather name={icon} size={13} color={isDark ? '#98B39B' : '#6B7E6F'} style={{ marginTop: 1 }} />
      <Text style={[styles.termLabel, isDark && styles.mutedDark]}>{label}</Text>
      <Text style={[styles.termValue, isDark && styles.textDark]} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 12,
    marginBottom: 12,
  },
  cardDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  top: { flexDirection: 'row', gap: 12 },
  image: { width: 72, height: 72, borderRadius: 14, backgroundColor: '#E8EDE6' },
  info: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1C3723' },
  meta: { fontSize: 12, color: '#6B7E6F', marginTop: 2 },
  total: { fontSize: 16, fontWeight: '800', color: '#1E462C', marginTop: 5 },

  terms: { backgroundColor: '#F7FBF7', borderRadius: 12, padding: 10, marginTop: 10, gap: 6 },
  termsDark: { backgroundColor: '#1A2C1E' },
  termRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  termLabel: { fontSize: 12, color: '#6B7E6F', width: 74 },
  termValue: { flex: 1, fontSize: 12.5, fontWeight: '600', color: '#1C3723' },

  hint: { fontSize: 12, color: '#5A6E5D', marginTop: 10, lineHeight: 17 },

  actions: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0ECE3',
    marginTop: 12,
    paddingTop: 10,
  },
  actionsDark: { borderTopColor: '#223527' },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  btnSecondary: { borderWidth: 1, borderColor: '#D6DFD3', backgroundColor: '#FFFFFF' },
  btnSecondaryDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  btnPrimary: { backgroundColor: '#1E462C' },
  btnDanger: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' },
  btnDangerDark: { backgroundColor: '#2A1616', borderColor: '#5B2424' },
  btnText: { flexShrink: 1, textAlign: 'center', fontSize: 13, fontWeight: '700', color: '#1E462C' },
  btnTextPrimary: { color: '#FFFFFF' },
  btnTextDanger: { color: '#B91C1C' },

  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  accentDark: { color: '#4ADE80' },
});

export default ContractCard;
