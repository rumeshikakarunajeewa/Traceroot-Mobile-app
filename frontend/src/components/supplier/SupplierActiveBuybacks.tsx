import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import {
  Image,
  ImageBackground,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  BuybackAgreement,
  BuybackProgram,
  BuybackProjectApplication,
} from '../../services/contracts.service';
import { getBuybackProgramImageSource } from '../../utils/buybackCoverImages';

const SERIF_FONT = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

/** How many farmer rows a project card shows before "Show all". */
const COLLAPSED_FARMER_ROWS = 3;

interface SupplierActiveBuybacksProps {
  programs: BuybackProgram[];
  agreements: BuybackAgreement[];
  applications: BuybackProjectApplication[];
  isDark?: boolean;
  onOpenAgreement: (agreementId: string) => void;
  onCreateAgreementFromApplication: (application: BuybackProjectApplication) => void;
  /** Shown in the empty state so the supplier can jump to their projects */
  onViewPrograms?: () => void;
}

interface ActiveProjectGroup {
  key: string;
  program?: BuybackProgram;
  applications: BuybackProjectApplication[];
  agreements: BuybackAgreement[];
  totalQuantity: number;
  unit: string;
  totalCommitment: number;
}

function formatLkr(value: number): string {
  return `LKR ${Math.round(value).toLocaleString()}`;
}

function formatQuantity(value: number, unit: string): string {
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(2));
  return `${rounded.toLocaleString()} ${unit}`;
}

function formatDeadline(iso?: string): string | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dt.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * Buy-back projects that farmers have accepted, with the accepted (active) agreements
 * and applications grouped under each project. Agreements not linked to a project are listed separately.
 */
