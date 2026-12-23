import { AppAlert as Alert } from '@/components/ui/popupQueue';
import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, scanFromURLAsync } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { parseTraceQr } from '../../src/utils/parseTraceQr';
import { traceQrService } from '../../src/services/traceQr.service';

type ScanParams = {
  /** When set, the scan is checked against this order's harvest id. */
  expectHarvestId?: string;
  orderNumber?: string;
};

export default function BuyerScanQrScreen() {
  const { expectHarvestId, orderNumber } = useLocalSearchParams<ScanParams>();
  const [permission, requestPermission] = useCameraPermissions();
  const [isFocused, setIsFocused] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [busy, setBusy] = useState(false);
  // A ref, not state: the camera can report the same code several times
  // before a state update re-renders the screen.
  const lockedRef = useRef(false);

  // This screen is a hidden tab, so it stays mounted after you leave it.
  // Only run the camera while it is visible, and unlock on every visit.
  useFocusEffect(
    useCallback(() => {
      lockedRef.current = false;
      setBusy(false);
      setIsFocused(true);
      return () => {
        setIsFocused(false);
        setTorchOn(false);
      };
    }, [])
  );

  const unlock = () => {
    lockedRef.current = false;
    setBusy(false);
  };

  const openJourney = async (harvestId: string) => {
    // QR codes only verify once a TraceRoot admin has approved them.
    const status = await traceQrService.getStatus(harvestId).catch(() => null);
    if (status !== null && status !== 'approved') {
      Alert.alert(
        status === 'revoked' ? 'QR Code Revoked' : 'QR Code Not Approved',
        status === 'revoked'
          ? 'TraceRoot revoked this traceability code. Its journey can no longer be verified.'
          : 'This traceability code has not been approved by TraceRoot yet.',
        [{ text: 'Scan Again', onPress: unlock }],
        { cancelable: false }
      );
      return;
    }
    router.push({ pathname: '/trace/[id]', params: { id: harvestId } });
  };

  const handleScannedText = (data: string) => {
    const parsed = parseTraceQr(data);

    if (!parsed) {
      Alert.alert(
        'Invalid QR Code',
        'This QR code is not a valid TraceRoot farming journey tag.',
        [{ text: 'Scan Again', onPress: unlock }],
        { cancelable: false }
      );
      return;
    }

    const { harvestId } = parsed;

    if (!expectHarvestId) {
      openJourney(harvestId);
      return;
    }

    if (harvestId === expectHarvestId.toLowerCase()) {
      Alert.alert(
        'Verified',
        `This QR code matches ${orderNumber ? `order ${orderNumber}` : 'your order'}.`,
        [{ text: 'View Crop Journey', onPress: () => openJourney(harvestId) }],
        { cancelable: false }
      );
    } else {
      Alert.alert(
        'Batch Mismatch',
        `This QR code belongs to a different harvest batch than ${
          orderNumber ? `order ${orderNumber}` : 'your order'
        }.`,
        [
          { text: 'Scan Again', onPress: unlock },
          { text: 'View Anyway', onPress: () => openJourney(harvestId) },
        ],
        { cancelable: false }
      );
    }
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setBusy(true);
    handleScannedText(data);
  };

  const handlePickFromGallery = async () => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setBusy(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]?.uri) {
        unlock();
        return;
      }
      const codes = await scanFromURLAsync(result.assets[0].uri, ['qr']);
      if (codes.length === 0) {
        Alert.alert('No QR Code Found', 'Could not find a QR code in that image.', [
          { text: 'OK', onPress: unlock },
        ]);
        return;
      }
      handleScannedText(codes[0].data);
    } catch (err) {
      console.warn('[ScanQr] gallery scan failed:', err);
      Alert.alert('Scan Failed', 'Could not read that image. Please try another one.', [
        { text: 'OK', onPress: unlock },
      ]);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(buyer)');
  };

  const renderBody = () => {
    if (!permission) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={[styles.infoText, { marginTop: 12 }]}>Checking camera permission...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      const blocked = !permission.canAskAgain;
      return (
        <View style={styles.centerBox}>
          <MaterialCommunityIcons name="camera-off-outline" size={48} color="#E5EDE6" />
          <Text style={[styles.infoText, { marginTop: 12 }]}>
            {blocked
              ? 'Camera access is turned off for TraceRoot. Enable it in Settings to scan produce QR codes.'
              : 'Camera access is required to scan TraceRoot produce QR codes.'}
          </Text>
          <TouchableOpacity
            style={styles.permBtn}
            onPress={blocked ? () => Linking.openSettings() : requestPermission}
          >
            <Text style={styles.permBtnText}>{blocked ? 'Open Settings' : 'Allow Camera'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkBtn} onPress={handlePickFromGallery}>
            <Text style={styles.linkBtnText}>Scan from a photo instead</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.cameraWrapper}>
        {isFocused && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={busy ? undefined : handleBarcodeScanned}
          />
        )}
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.scanFrame} />
          <Text style={styles.scanHint}>
            {expectHarvestId
              ? `Scan the QR on ${orderNumber ? `order ${orderNumber}` : 'your package'} to verify it`
              : 'Align the TraceRoot QR code inside the frame'}
          </Text>
          {busy && <ActivityIndicator color="#FFFFFF" style={{ marginTop: 16 }} />}
        </View>

        <View style={styles.controls}>
          <TouchableOpacity style={styles.controlBtn} onPress={() => setTorchOn((v) => !v)}>
            <MaterialCommunityIcons
              name={torchOn ? 'flashlight-off' : 'flashlight'}
              size={22}
              color="#FFFFFF"
            />
            <Text style={styles.controlText}>{torchOn ? 'Light off' : 'Light'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.controlBtn} onPress={handlePickFromGallery}>
            <MaterialCommunityIcons name="image-outline" size={22} color="#FFFFFF" />
            <Text style={styles.controlText}>Gallery</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backBtn}>
          <Feather name="arrow-left" size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {expectHarvestId ? 'Verify Order QR' : 'Scan TraceRoot QR'}
        </Text>
      </View>
      {renderBody()}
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
  linkBtn: { marginTop: 16, padding: 8 },
  linkBtnText: { color: '#A7D7B0', fontSize: 13, fontWeight: '600' },
  cameraWrapper: { flex: 1, position: 'relative', backgroundColor: '#000000' },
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
    marginHorizontal: 24,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  controls: {
    position: 'absolute',
    bottom: 110,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
  },
  controlBtn: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    minWidth: 84,
  },
  controlText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', marginTop: 4 },
});
