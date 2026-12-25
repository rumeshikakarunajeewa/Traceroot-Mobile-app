import React, { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { authService } from '@/services/auth.service';
import { useAuth } from '@/store/authStore';
import { traceQrService } from '@/services/traceQr.service';
import { loadTraceReport } from '@/services/loadTraceReport';
import { exportTraceReport, shareTraceQr } from '@/services/traceExport.service';
import type { JourneyReportData } from '@/utils/traceReport';

const harvestActions = [
  { key: 'download', label: 'Download', icon: 'download' },
  { key: 'qr', label: 'Share QR', icon: 'grid' },
] as const;

const reportActions = [
  { key: 'share', label: 'Share PDF', icon: 'share-2' },
  { key: 'download', label: 'Download Report', icon: 'download' },
] as const;

type Action = typeof harvestActions[number]['key'] | typeof reportActions[number]['key'];

export function TraceReportActions({ harvestId, report }: { harvestId: string; report?: JourneyReportData }) {
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const actions = report ? reportActions : harvestActions;
  const canShareQr = report && user?.id && report.farmerId === user.id;

  async function run(action: Action) {
    if (busy) return;
    setBusy(action);
    setError('');
    try {
      const viewer = (await authService.getSession())?.user?.id;
      if (report && action !== 'qr') {
        const owner = !!viewer && viewer === report.farmerId;
        if (report.harvestId !== harvestId ||
            (!owner && await traceQrService.getStatus(harvestId) !== 'approved')) {
          throw new Error('This report is no longer available. Please reopen it.');
        }
        await exportTraceReport(report, action);
      } else if (!viewer || (report && viewer !== report.farmerId)) {
        throw new Error('Sign in to access your audit report.');
      } else if (action === 'qr') {
        await shareTraceQr(harvestId);
      } else if (action === 'download') {
        const data = await loadTraceReport(harvestId, viewer, true);
        await exportTraceReport(data, action);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Could not complete this action. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.card}>
      {!report && (
        <TouchableOpacity
          style={styles.titleRow}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/trace/[id]', params: { id: harvestId } })}
        >
          <Feather name="file-text" size={18} color="#204D32" />
          <Text style={styles.title}>View Audit Report</Text>
          <Feather name="chevron-right" size={18} color="#204D32" />
        </TouchableOpacity>
      )}
      <View style={styles.row}>
        {actions.map(({ key, label, icon }) => (
          <TouchableOpacity
            key={key}
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => run(key)}
            style={styles.button}
          >
            {busy === key ? <ActivityIndicator color="#fff" /> : <Feather name={icon} size={18} color="#fff" />}
            <Text style={styles.label}>{busy === key && key === 'share' ? 'Preparing PDF?' : label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {canShareQr ? (
        <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => run('qr')} style={styles.titleRow}>
          {busy === 'qr' ? <ActivityIndicator color="#204D32" /> : <Feather name="grid" size={18} color="#204D32" />}
          <Text style={styles.title}>Share QR</Text>
        </TouchableOpacity>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : report ? (
        <Text style={styles.note}>
          {Platform.OS === 'ios' ? 'Choose Save to Files to keep the PDF.' : 'Choose Save as PDF in the print preview.'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#EFF6EE', borderRadius: 16, padding: 12, gap: 10, marginBottom: 16 },
  titleRow: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 40 },
  title: { color: '#204D32', fontWeight: '700', fontSize: 16, flex: 1 },
  row: { flexDirection: 'row', gap: 6 },
  button: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: '#204D32', paddingVertical: 12, borderRadius: 12,
  },
  label: { color: '#fff', textAlign: 'center', fontSize: 13, fontWeight: '600' },
  error: { color: '#9B281B', fontSize: 13 },
  note: { color: '#45604B', fontSize: 12 },
});
