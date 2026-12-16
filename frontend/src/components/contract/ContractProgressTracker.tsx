import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AgreementStatus } from '../../services/agreements.service';

const STEPS: { key: AgreementStatus; label: string }[] = [
  { key: 'pending', label: 'Requested' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'completed', label: 'Completed' },
];

const STEP_INDEX: Partial<Record<AgreementStatus, number>> = {
  pending: 0,
  accepted: 1,
  delivered: 2,
  completed: 3,
};

interface Props {
  status: AgreementStatus;
  /** For rejected / cancelled: was the agreement accepted before it ended? */
  wasAccepted?: boolean;
  isDark?: boolean;
}

/**
 * Four-step progress: Requested → Accepted → Delivered → Completed.
 * A rejected or cancelled agreement shows a red end marker where it stopped.
 */
export function ContractProgressTracker({ status, wasAccepted, isDark }: Props) {
  const ended = status === 'rejected' || status === 'cancelled';
  // Index of the last step reached
  const reached = ended ? (wasAccepted ? 1 : 0) : STEP_INDEX[status] ?? 0;
  const endLabel = status === 'rejected' ? 'Rejected' : 'Cancelled';

  return (
    <View style={styles.row} accessibilityLabel={`Agreement progress: ${ended ? endLabel : STEPS[reached].label}`}>
      {STEPS.map((step, i) => {
        const current = i === reached && !ended && status !== 'completed';
        const filled = i <= reached && !current;
        const failed = ended && i === reached + 1;
        const label = failed ? endLabel : step.label;

        return (
          <React.Fragment key={step.key}>
            {i > 0 ? (
              <View
                style={[
                  styles.line,
                  isDark && styles.lineDark,
                  i <= reached && styles.lineDone,
                  failed && styles.lineFailed,
                ]}
              />
            ) : null}
            <View style={styles.step}>
              <View
                style={[
                  styles.dot,
                  isDark && styles.dotDark,
                  filled && styles.dotDone,
                  current && styles.dotCurrent,
                  failed && styles.dotFailed,
                ]}
              >
                {failed ? (
                  <Feather name="x" size={11} color="#FFFFFF" />
                ) : filled ? (
                  <Feather name="check" size={11} color="#FFFFFF" />
                ) : current ? (
                  <View style={styles.dotInner} />
                ) : (
                  <Text style={[styles.dotNumber, isDark && styles.mutedDark]}>{i + 1}</Text>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  isDark && styles.mutedDark,
                  i <= reached && styles.labelActive,
                  isDark && i <= reached && styles.labelActiveDark,
                  failed && styles.labelFailed,
                ]}
              >
                {label}
              </Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  step: { alignItems: 'center', width: 64 },
  line: { flex: 1, height: 2, backgroundColor: '#E4DED1', marginTop: 10, marginHorizontal: -21 },
  lineDark: { backgroundColor: '#2A402F' },
  lineDone: { backgroundColor: '#1E462C' },
  lineFailed: { backgroundColor: '#FCA5A5' },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#E4DED1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  dotDone: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  dotCurrent: { backgroundColor: '#FFFFFF', borderColor: '#1E462C' },
  dotFailed: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#1E462C' },
  dotNumber: { fontSize: 10, fontWeight: '700', color: '#8A9E8D' },
  label: { fontSize: 10.5, fontWeight: '600', color: '#8A9E8D', marginTop: 4 },
  labelActive: { color: '#1E462C', fontWeight: '800' },
  labelActiveDark: { color: '#BFE5C7' },
  labelFailed: { color: '#DC2626', fontWeight: '800' },
  mutedDark: { color: '#98B39B' },
});

export default ContractProgressTracker;
