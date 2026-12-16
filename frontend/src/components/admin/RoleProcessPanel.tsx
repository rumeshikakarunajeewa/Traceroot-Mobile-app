// src/components/admin/RoleProcessPanel.tsx
// Admin Overview: Farmers / Buyers / Suppliers tabs showing each role's live
// process pipeline, key figures and latest activity.

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { spacing, radius } from '@/lib/theme';
import type { AdminActivityItem, AdminRoleProcesses } from '@/services/admin.service';

type RoleKey = 'farmers' | 'buyers' | 'suppliers';
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Stage {
  label: string;
  value: number;
  color: string;
}

interface Tile {
  label: string;
  value: string;
  icon: IconName;
}

interface RoleView {
  registered: number;
  verified: number;
  pipelineTitle: string;
  stages: Stage[];
  tiles: Tile[];
  recent: AdminActivityItem[];
  activityIcon: IconName;
  emptyActivity: string;
}

const TABS: { key: RoleKey; label: string; icon: IconName }[] = [
  { key: 'farmers', label: 'Farmers', icon: 'account-cowboy-hat' },
  { key: 'buyers', label: 'Buyers', icon: 'basket-outline' },
  { key: 'suppliers', label: 'Suppliers', icon: 'storefront-outline' },
];

const fmt = (n: number) => n.toLocaleString();
const lkr = (n: number) => `LKR ${Math.round(n).toLocaleString()}`;

