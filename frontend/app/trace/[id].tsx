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
import { supabase } from '../../src/lib/supabase';
import { resolveCultivationPhotoUrl } from '../../src/services/storage.service';
import { traceQrService } from '../../src/services/traceQr.service';
import {
  verifyJourneyHashChain,
  JourneyVerificationResult,
  HashableActivity,
} from '../../src/utils/sha256';

interface JourneyReportData {
  cropName: string;
  batchCode: string;
  farmingType: string;
  farmerName: string;
  farmLocation: string;
  activities: HashableActivity[];
  verification: JourneyVerificationResult;
}

export default function TraceabilityReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<JourneyReportData | null>(null);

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

        // Only admin-approved QR traceability codes may open the public report.
        const qrStatus = await traceQrService.getStatus(id).catch(() => 'none' as const);
        if (qrStatus !== 'approved') {
          if (active) {
            setError(
              qrStatus === 'revoked'
                ? 'This traceability code was revoked by TraceRoot and can no longer be verified.'
                : 'This traceability code has not been approved by TraceRoot yet.'
            );
            setLoading(false);
          }
          return;
        }

        const { data: harvest, error: harvestErr } = await supabase
          .from('harvests')
          .select('*')
          .eq('id', id)
          .maybeSingle();

        if (harvestErr || !harvest) {
          if (active) {
            setError('Farming journey not found or unavailable.');
            setLoading(false);
          }
          return;
        }

        // Fetch only public-safe farmer profile fields
        let farmerName = 'Verified Organic Farmer';
        let farmLocation = harvest.district || harvest.province || 'Sri Lanka';
        if (harvest.farmer_id) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('full_name, farm_name, district, province')
            .eq('id', harvest.farmer_id)
            .maybeSingle();
          if (profile) {
            farmerName = profile.farm_name || profile.full_name || farmerName;
            farmLocation = profile.district || profile.province || farmLocation;
          }
        }

        const { data: activitiesData } = await supabase
          .from('cultivation_records')
          .select('*')
          .eq('harvest_id', harvest.id)
          .order('recorded_at', { ascending: true });

        const rawActivities = Array.isArray(activitiesData) ? activitiesData : [];
        const activities: HashableActivity[] = await Promise.all(
          rawActivities.map(async (act: any) => {
            const resolvedPhoto = act.photo_url
              ? await resolveCultivationPhotoUrl(act.photo_url)
              : null;
            return {
              ...act,
              crop_id: act.harvest_id,
              title: act.activity_type || act.stage || 'Activity',
              date_iso: act.recorded_at || act.created_at,
              photo_url: resolvedPhoto || act.photo_url || null,
            };
          })
        );
        const verification = verifyJourneyHashChain(activities);

        if (active) {
          setReport({
            cropName: harvest.crop_name || 'Organic Produce',
            batchCode: harvest.batch_code || `BATCH-${String(harvest.id).slice(0, 8).toUpperCase()}`,
            farmingType: harvest.farming_type || 'Organic',
            farmerName,
            farmLocation,
            activities,
            verification,
          });
        }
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
  }, [id]);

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
