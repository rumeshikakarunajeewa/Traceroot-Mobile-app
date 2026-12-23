import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const SUPPLIER_TAB_BAR_HEIGHT = 72;

export function useSupplierTabBarLayout() {
  const { bottom } = useSafeAreaInsets();
  const bottomMargin = Platform.OS === 'ios' ? Math.max(bottom, 16) : 20;
  return { bottomMargin, occupiedHeight: SUPPLIER_TAB_BAR_HEIGHT + bottomMargin };
}
