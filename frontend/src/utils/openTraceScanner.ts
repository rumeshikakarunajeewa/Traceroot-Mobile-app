import { router } from 'expo-router';

/**
 * Opens the buyer QR scanner. Pass an order to verify the scanned QR against it.
 *
 * Params are always sent explicitly (empty when not verifying): the scanner is a
 * tab screen that stays mounted, so a previous visit's params must be cleared.
 */
export function openTraceScanner(verify?: { harvestId?: string; orderNumber?: string }) {
  router.push({
    pathname: '/(buyer)/scan-qr',
    params: {
      expectHarvestId: verify?.harvestId ?? '',
      orderNumber: verify?.orderNumber ?? '',
    },
  });
}
