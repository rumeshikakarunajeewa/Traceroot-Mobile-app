import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { CancellationControl } from '../buyback/CancellationControl';
import type { CancellationRequest } from '../../services/cancellation.service';
import { BuybackProgram, BuybackProjectApplication } from '../../services/contracts.service';

const VISIBLE_APPLICATIONS = 3;

interface SupplierProjectApplicationsProps {
  programs: BuybackProgram[];
  applications: BuybackProjectApplication[];
  onReview: (id: string, decision: 'accepted' | 'rejected') => Promise<void>;
  requests: Record<string, CancellationRequest>;
  onChanged: () => void;
  onDelete: (id: string) => Promise<void>;
  isDark?: boolean;
}

interface ProjectApplicationGroup {
  key: string;
  program?: BuybackProgram;
  applications: BuybackProjectApplication[];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function formatQuantity(value: number, unit: string): string {
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(2));
  return `${rounded.toLocaleString()} ${unit}`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export const SupplierProjectApplications: React.FC<SupplierProjectApplicationsProps> = ({
  programs,
  applications,
  onReview,
  requests,
  onChanged,
  onDelete,
  isDark = false,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [review, setReview] = useState<{
    id: string;
    decision: 'accepted' | 'rejected' | 'delete';
    saving?: boolean;
    error?: string;
  } | null>(null);

  const confirmReview = async () => {
    if (!review || review.saving) return;
    setReview({ ...review, saving: true, error: undefined });
    try {
      if (review.decision === 'delete') await onDelete(review.id);
      else await onReview(review.id, review.decision);
      setReview(null);
    } catch (error) {
      setReview({
        ...review,
        error: error instanceof Error ? error.message : 'Unable to save. Please try again.',
      });
    }
  };

  const groups = useMemo(() => {
    const programsById = new Map(programs.map((program) => [program.id, program]));
    const groupsById = new Map<string, ProjectApplicationGroup>();

    for (const application of applications) {
      let group = groupsById.get(application.programId);
      if (!group) {
        group = {
          key: application.programId,
          program: programsById.get(application.programId),
          applications: [],
        };
        groupsById.set(application.programId, group);
      }
      group.applications.push(application);
    }

    for (const group of groupsById.values()) {
      group.applications.sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
    }
    return Array.from(groupsById.values()).sort((a, b) => {
      const activeDifference =
        Number(b.program?.status === 'active') - Number(a.program?.status === 'active');
      if (activeDifference !== 0) return activeDifference;
      return (
        new Date(b.applications[0]?.createdAt ?? 0).getTime() -
        new Date(a.applications[0]?.createdAt ?? 0).getTime()
      );
    });
  }, [applications, programs]);

  if (applications.length === 0) {
    return (
      <View style={[styles.emptyCard, isDark && styles.cardDark]}>
        <MaterialCommunityIcons
          name="account-group-outline"
          size={42}
          color={isDark ? '#4ADE80' : '#8A9E8D'}
        />
        <Text style={[styles.emptyTitle, isDark && styles.textDark]}>
          No farmer project selections yet
        </Text>
        <Text style={[styles.emptyText, isDark && styles.mutedDark]}>
          When farmers select one of your buy-back projects, their details will appear here.
        </Text>
      </View>
    );
  }

  return (
    <View>
      <View style={[styles.summary, isDark && styles.cardDark]}>
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryValue, isDark && styles.textDark]}>{groups.length}</Text>
          <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Projects</Text>
        </View>
        <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryValue, isDark && styles.textDark]}>{applications.length}</Text>
          <Text style={[styles.summaryLabel, isDark && styles.mutedDark]}>Requests</Text>
        </View>
      </View>

      {groups.map((group) => {
        const isExpanded = !!expanded[group.key];
        const visibleApplications = isExpanded
          ? group.applications
          : group.applications.slice(0, VISIBLE_APPLICATIONS);
        const program = group.program;

        return (
          <View key={group.key} style={[styles.projectCard, isDark && styles.cardDark]}>
            <View style={styles.projectHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.projectCode, isDark && styles.mutedDark]}>
                  {program?.programCode ?? 'Buy-back project'}
                </Text>
                <Text style={[styles.projectCrop, isDark && styles.textDark]}>
                  {program?.cropName ?? 'Selected buy-back project'}
                </Text>
              </View>
              {program ? (
                <View style={[styles.statusPill, program.status !== 'active' && styles.statusPillClosed]}>
                  <Text style={styles.statusText}>
                    {program.status === 'active' ? 'Active' : program.status === 'draft' ? 'Draft' : 'Closed'}
                  </Text>
                </View>
              ) : null}
            </View>

            {program ? (
              <Text style={[styles.projectPrice, isDark && styles.highlightDark]}>
                LKR {program.buybackPrice}/{program.unit}
              </Text>
            ) : null}

            {visibleApplications.map((application, index) => {
              const farmerName = application.farmerName?.trim() || 'Farmer';
              const date = formatDate(application.createdAt);
              return (
                <View
                  key={application.id}
                  style={[
                    styles.applicationRow,
                    index < visibleApplications.length - 1 && styles.applicationDivider,
                    index < visibleApplications.length - 1 && isDark && styles.applicationDividerDark,
                  ]}
                >
                  {application.farmerAvatar ? (
                    <Image source={{ uri: application.farmerAvatar }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
                      <Text style={[styles.avatarInitials, isDark && styles.textDark]}>
                        {initials(farmerName)}
                      </Text>
                    </View>
                  )}
                  <View style={styles.applicationInfo}>
                    <Text style={[styles.farmerName, isDark && styles.textDark]} numberOfLines={1}>
                      {farmerName}
                    </Text>
                    <Text style={[styles.farmerDetails, isDark && styles.mutedDark]}>
                      {[
                        application.farmerFarmName,
                        application.farmerDistrict,
                        `${formatQuantity(application.requestedQuantity, application.unit || 'kg')} requested`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {date ? (
                      <Text style={[styles.applicationDate, isDark && styles.mutedDark]}>
                        Applied {date}
                      </Text>
                    ) : null}
                    {application.notes ? (
                      <Text style={[styles.applicationNote, isDark && styles.mutedDark]}>
                        {application.notes}
                      </Text>
                    ) : null}
                    {application.status === 'accepted' ? (
                      <View>
                        <Text style={[styles.result, isDark && styles.textDark]}>Accepted</Text>
                        <CancellationControl
                          supplierRejection
                          targetType="application"
                          targetId={application.id}
                          targetLabel={`${farmerName}'s application`}
                          request={requests[application.id]}
                          currentUserId={application.supplierId}
                          isDark={isDark}
                          onChanged={onChanged}
                        />
                      </View>
                    ) : application.status !== 'rejected' && (application.status !== 'pending' || program?.status !== 'active') ? (
                      <Text style={[styles.result, isDark && styles.textDark]}>
                        Review unavailable
                      </Text>
                    ) : review?.id === application.id ? (
                      <View>
                        <Text style={[styles.result, isDark && styles.textDark]}>
                          {review.decision === 'delete' ? 'Delete this rejected request from your list?' :
                            review.decision === 'accepted' ? 'Accept this request?' : 'Reject and release this slot?'}
                          {' '}This decision is final.
                        </Text>
                        {review.error && <Text accessibilityRole="alert" style={{ color: isDark ? '#FDA4AF' : '#9F1239' }}>{review.error}</Text>}
                        <View style={styles.actions}>
                          <TouchableOpacity accessibilityRole="button" disabled={review.saving}
                            style={[styles.action, styles.secondary]} onPress={() => setReview(null)}>
                            <Text style={styles.secondaryText}>Cancel</Text>
                          </TouchableOpacity>
                          <TouchableOpacity accessibilityRole="button" disabled={review.saving}
                            style={[styles.action, review.decision !== 'accepted' && styles.reject]} onPress={confirmReview}>
                            <Text style={styles.actionText}>{review.saving ? 'Saving…' : 'Confirm'}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : application.status === 'rejected' ? (
                      <View>
                        <Text style={[styles.result, isDark && styles.textDark]}>Rejected</Text>
                        <View style={styles.actions}>
                          <TouchableOpacity accessibilityRole="button"
                            accessibilityLabel={`Delete ${farmerName}'s rejected request`}
                            disabled={review?.saving}
                            style={[styles.action, styles.reject]}
                            onPress={() => setReview({ id: application.id, decision: 'delete' })}>
                            <Text style={styles.actionText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        {(['accepted', 'rejected'] as const).map((decision) => (
                          <TouchableOpacity key={decision} accessibilityRole="button"
                            accessibilityLabel={`${decision === 'accepted' ? 'Accept' : 'Reject'} ${farmerName}'s request`}
                            disabled={review?.saving}
                            style={[styles.action, decision === 'rejected' && styles.reject]}
                            onPress={() => setReview({ id: application.id, decision })}>
                            <Text style={styles.actionText}>{decision === 'accepted' ? 'Accept' : 'Reject'}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {group.applications.length > VISIBLE_APPLICATIONS ? (
              <TouchableOpacity
                onPress={() => setExpanded((current) => ({ ...current, [group.key]: !isExpanded }))}
                style={styles.expandButton}
                activeOpacity={0.8}
              >
                <Text style={[styles.expandText, isDark && styles.highlightDark]}>
                  {isExpanded ? 'Show less' : `Show all ${group.applications.length} requests`}
                </Text>
                <MaterialCommunityIcons
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={isDark ? '#4ADE80' : '#1E462C'}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: { flexGrow: 1, minWidth: 82, minHeight: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: '#21663D', borderRadius: 12 },
  reject: { backgroundColor: '#A63439' },
  secondary: { backgroundColor: '#E6EDE6' },
  secondaryText: { fontWeight: '700', color: '#254632' },
  actionText: { fontWeight: '700', color: '#FFFFFF' },
  result: { marginTop: 10, fontWeight: '700', color: '#284A31' },
  cardDark: { backgroundColor: '#17261B', borderColor: '#253B2A' },
  textDark: { color: '#F0F5F1' },
  mutedDark: { color: '#98B39B' },
  highlightDark: { color: '#4ADE80' },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 14,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryValue: { fontSize: 17, fontWeight: '800', color: '#1C3723' },
  summaryLabel: { fontSize: 10.5, color: '#6B7E6F', marginTop: 2, fontWeight: '600' },
  summaryDivider: { width: 1, height: 28, backgroundColor: '#ECE7DC' },
  summaryDividerDark: { backgroundColor: '#253B2A' },
  projectCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 14,
    marginBottom: 14,
  },
  projectHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  projectCode: { color: '#6B7E6F', fontSize: 11, fontWeight: '700' },
  projectCrop: { color: '#1C3723', fontSize: 17, fontWeight: '800', marginTop: 2 },
  statusPill: {
    backgroundColor: '#E7F5E9',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusPillClosed: { backgroundColor: '#ECEFF1' },
  statusText: { color: '#3F6044', fontSize: 10, fontWeight: '700' },
  projectPrice: { color: '#1E462C', fontSize: 12, fontWeight: '700', marginTop: 4, marginBottom: 4 },
  applicationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
  applicationDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E8EDE7' },
  applicationDividerDark: { borderBottomColor: '#2A402F' },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF2EB' },
  avatarFallbackDark: { backgroundColor: '#203324' },
  avatarInitials: { color: '#315B38', fontSize: 12, fontWeight: '800' },
  applicationInfo: { flex: 1, minWidth: 0 },
  farmerName: { color: '#1C3723', fontSize: 13, fontWeight: '700' },
  farmerDetails: { color: '#6B7E6F', fontSize: 11, lineHeight: 16, marginTop: 2 },
  applicationDate: { color: '#6B7E6F', fontSize: 10, marginTop: 3 },
  applicationNote: { color: '#6B7E6F', fontSize: 11, lineHeight: 15, marginTop: 4 },
  expandButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 10 },
  expandText: { color: '#1E462C', fontSize: 11.5, fontWeight: '700' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    padding: 22,
    alignItems: 'center',
  },
  emptyTitle: { color: '#1C3723', fontSize: 16, fontWeight: '800', marginTop: 10 },
  emptyText: { color: '#6B7E6F', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 6 },
});
