import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { traceQrService } from './traceQr.service';
import { buildTraceReportHtml, JourneyReportData, traceReportUrl } from '../utils/traceReport';
import { printHtmlOnWeb } from '../utils/printHtmlOnWeb';

export function traceQrImage(harvestId: string) {
  const data = encodeURIComponent(traceReportUrl(harvestId));
  return `https://api.qrserver.com/v1/create-qr-code/?size=640x640&ecc=M&qzone=4&color=163820&bgcolor=FFFFFF&data=${data}`;
}

async function shareFile(file: File, type: 'png' | 'pdf') {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable on this device.');
  await Sharing.shareAsync(file.uri, {
    mimeType: type === 'png' ? 'image/png' : 'application/pdf',
    UTI: type === 'png' ? 'public.png' : 'com.adobe.pdf',
    dialogTitle: type === 'png' ? 'Share traceability QR' : 'Share audit report',
  });
}

async function shareWebFile(file: globalThis.File) {
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function shareTraceQr(harvestId: string) {
  if (await traceQrService.getStatus(harvestId) !== 'approved') {
    throw new Error('This QR code needs current admin approval.');
  }
  const url = traceQrImage(harvestId);
  const name = `TraceRoot-QR-${Date.now()}.png`;
  if (Platform.OS === 'web') {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the QR image.');
    const file = new globalThis.File([await response.blob()], name, { type: 'image/png' });
    return shareWebFile(file);
  }
  const image = await File.downloadFileAsync(url, new File(Paths.cache, name));
  await shareFile(image, 'png');
}

// Local data URLs let the native print renderer include private photos without
// putting temporary signed storage URLs in the exported document.
async function inlinePhoto(url: string, signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > 3_000_000) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function reportPhotos(report: JourneyReportData, sharing: boolean) {
  const photos = new Array<string | null>(report.activities.length).fill(null);
  const controller = new AbortController();
  const timeout = sharing ? setTimeout(() => controller.abort(), 10000) : undefined;
  let remaining = 12_000_000;
  let next = 0;
  async function worker() {
    while (next < photos.length && remaining > 0 && !controller.signal.aborted) {
      const index = next++;
      const activity = report.activities[index];
      const url = activity.photoUrl || activity.photo_url;
      if (!url) continue;
      const photo = await inlinePhoto(url, controller.signal);
      if (photo && photo.length <= remaining) {
        photos[index] = photo;
        remaining -= photo.length;
      }
    }
  }
  try {
    await Promise.all([worker(), worker(), worker()]);
    return photos;
  } finally {
    clearTimeout(timeout);
  }
}

export async function exportTraceReport(report: JourneyReportData, action: 'share' | 'download') {
  const [photos, status] = await Promise.all([
    reportPhotos(report, action === 'share'),
    traceQrService.getStatus(report.harvestId).catch(() => null),
  ]);
  const html = buildTraceReportHtml(report, photos, status === 'approved');
  const batch = report.batchCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (Platform.OS === 'web') return printHtmlOnWeb(html);
  const printOptions = { html, width: 595, height: 842 };
  if (action === 'download' && Platform.OS === 'android') {
    const { uri } = await Print.printToFileAsync(printOptions);
    await Print.printAsync({ uri });
    return;
  }

  // Expo Go can put Print's temporary URI outside the app's readable scope.
  // Write the rendered bytes directly to our own cache for the share sheet.
  const { base64 } = await Print.printToFileAsync({ ...printOptions, base64: true });
  if (!base64) throw new Error('Could not generate the audit PDF. Please try again.');
  const pdf = new File(Paths.cache, `TraceRoot-Audit-${batch}-${Date.now()}.pdf`);
  pdf.create();
  await pdf.write(base64, { encoding: 'base64' });
  await shareFile(pdf, 'pdf');
}
