import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Agreement, AgreementRole } from '../../services/agreements.service';
import { AgreementAction, ContractCard } from './ContractCard';

type Filter = 'requests' | 'active' | 'history';

const FILTER_STATUSES: Record<Filter, Agreement['status'][]> = {
  requests: ['pending'],
  active: ['accepted', 'delivered'],
  history: ['completed', 'rejected', 'cancelled'],
};

interface Props {
  role: AgreementRole;
  agreements: Agreement[];
  isLoading: boolean;
  error: string | null;
  busyId: string | null;
  isDark?: boolean;
  onRetry: () => void;
  onAction: (agreement: Agreement, action: AgreementAction) => void;
}

/** Filter chips + agreement cards. Rendered inside the screen's own ScrollView. */
export function AgreementsList({ role, agreements, isLoading, error, busyId, isDark, onRetry, onAction }: Props) {
  const [filter, setFilter] = useState<Filter>('requests');

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { requests: 0, active: 0, history: 0 };
    for (const a of agreements) {
      (Object.keys(FILTER_STATUSES) as Filter[]).forEach((f) => {
        if (FILTER_STATUSES[f].includes(a.status)) c[f] += 1;
      });
    }
    return c;
  }, [agreements]);

  const visible = useMemo(
    () => agreements.filter((a) => FILTER_STATUSES[filter].includes(a.status)),
    [agreements, filter]
  );

  const labels: Record<Filter, string> = {
    requests: role === 'farmer' ? 'Requests' : 'Sent',
    active: 'Active',
    history: 'History',
  };

  const emptyCopy: Record<Filter, { title: string; text: string }> = {
    requests:
      role === 'farmer'
        ? {
            title: 'No new requests',
            text: 'When a buyer asks for a fixed quantity and delivery date from one of your agreement crops, it shows up here.',
          }
        : {
            title: 'No pending requests',
            text: 'Open Long-term Agreements in Marketplace and tap "Request agreement" to agree a quantity and delivery date with the farmer.',
          },
    active: {
      title: 'No active agreements',
      text: 'Accepted agreements stay here until the delivery is confirmed.',
    },
    history: { title: 'No history yet', text: 'Completed, rejected and cancelled agreements are kept here.' },
  };

  return (
    <View>
      <View style={styles.filterRow}>
        {(Object.keys(labels) as Filter[]).map((key) => {
          const selected = filter === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setFilter(key)}
              style={[styles.chip, isDark && styles.chipDark, selected && styles.chipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.chipText, isDark && styles.mutedDark, selected && styles.chipTextActive]}>
                {labels[key]} ({counts[key]})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} size="large" color={isDark ? '#4ADE80' : '#1E462C'} />
      ) : error ? (
        <TouchableOpacity onPress={onRetry} style={[styles.empty, isDark && styles.emptyDark]}>
          <Text style={[styles.emptyTitle, isDark && styles.textDark]}>Agreements unavailable</Text>
          <Text style={[styles.emptyText, isDark && styles.mutedDark]}>{error} Tap to retry.</Text>
        </TouchableOpacity>
      ) : visible.length === 0 ? (
        <View style={[styles.empty, isDark && styles.emptyDark]}>
          <MaterialCommunityIcons name="handshake-outline" size={44} color={isDark ? '#4ADE80' : '#8A9E8D'} />
          <Text style={[styles.emptyTitle, isDark && styles.textDark]}>{emptyCopy[filter].title}</Text>
          <Text style={[styles.emptyText, isDark && styles.mutedDark]}>{emptyCopy[filter].text}</Text>
        </View>
      ) : (
        visible.map((a) => (
          <ContractCard
            key={a.id}
            agreement={a}
            role={role}
            isDark={isDark}
            busy={busyId === a.id}
            onAction={onAction}
          />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED1',
  },
  chipDark: { backgroundColor: '#17261B', borderColor: '#2A402F' },
  chipActive: { backgroundColor: '#1E462C', borderColor: '#1E462C' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#4F6253' },
  chipTextActive: { color: '#FFFFFF' },
  empty: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    paddingVertical: 32,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  emptyDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1C3723', marginTop: 10 },
  emptyText: { fontSize: 13, color: '#6B7E6F', textAlign: 'center', lineHeight: 19, marginTop: 5 },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
});

export default AgreementsList;