export const SupplierActiveBuybacks: React.FC<SupplierActiveBuybacksProps> = ({
  programs,
  agreements,
  applications,
  isDark = false,
  onOpenAgreement,
  onCreateAgreementFromApplication,
  onViewPrograms,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const { projectGroups, directGroup, summary } = useMemo(() => {
    const accepted = agreements.filter(
      (a) => a.status === 'active' || a.status === 'fulfilled'
    );
    const applicationAgreementIds = new Set(
      applications.flatMap((application) => {
        const agreementId = application.agreementId || agreements.find(
          (agreement) =>
            agreement.programId === application.programId &&
            agreement.farmerId === application.farmerId &&
            new Date(agreement.createdAt).getTime() >=
              new Date(application.createdAt).getTime()
        )?.id;
        return agreementId ? [agreementId] : [];
      })
    );
    const pendingApplicationAgreements = agreements.filter(
      (agreement) => agreement.status === 'pending' && applicationAgreementIds.has(agreement.id)
    );
    const includedAgreements = [...accepted, ...pendingApplicationAgreements];
    const programById = new Map(programs.map((p) => [p.id, p]));

    const byKey = new Map<string, ActiveProjectGroup>();
    const direct: BuybackAgreement[] = [];

    const getGroup = (programId: string): ActiveProjectGroup => {
      let group = byKey.get(programId);
      if (!group) {
        const program = programById.get(programId);
        group = {
          key: programId,
          program,
          applications: [],
          agreements: [],
          totalQuantity: 0,
          unit: program?.unit || 'kg',
          totalCommitment: 0,
        };
        byKey.set(programId, group);
      }
      return group;
    };

    for (const application of applications) {
      getGroup(application.programId).applications.push(application);
    }

    for (const agreement of includedAgreements) {
      const program = agreement.programId ? programById.get(agreement.programId) : undefined;
      if (!agreement.programId) {
        direct.push(agreement);
        continue;
      }
      const group = getGroup(agreement.programId);
      if (program) group.program = program;
      group.agreements.push(agreement);
      if (agreement.status !== 'pending') {
        group.totalQuantity += agreement.targetQuantity || 0;
        group.totalCommitment += agreement.totalCommitment || 0;
      }
    }

    // Active projects first, then the projects with the most farmer activity.
    const groups = Array.from(byKey.values()).sort((a, b) => {
      const aActive = a.program?.status === 'active' ? 0 : 1;
      const bActive = b.program?.status === 'active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return (
        b.agreements.length + b.applications.length -
        (a.agreements.length + a.applications.length)
      );
    });

    const directTotal = direct.reduce((sum, a) => sum + (a.totalCommitment || 0), 0);
    const involvedFarmers = new Set([
      ...accepted.map((agreement) => agreement.farmerId),
      ...applications.map((application) => application.farmerId),
    ]);

    return {
      projectGroups: groups,
      directGroup: direct,
      summary: {
        projects: groups.length,
        farmers: involvedFarmers.size,
        agreements: includedAgreements.length,
        commitment: groups.reduce((sum, g) => sum + g.totalCommitment, 0) + directTotal,
      },
    };
  }, [programs, agreements, applications]);

  const toggleExpanded = (key: string) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const renderFarmerRow = (agreement: BuybackAgreement, isLast: boolean, showCrop = false) => {
    const deadline = formatDeadline(agreement.deadline);
    return (
      <TouchableOpacity
        key={agreement.id}
        activeOpacity={0.8}
        onPress={() => onOpenAgreement(agreement.id)}
        style={[styles.farmerRow, !isLast && styles.farmerRowDivider, isDark && styles.farmerRowDividerDark]}
        accessibilityRole="button"
        accessibilityLabel={`Open agreement ${agreement.agreementCode} with ${agreement.farmerName}`}
      >
        {agreement.farmerAvatar ? (
          <Image source={{ uri: agreement.farmerAvatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
            <Text style={[styles.avatarText, isDark && styles.avatarTextDark]}>
              {initials(agreement.farmerName)}
            </Text>
          </View>
        )}

        <View style={styles.farmerInfo}>
          <Text style={[styles.farmerName, isDark && styles.textPrimaryDark]} numberOfLines={1}>
            {agreement.farmerName}
          </Text>
          <Text style={[styles.farmerMeta, isDark && styles.textMutedDark]} numberOfLines={1}>
            {[
              showCrop ? agreement.cropName : null,
              agreement.farmerDistrict,
              agreement.agreementCode,
              agreement.status === 'pending'
                ? 'Awaiting farmer response'
                : agreement.status === 'fulfilled'
                  ? 'Fulfilled'
                  : 'Accepted',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {deadline ? (
            <View style={styles.deadlineRow}>
              <MaterialCommunityIcons
                name="calendar-clock"
                size={12}
                color={isDark ? '#98B39B' : '#8A6A3B'}
              />
              <Text style={[styles.deadlineText, isDark && styles.textMutedDark]}>
                Harvest by {deadline}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.farmerFigures}>
          <Text style={[styles.farmerQty, isDark && styles.textPrimaryDark]}>
            {formatQuantity(agreement.targetQuantity, agreement.unit)}
          </Text>
          <Text style={[styles.farmerValue, isDark && styles.highlightDark]}>
            {formatLkr(agreement.totalCommitment)}
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={18} color={isDark ? '#5E7A63' : '#A3B0A5'} />
      </TouchableOpacity>
    );
  };

  const renderFarmerList = (key: string, rows: BuybackAgreement[], showCrop = false) => {
    const isExpanded = !!expanded[key];
    const visible = isExpanded ? rows : rows.slice(0, COLLAPSED_FARMER_ROWS);
    return (
      <>
        {visible.map((a, i) => renderFarmerRow(a, i === visible.length - 1, showCrop))}
        {rows.length > COLLAPSED_FARMER_ROWS ? (
          <TouchableOpacity
            onPress={() => toggleExpanded(key)}
            style={styles.showMoreBtn}
            activeOpacity={0.8}
          >
            <Text style={[styles.showMoreText, isDark && styles.highlightDark]}>
              {isExpanded ? 'Show less' : `Show all ${rows.length} farmers`}
            </Text>
            <MaterialCommunityIcons
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={isDark ? '#4ADE80' : '#1E462C'}
            />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  const renderApplicationRow = (
    application: BuybackProjectApplication,
    isLast: boolean
  ) => {
    const linkedAgreement = application.agreementId
      ? agreements.find((agreement) => agreement.id === application.agreementId)
      : undefined;
    const unlinkedAgreement = linkedAgreement
      ? undefined
      : agreements.find(
          (agreement) =>
            agreement.programId === application.programId &&
            agreement.farmerId === application.farmerId &&
            new Date(agreement.createdAt).getTime() >=
              new Date(application.createdAt).getTime()
        );

    return (
      <View
        key={application.id}
        style={[
          styles.farmerRow,
          !isLast && styles.farmerRowDivider,
          isDark && styles.farmerRowDividerDark,
        ]}
      >
        {application.farmerAvatar ? (
          <Image source={{ uri: application.farmerAvatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
            <Text style={[styles.avatarText, isDark && styles.avatarTextDark]}>
              {initials(application.farmerName || 'Farmer')}
            </Text>
          </View>
        )}

        <View style={styles.farmerInfo}>
          <Text style={[styles.farmerName, isDark && styles.textPrimaryDark]} numberOfLines={1}>
            {application.farmerName || 'Farmer'}
          </Text>
          <Text style={[styles.farmerMeta, isDark && styles.textMutedDark]} numberOfLines={2}>
            {[
              application.farmerFarmName,
              application.farmerDistrict,
              `Requested ${formatQuantity(application.requestedQuantity, application.unit || 'kg')}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {application.notes ? (
            <Text style={[styles.applicationNote, isDark && styles.textMutedDark]} numberOfLines={2}>
              {application.notes}
            </Text>
          ) : null}
          <Text style={[styles.applicationStatus, isDark && styles.highlightDark]}>
            {application.status === 'agreement_sent'
              ? 'Agreement sent'
              : unlinkedAgreement
                ? 'Agreement created · needs linking'
                : 'Application awaiting review'}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            if (linkedAgreement) onOpenAgreement(linkedAgreement.id);
            else onCreateAgreementFromApplication(application);
          }}
          style={styles.applicationAction}
          accessibilityRole="button"
          accessibilityLabel={
            linkedAgreement || unlinkedAgreement
              ? `Open agreement for ${application.farmerName || 'farmer'}`
              : `Review application from ${application.farmerName || 'farmer'}`
          }
        >
          <Text style={[styles.applicationActionText, isDark && styles.highlightDark]}>
            {linkedAgreement
              ? 'View offer'
              : unlinkedAgreement
                ? 'Link offer'
                : 'Review'}
          </Text>
          <MaterialCommunityIcons
            name={linkedAgreement ? 'file-document-outline' : 'chevron-right'}
            size={16}
            color={isDark ? '#4ADE80' : '#1E462C'}
          />
        </TouchableOpacity>
      </View>
    );
  };

  const renderApplicationList = (key: string, rows: BuybackProjectApplication[]) => {
    const isExpanded = !!expanded[key];
    const visible = isExpanded ? rows : rows.slice(0, COLLAPSED_FARMER_ROWS);
    return (
      <>
        {visible.map((application, index) =>
          renderApplicationRow(application, index === visible.length - 1)
        )}
        {rows.length > COLLAPSED_FARMER_ROWS ? (
          <TouchableOpacity
            onPress={() => toggleExpanded(key)}
            style={styles.showMoreBtn}
            activeOpacity={0.8}
          >
            <Text style={[styles.showMoreText, isDark && styles.highlightDark]}>
              {isExpanded ? 'Show less' : `Show all ${rows.length} applications`}
            </Text>
            <MaterialCommunityIcons
              name={isExpanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={isDark ? '#4ADE80' : '#1E462C'}
            />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  if (summary.agreements === 0 && applications.length === 0) {
    return (
      <View style={[styles.emptyCard, isDark && styles.cardDark]}>
        <MaterialCommunityIcons
          name="account-group-outline"
          size={44}
          color={isDark ? '#4ADE80' : '#8A9E8D'}
        />
        <Text style={[styles.emptyTitle, isDark && styles.textPrimaryDark]}>
          No active projects or applications yet
        </Text>
        <Text style={[styles.emptySubtitle, isDark && styles.textMutedDark]}>
          Farmer applications and agreements they accept will appear here.
        </Text>
        {onViewPrograms ? (
          <TouchableOpacity onPress={onViewPrograms} style={styles.emptyBtn} activeOpacity={0.85}>
            <Text style={styles.emptyBtnText}>View your projects</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  return (
    <View>
      {/* Summary strip */}
      <View style={[styles.summaryRow, isDark && styles.cardDark]}>
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryValue, isDark && styles.textPrimaryDark]}>{summary.projects}</Text>
          <Text style={[styles.summaryLabel, isDark && styles.textMutedDark]}>Projects</Text>
        </View>
        <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryValue, isDark && styles.textPrimaryDark]}>{summary.farmers}</Text>
          <Text style={[styles.summaryLabel, isDark && styles.textMutedDark]}>Farmers</Text>
        </View>
        <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryValue, isDark && styles.textPrimaryDark]}>{summary.agreements}</Text>
          <Text style={[styles.summaryLabel, isDark && styles.textMutedDark]}>Agreements</Text>
        </View>
        <View style={[styles.summaryDivider, isDark && styles.summaryDividerDark]} />
        <View style={[styles.summaryItem, styles.summaryItemWide]}>
          <Text
            style={[styles.summaryValue, styles.summaryValueHighlight, isDark && styles.highlightDark]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatLkr(summary.commitment)}
          </Text>
          <Text style={[styles.summaryLabel, isDark && styles.textMutedDark]}>Committed</Text>
        </View>
      </View>

      {/* Projects with applications and farmer agreements */}
      {projectGroups.map((group) => {
        const program = group.program!;
        const maxFarmers = Math.max(program.maxFarmers || 0, group.agreements.length);
        const enrolledPct = maxFarmers > 0 ? Math.min(1, group.agreements.length / maxFarmers) : 0;
        const acceptedFarmerCount = group.agreements.filter(
          (agreement) => agreement.status !== 'pending'
        ).length;
        const expectedPct =
          program.expectedVolumeKg > 0 && program.unit === 'kg'
            ? Math.min(1, group.totalQuantity / program.expectedVolumeKg)
            : null;
        const isLive = program.status === 'active';

        return (
          <View key={group.key} style={[styles.projectCard, isDark && styles.cardDark]}>
            <ImageBackground
              source={getBuybackProgramImageSource(program)}
              style={styles.banner}
              imageStyle={styles.bannerImage}
            >
              <LinearGradient
                colors={['rgba(10,25,14,0.15)', 'rgba(10,25,14,0.82)']}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.bannerTopRow}>
                <View style={[styles.statusPill, !isLive && styles.statusPillClosed]}>
                  <View style={[styles.statusDot, !isLive && styles.statusDotClosed]} />
                  <Text style={styles.statusText}>{isLive ? 'Active project' : 'Project closed'}</Text>
                </View>
                <Text style={styles.bannerCode}>{program.programCode}</Text>
              </View>
              <View>
                <Text style={styles.bannerTitle} numberOfLines={1}>
                  {program.cropName}
                </Text>
                <Text style={styles.bannerSubtitle}>
                  {formatLkr(program.buybackPrice)}/{program.unit} buy-back price
                </Text>
              </View>
            </ImageBackground>

            <View style={styles.projectBody}>
              <View style={[styles.metricsGrid, isDark && styles.metricsGridDark]}>
                <View style={styles.metricItem}>
                  <Text style={[styles.metricLabel, isDark && styles.textMutedDark]}>
                    Accepted farmers
                  </Text>
                  <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
                    {acceptedFarmerCount}
                    <Text style={[styles.metricSub, isDark && styles.textMutedDark]}> / {maxFarmers}</Text>
                  </Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={[styles.metricLabel, isDark && styles.textMutedDark]}>Contracted</Text>
                  <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
                    {formatQuantity(group.totalQuantity, group.unit)}
                  </Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={[styles.metricLabel, isDark && styles.textMutedDark]}>Commitment</Text>
                  <Text style={[styles.metricValHighlight, isDark && styles.highlightDark]}>
                    {formatLkr(group.totalCommitment)}
                  </Text>
                </View>
              </View>

              <View style={styles.progressBlock}>
                <View style={styles.progressLabelRow}>
                  <Text style={[styles.progressLabel, isDark && styles.textMutedDark]}>Farmer slots filled</Text>
                  <Text style={[styles.progressValue, isDark && styles.textPrimaryDark]}>
                    {Math.round(enrolledPct * 100)}%
                  </Text>
                </View>
                <View style={[styles.progressTrack, isDark && styles.progressTrackDark]}>
                  <View style={[styles.progressFill, { width: `${enrolledPct * 100}%` }]} />
                </View>
                {expectedPct !== null ? (
                  <>
                    <View style={[styles.progressLabelRow, { marginTop: 8 }]}>
                      <Text style={[styles.progressLabel, isDark && styles.textMutedDark]}>
                        Of expected {formatQuantity(program.expectedVolumeKg, 'kg')}
                      </Text>
                      <Text style={[styles.progressValue, isDark && styles.textPrimaryDark]}>
                        {Math.round(expectedPct * 100)}%
                      </Text>
                    </View>
                    <View style={[styles.progressTrack, isDark && styles.progressTrackDark]}>
                      <View
                        style={[
                          styles.progressFill,
                          styles.progressFillVolume,
                          { width: `${expectedPct * 100}%` },
                        ]}
                      />
                    </View>
                  </>
                ) : null}
              </View>

              {group.applications.length > 0 ? (
                <>
                  <Text style={[styles.listHeading, isDark && styles.textMutedDark]}>
                    Farmer applications
                  </Text>
                  {renderApplicationList(`${group.key}-applications`, group.applications)}
                </>
              ) : null}
              {group.agreements.length > 0 ? (
                <>
                  <Text style={[styles.listHeading, isDark && styles.textMutedDark]}>
                    Project agreements
                  </Text>
                  {renderFarmerList(`${group.key}-agreements`, group.agreements)}
                </>
              ) : null}
            </View>
          </View>
        );
      })}

      {/* Accepted agreements not linked to a project */}
      {directGroup.length > 0 ? (
        <View style={[styles.projectCard, styles.directCard, isDark && styles.cardDark]}>
          <View style={styles.directHeader}>
            <MaterialCommunityIcons
              name="handshake-outline"
              size={20}
              color={isDark ? '#4ADE80' : '#1E462C'}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.directTitle, isDark && styles.textPrimaryDark]}>
                Direct agreements
              </Text>
              <Text style={[styles.directSubtitle, isDark && styles.textMutedDark]}>
                Accepted agreements not linked to a project
              </Text>
            </View>
            <Text style={[styles.directCount, isDark && styles.highlightDark]}>{directGroup.length}</Text>
          </View>
          {renderFarmerList('__direct__', directGroup, true)}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  cardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
  textPrimaryDark: { color: '#F0F5F1' },
  textMutedDark: { color: '#98B39B' },
  highlightDark: { color: '#4ADE80' },

  // Summary
  summaryRow: {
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
  summaryItemWide: { flex: 1.6, paddingHorizontal: 4 },
  summaryValue: { fontSize: 17, fontWeight: '800', color: '#1C3723' },
  summaryValueHighlight: { color: '#1E462C', fontSize: 15 },
  summaryLabel: { fontSize: 10.5, color: '#6B7E6F', marginTop: 2, fontWeight: '600' },
  summaryDivider: { width: 1, height: 28, backgroundColor: '#ECE7DC' },
  summaryDividerDark: { backgroundColor: '#253B2A' },

  // Project card
  projectCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ECE7DC',
    marginBottom: 14,
    overflow: 'hidden',
  },
  banner: {
    height: 112,
    padding: 14,
    justifyContent: 'space-between',
  },
  bannerImage: { resizeMode: 'cover' },
  bannerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(22, 101, 52, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusPillClosed: { backgroundColor: 'rgba(71, 85, 105, 0.85)' },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#86EFAC' },
  statusDotClosed: { backgroundColor: '#CBD5E1' },
  statusText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  bannerCode: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: SERIF_FONT,
  },
  bannerSubtitle: { color: '#D8EEDC', fontSize: 12, fontWeight: '600', marginTop: 2 },
  projectBody: { padding: 14 },

  metricsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F7F5EE',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  metricsGridDark: { backgroundColor: '#1E2F22' },
  metricItem: { flex: 1 },
  metricLabel: { fontSize: 10.5, color: '#6B7E6F', marginBottom: 2 },
  metricVal: { fontSize: 13, fontWeight: '700', color: '#1C3723' },
  metricSub: { fontSize: 11, fontWeight: '600', color: '#6B7E6F' },
  metricValHighlight: { fontSize: 13, fontWeight: '800', color: '#1E462C' },

  progressBlock: { marginBottom: 12 },
  progressLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  progressLabel: { fontSize: 11, color: '#6B7E6F', fontWeight: '600' },
  progressValue: { fontSize: 11, color: '#1C3723', fontWeight: '800' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#ECE8DF', overflow: 'hidden' },
  progressTrackDark: { backgroundColor: '#253B2A' },
  progressFill: { height: '100%', backgroundColor: '#3B6239', borderRadius: 3 },
  progressFillVolume: { backgroundColor: '#C08A3E' },

  listHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6B7E6F',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 4,
  },

  // Farmer rows
  farmerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  farmerRowDivider: { borderBottomWidth: 1, borderBottomColor: '#F0ECE3' },
  farmerRowDividerDark: { borderBottomColor: '#223527' },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: { backgroundColor: '#E3EFE4', alignItems: 'center', justifyContent: 'center' },
  avatarFallbackDark: { backgroundColor: '#24402B' },
  avatarText: { fontSize: 13, fontWeight: '800', color: '#1E462C' },
  avatarTextDark: { color: '#BFE5C7' },
  farmerInfo: { flex: 1, minWidth: 0 },
  farmerName: { fontSize: 14, fontWeight: '700', color: '#1C3723' },
  farmerMeta: { fontSize: 11.5, color: '#6B7E6F', marginTop: 1 },
  applicationNote: { fontSize: 11, color: '#6B7E6F', marginTop: 3 },
  applicationStatus: { fontSize: 10.5, color: '#1E462C', fontWeight: '700', marginTop: 3 },
  applicationAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 4 },
  applicationActionText: { fontSize: 11.5, color: '#1E462C', fontWeight: '700' },
  deadlineRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  deadlineText: { fontSize: 11, color: '#8A6A3B', fontWeight: '600' },
  farmerFigures: { alignItems: 'flex-end' },
  farmerQty: { fontSize: 13, fontWeight: '700', color: '#1C3723' },
  farmerValue: { fontSize: 11.5, fontWeight: '700', color: '#1E462C', marginTop: 1 },

  showMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 10,
  },
  showMoreText: { fontSize: 12.5, fontWeight: '700', color: '#1E462C' },

  // Direct agreements
  directCard: { padding: 14 },
  directHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  directTitle: { fontSize: 16, fontWeight: '700', color: '#1C3723', fontFamily: SERIF_FONT },
  directSubtitle: { fontSize: 11.5, color: '#6B7E6F', marginTop: 1 },
  directCount: { fontSize: 18, fontWeight: '800', color: '#1E462C' },

  // Empty
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 32,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE7DC',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1C3723', marginTop: 10 },
  emptySubtitle: {
    fontSize: 13,
    color: '#6B7E6F',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 16,
  },
  emptyBtn: {
    backgroundColor: '#1E462C',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 22,
  },
  emptyBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
});
