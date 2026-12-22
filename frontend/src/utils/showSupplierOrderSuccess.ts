import { router } from 'expo-router';
import { AppAlert } from '../components/ui/popupQueue';

export function openSupplierOrders() {
  router.navigate({ pathname: '/(farmer)/suppliers', params: { section: 'orders' } });
}

// Keep the confirmation inside the order modal until the farmer chooses an action.
export function showSupplierOrderSuccess(message: string, closeOrder: () => void, viewOrders: () => void) {
  AppAlert.alert('Order Placed Successfully!', message, [
    {
      text: 'View My Orders',
      onPress: () => {
        closeOrder();
        viewOrders();
      },
    },
    { text: 'Done', style: 'cancel', onPress: closeOrder },
  ], { cancelable: true, onDismiss: closeOrder });
}
