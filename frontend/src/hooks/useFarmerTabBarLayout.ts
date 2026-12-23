import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const FARMER_TAB_BAR_HEIGHT = 64;

export function useFarmerTabBarLayout() {
  const { bottom } = useSafeAreaInsets();
  const bottomMargin = Platform.OS === 'ios' ? Math.max(bottom, 12) : 16;
  return { bottomMargin, occupiedHeight: FARMER_TAB_BAR_HEIGHT + bottomMargin };
}
