import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

function extractTraceId(raw: string): string | null {
  const trimmed = raw.trim();
  const traceMatch = trimmed.match(/\/trace\/([a-zA-Z0-9_-]+)/);
  if (traceMatch?.[1]) return traceMatch[1];

  const uuidMatch = trimmed.match(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  );
  if (uuidMatch) return trimmed;

  return null;
}

export default function BuyerScanQrScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (scanned) return;
    setScanned(true);

    const traceId = extractTraceId(data);
    if (traceId) {
      router.replace(`/trace/${traceId}` as any);
    } else {
      Alert.alert(
        'Invalid QR Code',
        'This QR code is not a valid TraceRoot farming journey tag.',
        [{ text: 'Scan Again', onPress: () => setScanned(false) }]
      );
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Scan TraceRoot QR</Text>
      </View>

      {!permission ? (
        <View style={styles.centerBox}>
          <Text style={styles.infoText}>Checking camera permission...</Text>
        </View>
      ) : !permission.granted ? (
        <View style={styles.centerBox}>
          <Text style={styles.infoText}>
            Camera access is required to scan TraceRoot produce QR codes.
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Allow Camera</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cameraWrapper}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
          />
          <View style={styles.overlay}>
            <View style={styles.scanFrame} />
            <Text style={styles.scanHint}>
              Align the TraceRoot QR code inside the frame
            </Text>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F2415' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { padding: 6, marginRight: 10 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  infoText: { color: '#E5EDE6', fontSize: 14, textAlign: 'center', marginBottom: 16 },
  permBtn: {
    backgroundColor: '#2A5C37',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  permBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  cameraWrapper: { flex: 1, position: 'relative' },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  scanHint: {
    marginTop: 20,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
});