function humanize(value: string | undefined): string {
  if (!value) return '';
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatWhen(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function buildView(role: RoleKey, p: AdminRoleProcesses): RoleView {
  if (role === 'farmers') {
    const f = p.farmers;
    return {
      registered: f.registered,
      verified: f.verified,
      pipelineTitle: 'Crop journeys',
      stages: [
        { label: 'Growing', value: f.activeJourneys, color: '#2E7D32' },
        { label: 'Harvested', value: f.harvested, color: '#5E9A4B' },
        { label: 'Listed for sale', value: f.listed, color: '#D96F43' },
        { label: 'Sold / contracted', value: f.sold, color: '#9C7752' },
      ],
      tiles: [
        { label: 'Records today', value: fmt(f.recordsToday), icon: 'file-document-outline' },
        { label: 'Orders to fulfil', value: fmt(f.incomingOrders), icon: 'clipboard-list-outline' },
        { label: 'Buy-back offers pending', value: fmt(f.buybackOffers), icon: 'handshake-outline' },
      ],
      recent: f.recent,
      activityIcon: 'sprout-outline',
      emptyActivity: 'No crop journeys started yet.',
    };
  }

  if (role === 'buyers') {
    const b = p.buyers;
    return {
      registered: b.registered,
      verified: b.verified,
      pipelineTitle: 'Order pipeline',
      stages: [
        { label: 'Placed', value: b.ordersPlaced, color: '#E68A28' },
        { label: 'Confirmed', value: b.ordersConfirmed, color: '#3A6E46' },
        { label: 'Ready / in transit', value: b.ordersShipping, color: '#2F80A8' },
        { label: 'Delivered', value: b.ordersDelivered, color: '#2E7D32' },
      ],
      tiles: [
        { label: 'Orders today', value: fmt(b.ordersToday), icon: 'cart-outline' },
        { label: 'Declined / cancelled', value: fmt(b.ordersClosed), icon: 'close-circle-outline' },
        { label: 'Delivered value', value: lkr(b.deliveredValue), icon: 'cash-multiple' },
      ],
      recent: b.recent,
      activityIcon: 'basket-outline',
      emptyActivity: 'No buyer orders yet.',
    };
  }

  const s = p.suppliers;
  return {
    registered: s.registered,
    verified: s.verified,
    pipelineTitle: 'Input orders',
    stages: [
      { label: 'New', value: s.ordersNew, color: '#E68A28' },
      { label: 'Packing', value: s.ordersPacking, color: '#2F80A8' },
      { label: 'Completed', value: s.ordersCompleted, color: '#2E7D32' },
      { label: 'Declined', value: s.ordersDeclined, color: '#B5534A' },
    ],
    tiles: [
      {
        label: 'Catalogue in stock / out',
        value: `${fmt(s.catalogueAvailable)} / ${fmt(s.catalogueOut)}`,
        icon: 'package-variant-closed',
      },
      {
        label: `Active buy-back programs · ${fmt(s.enrolledFarmers)} farmers`,
        value: fmt(s.programsActive),
        icon: 'sprout-outline',
      },
      {
        label: 'Agreements pending / active / fulfilled',
        value: `${fmt(s.agreementsPending)} / ${fmt(s.agreementsActive)} / ${fmt(s.agreementsFulfilled)}`,
        icon: 'handshake-outline',
      },
    ],
    recent: s.recent,
    activityIcon: 'storefront-outline',
    emptyActivity: 'No supplier orders or buy-back agreements yet.',
  };
}

interface Props {
  processes: AdminRoleProcesses | null | undefined;
  /** True until the first snapshot has arrived. */
  isLoading: boolean;
  /** Set when the snapshot loaded but role data did not. */
  error?: string;
  isDark: boolean;
}

export function RoleProcessPanel({ processes, isLoading, error, isDark }: Props) {
  const [role, setRole] = useState<RoleKey>('farmers');

  const card = isDark ? '#18271C' : '#FFFFFF';
  const textMain = isDark ? '#F0F5F1' : '#16301A';
  const textMuted = isDark ? '#A2BBA6' : '#6B7E6C';
  const track = isDark ? '#253A2A' : '#EEF2ED';

  const view = processes ? buildView(role, processes) : null;
  const maxStage = view ? Math.max(1, ...view.stages.map((st) => st.value)) : 1;

  return (
    <View>
      {/* Role tabs */}
      <View style={styles.tabRow} accessibilityRole="tablist">
        {TABS.map((tab) => {
          const selected = tab.key === role;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setRole(tab.key)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[styles.tab, { backgroundColor: selected ? '#1E3523' : card }]}
            >
              <View
                style={[
                  styles.tabIcon,
                  { backgroundColor: selected ? 'rgba(255,255,255,0.15)' : isDark ? '#253A2A' : '#F1F4F1' },
                ]}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={20}
                  color={selected ? '#FFFFFF' : isDark ? '#A2BBA6' : '#2C5E3D'}
                />
              </View>
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? '#FFFFFF' : isDark ? '#A2BBA6' : '#2C5E3D' },
                  selected && styles.tabTextSelected,
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {!view ? (
        <View style={[styles.card, styles.centered, { backgroundColor: card }]}>
          <MaterialCommunityIcons
            name={isLoading ? 'progress-clock' : 'alert-circle-outline'}
            size={30}
            color={isLoading ? textMuted : '#C45A1A'}
          />
          <Text style={[styles.emptyText, { color: isLoading ? textMuted : '#C45A1A' }]}>
            {isLoading
              ? 'Loading live process data…'
              : `Couldn't load process data${error ? `: ${error}` : ''}. Pull down to retry.`}
          </Text>
        </View>
      ) : (
        <>
          {/* Account summary */}
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryText, { color: textMuted }]}>
              <Text style={[styles.summaryStrong, { color: textMain }]}>{fmt(view.registered)}</Text> registered
              {'  ·  '}
              <Text style={[styles.summaryStrong, { color: textMain }]}>{fmt(view.verified)}</Text> verified
            </Text>
          </View>

          {/* Pipeline */}
          <View style={[styles.card, { backgroundColor: card }]}>
            <Text style={[styles.cardTitle, { color: textMain }]}>{view.pipelineTitle}</Text>
            {view.stages.map((st) => (
              <View key={st.label} style={styles.stageRow}>
                <View style={styles.stageLabelRow}>
                  <Text style={[styles.stageLabel, { color: textMuted }]}>{st.label}</Text>
                  <Text style={[styles.stageValue, { color: textMain }]}>{fmt(st.value)}</Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: track }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        backgroundColor: st.color,
                        width: `${st.value === 0 ? 0 : Math.max(4, (st.value / maxStage) * 100)}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>

          {/* Key figures */}
          <View style={styles.tileGrid}>
            {view.tiles.map((t) => (
              <View key={t.label} style={[styles.tile, { backgroundColor: card }]}>
                <MaterialCommunityIcons name={t.icon} size={18} color={isDark ? '#A2BBA6' : '#2C5E3D'} />
                <Text style={[styles.tileValue, { color: textMain }]} numberOfLines={1} adjustsFontSizeToFit>
                  {t.value}
                </Text>
                <Text style={[styles.tileLabel, { color: textMuted }]} numberOfLines={2}>
                  {t.label}
                </Text>
              </View>
            ))}
          </View>

          {/* Latest activity */}
          <Text style={[styles.activityHeading, { color: textMain }]}>Latest activity</Text>
          {view.recent.length === 0 ? (
            <View style={[styles.card, styles.centered, { backgroundColor: card }]}>
              <Text style={[styles.emptyText, { color: textMuted }]}>{view.emptyActivity}</Text>
            </View>
          ) : (
            view.recent.map((item) => (
              <View key={`${item.id}-${item.at}`} style={[styles.activityRow, { backgroundColor: card }]}>
                <View style={[styles.activityIcon, { backgroundColor: isDark ? '#253A2A' : '#F1F4F1' }]}>
                  <MaterialCommunityIcons
                    name={view.activityIcon}
                    size={20}
                    color={isDark ? '#A2BBA6' : '#2C5E3D'}
                  />
                </View>
                <View style={styles.activityInfo}>
                  <Text style={[styles.activityTitle, { color: textMain }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.activitySub, { color: textMuted }]} numberOfLines={1}>
                    {[
                      item.actor,
                      item.amount !== undefined ? lkr(item.amount) : undefined,
                      formatWhen(item.at),
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                </View>
                <View style={[styles.statusPill, { backgroundColor: isDark ? '#253A2A' : '#EEF4EF' }]}>
                  <Text style={[styles.statusText, { color: isDark ? '#CFE3D2' : '#3E6B47' }]}>
                    {humanize(item.status)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </>
      )}
    </View>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 5,
  elevation: 2,
};

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: radius.md,
    ...shadow,
  },
  tabIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tabTextSelected: {
    fontWeight: '700',
  },
  summaryRow: {
    marginBottom: spacing.sm,
    marginLeft: 2,
  },
  summaryText: {
    fontSize: 12,
  },
  summaryStrong: {
    fontWeight: '800',
    fontSize: 13,
  },
  card: {
    padding: 14,
    borderRadius: 18,
    marginBottom: spacing.sm,
    ...shadow,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  stageRow: {
    marginBottom: 10,
  },
  stageLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  stageLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  stageValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  barTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  tileGrid: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  tile: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    ...shadow,
  },
  tileValue: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 6,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
    lineHeight: 14,
  },
  activityHeading: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 18,
    marginBottom: spacing.sm,
    ...shadow,
  },
  activityIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  activityInfo: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  activitySub: {
    fontSize: 11,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginLeft: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 17,
  },
});
