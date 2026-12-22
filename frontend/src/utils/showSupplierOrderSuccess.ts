import { router } from 'expo-router';
import { AppAlert } from '../components/ui/popupQueue';

// Keep the confirmation inside the order modal until the farmer chooses an action.
export function showSupplierOrderSuccess(message: string, closeOrder: () => void) {
  AppAlert.alert('Order Placed Successfully!', message, [
    {
      text: 'View My Orders',
      onPress: () => {
        closeOrder();
        router.push('/(farmer)/suppliers/orders');
      },
    },
    { text: 'Done', style: 'cancel', onPress: closeOrder },
  ], { cancelable: true, onDismiss: closeOrder });
}
