// src/components/admin/MemberHistory.tsx
// Expanded panel under a member card on the Admin Users screen: that member's
// live activity timeline (newest first).

import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useUserHistory } from '@/hooks/useAdminMembers';
import type { AdminUserHistoryEvent } from '@/services/admin.service';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const KIND_ICON: Record<AdminUserHistoryEvent['kind'], { icon: IconName; color: string }> = {
  account: { icon: 'account-plus-outline', color: '#2E7D32' },
  sign_in: { icon: 'login', color: '#2F80A8' },
  verification: { icon: 'shield-check-outline', color: '#9C7752' },
  harvest: { icon: 'sprout-outline', color: '#3A6E46' },
  record: { icon: 'file-document-outline', color: '#2E7D32' },
  order: { icon: 'basket-outline', color: '#D96F43' },
  supplier_order: { icon: 'package-variant-closed', color: '#854D0E' },
  buyback: { icon: 'handshake-outline', color: '#9C7752' },
  program: { icon: 'clipboard-text-outline', color: '#3A6E46' },
  catalogue: { icon: 'storefront-outline', color: '#854D0E' },
  dispute: { icon: 'alert-octagon-outline', color: '#B5534A' },
  admin: { icon: 'shield-account-outline', color: '#1E3523' },
};

function humanize(value: string | undefined): string {
  if (!value) return '';
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return d.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

interface Props {
  userId: string;
  changeVersion: number;
  isDark: boolean;
}

export function MemberHistory({ userId, changeVersion, isDark }: Props) {
  const { events, error } = useUserHistory(userId, changeVersion);

  const textMain = isDark ? '#F0F5F1' : '#16301A';
  const textMuted = isDark ? '#A2BBA6' : '#738275';
  const line = isDark ? '#283D2C' : '#DDE3DA';

  if (error && !events) {
    return (
      <Text style={[styles.message, { color: '#C45A1A' }]}>
        Couldn&apos;t load history: {error}
      </Text>
    );
  }

  if (!events) {
    return (
      <View style={styles.loadingRow}>
        <ActivityIndicator size="small" color={textMuted} />
        <Text style={[styles.message, { color: textMuted }]}>Loading history…</Text>
      </View>
    );
  }

  if (events.length === 0) {
    return <Text style={[styles.message, { color: textMuted }]}>No activity recorded yet.</Text>;
  }

  return (
    <View style={styles.timeline}>
      <View style={[styles.timelineLine, { backgroundColor: line }]} />
      {events.map((e) => {
        const meta = KIND_ICON[e.kind] ?? KIND_ICON.account;
        const sub = [
          e.detail,
          e.amount !== undefined ? `LKR ${Math.round(e.amount).toLocaleString()}` : undefined,
        ]
          .filter(Boolean)
          .join(' • ');
        return (
          <View key={e.key} style={styles.eventRow}>
            <View style={[styles.eventIcon, { backgroundColor: isDark ? '#18271C' : '#FFFFFF', borderColor: line }]}>
              <MaterialCommunityIcons name={meta.icon} size={14} color={meta.color} />
            </View>
            <View style={styles.eventBody}>
              <View style={styles.eventTopRow}>
                <Text style={[styles.eventTitle, { color: textMain }]} numberOfLines={2}>
                  {e.title}
                </Text>
                <Text style={[styles.eventTime, { color: textMuted }]}>{formatDateTime(e.at)}</Text>
              </View>
              {(sub || e.status) && (
                <View style={styles.eventMetaRow}>
                  {sub ? (
                    <Text style={[styles.eventSub, { color: textMuted }]} numberOfLines={1}>
                      {sub}
                    </Text>
                  ) : null}
                  {e.status ? (
                    <View style={[styles.statusPill, { backgroundColor: isDark ? '#253A2A' : '#EEF4EF' }]}>
                      <Text style={[styles.statusText, { color: isDark ? '#CFE3D2' : '#3E6B47' }]}>
                        {humanize(e.status)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  message: {
    fontSize: 12,
    paddingVertical: 8,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeline: {
    position: 'relative',
    paddingTop: 4,
  },
  timelineLine: {
    position: 'absolute',
    left: 13,
    top: 14,
    bottom: 14,
    width: 2,
    borderRadius: 1,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  eventIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    zIndex: 1,
  },
  eventBody: {
    flex: 1,
    paddingTop: 2,
  },
  eventTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  eventTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  eventTime: {
    fontSize: 10,
    marginTop: 1,
  },
  eventMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  eventSub: {
    flexShrink: 1,
    fontSize: 11,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
  },
});
