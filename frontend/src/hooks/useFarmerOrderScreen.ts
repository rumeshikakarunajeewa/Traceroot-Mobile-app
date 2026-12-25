import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppAlert } from '../components/ui/popupQueue';
import { Order } from '../lib/api/orders';
import { ordersService } from '../services/orders.service';
import { useAuth } from '../store/authStore';

export function useFarmerOrderScreen(orderId?: string) {
  const { user } = useAuth();
  const farmerId = user?.id;
  const [result, setResult] = useState<{ owner: string; rows: Order[] }>();
  const [isError, setError] = useState(false);
  const [isRefreshing, setRefreshing] = useState(false);
  const generation = useRef(0);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!farmerId || orderId === '') return;
    const request = ++generation.current;
    try {
      const rows = await ordersService.fetchFarmerOrders(farmerId, orderId);
      if (request !== generation.current) return;
      setResult({ owner: farmerId, rows });
      setError(false);
    } catch {
      if (request === generation.current) setError(true);
    } finally {
      if (request === generation.current) setRefreshing(false);
    }
  }, [farmerId, orderId]);

  useFocusEffect(useCallback(() => {
    if (!farmerId || orderId === '') return;
    void reload();
    const unsubscribe = ordersService.subscribeToOrders({ farmerId }, (event) => {
      if (!orderId || (event.new?.id ?? event.old?.id) === orderId) void reload();
    });
    return () => {
      generation.current++;
      unsubscribe();
    };
  }, [farmerId, orderId, reload]));

  const save = async (change: () => Promise<{ success: boolean; error?: string }>, message: string) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const saved = await change();
      await reload();
      if (saved.success) AppAlert.alert('Order updated', message);
      else AppAlert.alert('Could not update order', saved.error || 'Please refresh the order.');
    } catch {
      AppAlert.alert('Could not update order', 'Please refresh and try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const orders = result && result.owner === farmerId ? result.rows : undefined;
  return {
    orders: orders ?? [],
    isLoading: !!farmerId && orderId !== '' && !orders && !isError,
    isRefreshing, isError, busy, save, reload,
    onRefresh: () => {
      if (!farmerId) return;
      setRefreshing(true);
      void reload();
    },
  };
}
