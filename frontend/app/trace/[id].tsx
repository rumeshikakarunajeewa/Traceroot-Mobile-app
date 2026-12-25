import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons, Feather } from '@expo/vector-icons';
import { loadTraceReport } from '@/services/loadTraceReport';
import { TraceReportActions } from '@/components/farmer/TraceReportActions';
import { useAuth } from '@/store/authStore';
import { JourneyReportData } from '@/utils/traceReport';

export default function TraceabilityReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<JourneyReportData | null>(null);
  const { user } = useAuth();
  const farmerId = user?.id;

  useEffect(() => {
    let active = true;
    async function loadReport() {
      if (!id) {
        setError('Invalid journey ID.');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        setReport(null);
        const result = await loadTraceReport(id, farmerId);
        if (active) setReport(result);
      } catch (err: any) {
        if (active) {
          setError(err?.message || 'Failed to load traceability report.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadReport();
    return () => {
      active = false;
    };
  }, [id, farmerId]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={20} color="#18311B" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>TraceRoot Audit Report</Text>
          <Text style={styles.headerSub}>SHA-256 Farming Journey Verification</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#2A5C37" />
          <Text style={styles.loadingText}>Verifying SHA-256 activity chain...</Text>
        </View>
      ) : error || !report ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={44} color="#B42318" />
          <Text style={styles.errorTitle}>Verification Unavailable</Text>
          <Text style={styles.errorSub}>{error || 'Record not found.'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {farmerId && report.farmerId === farmerId ? (
            <TraceReportActions key={id} harvestId={id} report={report} />
          ) : null}
          {/* Verification Status Banner */}
          <View
            style={[
              styles.statusCard,
              report.verification.status === 'Verified'
                ? styles.statusVerified
                : report.verification.status === 'Failed'
                  ? styles.statusFailed
                  : styles.statusIncomplete,
            ]}
          >
            <Ionicons
              name={
                report.verification.status === 'Verified'
                  ? 'shield-checkmark'
                  : report.verification.status === 'Failed'
                    ? 'warning'
                    : 'time-outline'
              }
              size={22}
              color={
                report.verification.status === 'Verified'
                  ? '#184223'
                  : report.verification.status === 'Failed'
                    ? '#B42318'
                    : '#92400E'
              }
            />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.statusTitle}>
                Status: {report.verification.status} ({report.verification.verifiedCount}/
                {report.verification.totalCount} records)
              </Text>
              <Text style={styles.statusHash}>Root Hash: {report.verification.shortHash}</Text>
              {report.verification.reason ? (
                <Text style={styles.statusReason}>{report.verification.reason}</Text>
              ) : null}
            </View>
          </View>

          {/* Crop & Farmer Info */}
          <View style={styles.infoCard}>
            <Text style={styles.cropTitle}>{report.cropName}</Text>
            <Text style={styles.metaText}>Batch: {report.batchCode}</Text>
            <Text style={styles.metaText}>Farmer: {report.farmerName}</Text>
            <Text style={styles.metaText}>Location: {report.farmLocation}</Text>
            <Text style={styles.metaText}>Method: {report.farmingType}</Text>
          </View>

          {/* Activity Timeline */}
          <Text style={styles.sectionTitle}>Farming Journey Timeline</Text>
          {report.activities.length === 0 ? (
            <Text style={styles.emptyText}>No cultivation activities recorded for this batch.</Text>
          ) : (
            report.activities.map((act, idx) => {
              const photo = act.photoUrl || act.photo_url;
              const dateStr = act.dateIso || act.date_iso || act.created_at || '';
              return (
                <View key={act.id || idx} style={styles.activityCard}>
                  <View style={styles.activityHeader}>
                    <Text style={styles.activityTitle}>
                      {idx + 1}. {act.title || act.activity_type || 'Activity'}
                    </Text>
                    <Text style={styles.activityDate}>
                      {dateStr ? new Date(dateStr).toLocaleString() : ''}
                    </Text>
                  </View>
                  {(act.notes || act.description) ? (
                    <Text style={styles.activityNotes}>{act.notes || act.description}</Text>
                  ) : null}
                  {photo ? (
                    <Image source={{ uri: photo }} style={styles.activityPhoto} resizeMode="cover" />
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F6F8F5' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E3EAE1',
    backgroundColor: '#FFFFFF',
  },
  backBtn: { padding: 6, marginRight: 10 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#18311B' },
  headerSub: { fontSize: 12, color: '#556F5C' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 12, color: '#556F5C', fontSize: 14 },
  errorTitle: { marginTop: 10, fontSize: 16, fontWeight: '700', color: '#18311B' },
  errorSub: { marginTop: 4, fontSize: 13, color: '#556F5C', textAlign: 'center' },
  scrollContent: { padding: 16, paddingBottom: 32 },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    marginBottom: 14,
  },
  statusVerified: { backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: '#A5D6A7' },
  statusFailed: { backgroundColor: '#FEE4E2', borderWidth: 1, borderColor: '#FCA5A5' },
  statusIncomplete: { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FCD34D' },
  statusTitle: { fontSize: 14, fontWeight: '700', color: '#18311B' },
  statusHash: { fontSize: 12, color: '#344054', marginTop: 2 },
  statusReason: { fontSize: 12, color: '#B42318', marginTop: 4 },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E3EAE1',
  },
  cropTitle: { fontSize: 18, fontWeight: '700', color: '#18311B', marginBottom: 6 },
  metaText: { fontSize: 13, color: '#475467', marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#18311B', marginBottom: 10 },
  emptyText: { fontSize: 13, color: '#667085', fontStyle: 'italic' },
  activityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3EAE1',
  },
  activityHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  activityTitle: { fontSize: 14, fontWeight: '700', color: '#18311B', flex: 1 },
  activityDate: { fontSize: 12, color: '#667085' },
  activityNotes: { fontSize: 13, color: '#344054', marginTop: 6, lineHeight: 18 },
  activityPhoto: { width: '100%', height: 180, borderRadius: 8, marginTop: 10 },
});
