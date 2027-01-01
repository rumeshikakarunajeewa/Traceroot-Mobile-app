import { router, useLocalSearchParams } from 'expo-router';
import { FarmerSupplyOrderDetail } from '@/components/farmer/FarmerSupplyOrderDetail';
import { openSupplierOrders } from '@/utils/showSupplierOrderSuccess';

export default function FarmerSupplyOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <FarmerSupplyOrderDetail
      key={id}
      id={id}
      onClose={() => router.canGoBack() ? router.back() : openSupplierOrders()}
      onBrowse={() => router.navigate({ pathname: '/(farmer)/suppliers', params: { section: 'products' } })}
    />
  );
}
