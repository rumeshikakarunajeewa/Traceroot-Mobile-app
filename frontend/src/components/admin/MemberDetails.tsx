// src/components/admin/MemberDetails.tsx
// Expanded "Details" tab under a member card on the Admin Users screen:
// every stored field for the member (profiles row, sign-in account, role
// profile row), their latest verification request and activity totals.
// Known fields get friendly labels and order; any other non-empty column is
// listed under "Other fields" so nothing stored is hidden.

import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useUserDetails } from '@/hooks/useAdminMembers';
import type { AdminUserDetails } from '@/services/admin.service';
import { formatDateTime } from './MemberHistory';

type Row = { label: string; value: string };

/** Columns never shown as rows (ids, images, internal flags). */
const HIDDEN_KEYS = new Set(['id', 'avatar_url', 'cover_image_url']);

const MONEY_STAT_KEYS = new Set(['sales_value', 'spend_value']);

/** Profile (profiles table) fields, in display order. */
const ACCOUNT_FIELDS: [string, string][] = [
  ['full_name', 'Full name'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['role', 'Role'],
  ['is_verified', 'Verified'],
  ['trust_score', 'Trust score'],
  ['rating', 'Rating'],
  ['farm_name', 'Farm / business name'],
  ['district', 'District'],
  ['province', 'Province'],
  ['country', 'Country'],
  ['bio', 'Bio'],
  ['role_locked', 'Role locked'],
  ['created_at', 'Joined'],
  ['updated_at', 'Profile updated'],
];

/** Role profile fields, in display order. Keys missing for a role are skipped. */
const ROLE_FIELDS: [string, string][] = [
  ['farmer_name', 'Farmer name'],
  ['buyer_name', 'Buyer name'],
  ['supplier_name', 'Supplier name'],
  ['company_name', 'Company'],
  ['farm_name', 'Farm name'],
  ['buyer_type', 'Buyer type'],
  ['category', 'Category'],
  ['farming_type', 'Farming type'],
  ['farming_method', 'Farming method'],
  ['total_acreage', 'Total acreage'],
  ['primary_crops', 'Primary crops'],
  ['certifications', 'Certifications'],
  ['nic_number', 'NIC number'],
  ['br_number', 'BR number'],
  ['registration_id', 'Registration ID'],
  ['contact_email', 'Contact email'],
  ['address', 'Address'],
  ['farm_location', 'Farm location'],
  ['district', 'District'],
  ['province', 'Province'],
  ['country', 'Country'],
  ['coordinates', 'Coordinates'],
  ['farm_lat', 'Latitude'],
  ['farm_lng', 'Longitude'],
  ['latitude', 'Latitude'],
  ['longitude', 'Longitude'],
  ['trust_score', 'Trust score'],
  ['trust_score_label', 'Trust label'],
  ['rating', 'Rating'],
  ['description', 'Description'],
  ['bio', 'Bio'],
  ['updated_at', 'Updated'],
];

const STAT_LABELS: Record<string, string> = {
  harvests_total: 'Crop journeys',
  harvests_active: 'Active journeys',
  harvests_listed: 'Listed harvests',
  records_total: 'Cultivation records',
  orders_received: 'Orders received',
  orders_delivered: 'Orders delivered',
  sales_value: 'Sales (delivered)',
  input_orders: 'Input orders',
  input_orders_open: 'Open input orders',
  buyback_project_applications: 'Project applications',
  buyback_programs: 'Buy-back programs',
  enrolled_farmers: 'Enrolled farmers',
  orders_total: 'Orders placed',
  orders_open: 'Open orders',
  orders_cancelled: 'Declined / cancelled',
  spend_value: 'Spend (delivered)',
  farmers_bought_from: 'Farmers bought from',
  catalogue_items: 'Catalogue items',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function humanize(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function isEmpty(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' && !Array.isArray(value) && Object.keys(value as object).length === 0)
  );
}

function formatValue(key: string, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'string') {
    if (ISO_DATE.test(value)) return formatDateTime(value);
    if (/_type$|^role$|^category$|_method$/.test(key)) return humanize(value);
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((v) => (v && typeof v === 'object' ? (v as any).name ?? (v as any).title ?? JSON.stringify(v) : String(v)))
      .join(', ');
  }
  return JSON.stringify(value);
}

/** Known fields first (in order), then every other non-empty column. */
function buildRows(
  source: Record<string, unknown> | null | undefined,
  fields: [string, string][],
  extras: Row[] = []
): { known: Row[]; other: Row[] } {
  if (!source) return { known: extras, other: [] };
  const used = new Set<string>();
  const known: Row[] = [...extras];

  fields.forEach(([key, label]) => {
    if (!(key in source) || used.has(label)) return;
    used.add(key);
    const value = source[key];
    if (isEmpty(value)) return;
    used.add(label);
    known.push({ label, value: formatValue(key, value) });
  });

  const other: Row[] = [];
  Object.keys(source)
    .filter((k) => !used.has(k) && !HIDDEN_KEYS.has(k) && !fields.some(([f]) => f === k))
    .sort()
    .forEach((key) => {
      const value = source[key];
      if (isEmpty(value)) return;
      other.push({ label: humanize(key), value: formatValue(key, value) });
    });

  return { known, other };
}

function accountRows(d: AdminUserDetails): { known: Row[]; other: Row[] } {
  const p = { ...d.profile };
  // Prefer the sign-in account's email/phone when the profile has none.
  if (isEmpty(p.email) && d.auth?.email) p.email = d.auth.email;
  if (isEmpty(p.phone) && d.auth?.phone) p.phone = d.auth.phone;
  // Show rating with its count, e.g. "4.5 (12 ratings)".
  if (typeof p.rating === 'number' || typeof p.rating === 'string') {
    const count = Number(p.rating_count) || 0;
    p.rating = count > 0 ? `${Number(p.rating).toFixed(1)} (${count} rating${count === 1 ? '' : 's'})` : 'No ratings yet';
    delete p.rating_count;
  }
  if (p.role !== 'supplier') delete p.is_verified;
  return buildRows(p, ACCOUNT_FIELDS);
}

function signInRows(d: AdminUserDetails): Row[] {
  const a = d.auth;
  if (!a) return [];
  const rows: Row[] = [];
  if (a.providers.length) rows.push({ label: 'Sign-in method', value: a.providers.map(humanize).join(', ') });
  rows.push({ label: 'Email confirmed', value: a.emailConfirmedAt ? formatDateTime(a.emailConfirmedAt) : 'No' });
  if (a.phone) rows.push({ label: 'Phone confirmed', value: a.phoneConfirmedAt ? formatDateTime(a.phoneConfirmedAt) : 'No' });
  rows.push({ label: 'Last sign-in', value: a.lastSignInAt ? formatDateTime(a.lastSignInAt) : 'Never' });
  if (a.createdAt) rows.push({ label: 'Account created', value: formatDateTime(a.createdAt) });
  return rows;
}

function verificationRows(d: AdminUserDetails): Row[] {
  const v = d.verification;
  if (!v) return [{ label: 'Status', value: 'No verification request submitted' }];
  const rows: Row[] = [
    { label: 'Status', value: humanize(v.status) },
    { label: 'Document', value: humanize(v.documentType) },
  ];
  if (v.documentNumber) rows.push({ label: 'Document number', value: v.documentNumber });
  rows.push({ label: 'Files uploaded', value: String(v.documentCount) });
  if (v.submittedAt) rows.push({ label: 'Submitted', value: formatDateTime(v.submittedAt) });
  if (v.reviewedAt) rows.push({ label: 'Reviewed', value: formatDateTime(v.reviewedAt) });
  if (v.reviewerName) rows.push({ label: 'Reviewed by', value: v.reviewerName });
  if (v.reviewerNotes) rows.push({ label: 'Reviewer notes', value: v.reviewerNotes });
  return rows;
}

interface Props {
  userId: string;
  changeVersion: number;
  isDark: boolean;
}

export function MemberDetails({ userId, changeVersion, isDark }: Props) {
  const { details, error } = useUserDetails(userId, changeVersion);

  const textMain = isDark ? '#F0F5F1' : '#16301A';
  const textMuted = isDark ? '#A2BBA6' : '#738275';
  const divider = isDark ? '#283D2C' : '#EEF2ED';
  const tileBg = isDark ? '#1F3224' : '#F4F7F3';

  if (error && details === undefined) {
    return <Text style={[styles.message, { color: '#C45A1A' }]}>Couldn&apos;t load details: {error}</Text>;
  }
  if (details === undefined) {
    return (
      <View style={styles.loadingRow}>
        <ActivityIndicator size="small" color={textMuted} />
        <Text style={[styles.message, { color: textMuted }]}>Loading details…</Text>
      </View>
    );
  }
  if (details === null) {
    return <Text style={[styles.message, { color: textMuted }]}>This member no longer exists.</Text>;
  }

  const role = String(details.profile.role ?? '');
  const account = accountRows(details);
  // The account section already shows the member's rating and count.
  const roleProfile = details.roleProfile ? { ...details.roleProfile } : null;
  if (roleProfile) {
    delete roleProfile.rating;
    delete roleProfile.rating_count;
  }
  const roleInfo = buildRows(roleProfile, ROLE_FIELDS);
  const stats = Object.entries(details.stats);

  const renderSection = (title: string, icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'], rows: Row[]) =>
    rows.length === 0 ? null : (
      <View style={styles.section} key={title}>
        <View style={styles.sectionHeader}>
          <MaterialCommunityIcons name={icon} size={14} color={textMuted} />
          <Text style={[styles.sectionTitle, { color: textMuted }]}>{title}</Text>
        </View>
        {rows.map((r, i) => (
          <View
            key={`${r.label}-${i}`}
            style={[styles.row, i < rows.length - 1 && { borderBottomColor: divider, borderBottomWidth: StyleSheet.hairlineWidth }]}
          >
            <Text style={[styles.rowLabel, { color: textMuted }]}>{r.label}</Text>
            <Text style={[styles.rowValue, { color: textMain }]} selectable>
              {r.value}
            </Text>
          </View>
        ))}
      </View>
    );

  return (
    <View>
      {stats.length > 0 && (
        <View style={styles.statGrid}>
          {stats.map(([key, value]) => (
            <View key={key} style={[styles.statTile, { backgroundColor: tileBg }]}>
              <Text style={[styles.statValue, { color: textMain }]} numberOfLines={1} adjustsFontSizeToFit>
                {MONEY_STAT_KEYS.has(key) ? `LKR ${Math.round(value).toLocaleString()}` : value.toLocaleString()}
              </Text>
              <Text style={[styles.statLabel, { color: textMuted }]} numberOfLines={2}>
                {STAT_LABELS[key] ?? humanize(key)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {renderSection('Account', 'account-outline', account.known)}
      {renderSection('Sign-in', 'login', signInRows(details))}
      {renderSection(
        role ? `${humanize(role)} profile` : 'Role profile',
        role === 'farmer' ? 'sprout-outline' : role === 'buyer' ? 'basket-outline' : 'storefront-outline',
        details.roleProfile ? roleInfo.known : [{ label: 'Status', value: 'Role profile not completed' }]
      )}
      {role === 'supplier' && renderSection('Verification', 'shield-check-outline', verificationRows(details))}
      {renderSection('Other fields', 'database-outline', [...account.other, ...roleInfo.other])}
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
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  statTile: {
    width: '31.5%',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
    lineHeight: 13,
  },
  section: {
    marginBottom: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 7,
    gap: 12,
  },
  rowLabel: {
    fontSize: 12,
    flexShrink: 0,
    maxWidth: '42%',
  },
  rowValue: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
  },
});
