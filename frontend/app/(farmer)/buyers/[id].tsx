import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import StatusBadge from '@/components/farmer/StatusBadge';
import { useFarmerOrderScreen } from '@/hooks/useFarmerOrderScreen';
import { useDarkMode } from '@/store/uiStore';

export default function OrderBuyerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders, isLoading, isError, reload, onRefresh, isRefreshing } = useFarmerOrderScreen();
  const history = orders.filter(order => order.buyer_id === id);
  const buyer = history[0];
  const [dark] = useDarkMode();
  const color = dark ? '#E5EFE7' : '#203E26';
  const surface = dark ? '#18271C' : '#FFFFFF';

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: dark ? '#0E1710' : '#F5F2EB' }]}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={color} />
        </Pressable>
        <Text style={[styles.title, { color }]}>Buyer</Text>
      </View>
      {isLoading ? <ActivityIndicator color={color} /> : isError ? (
        <Pressable onPress={reload}><Text style={{ color }}>Could not load buyer orders. Tap to retry.</Text></Pressable>
      ) : !buyer ? <Text style={{ color }}>Buyer unavailable.</Text> : (
        <FlatList
          data={history}
          keyExtractor={order => order.id}
          onRefresh={onRefresh}
          refreshing={isRefreshing}
          ListHeaderComponent={
            <>
              <View style={[styles.card, { backgroundColor: surface }]}>
                <Text style={[styles.title, { color }]}>{buyer.buyer_name}</Text>
                <Pressable style={styles.message} accessibilityRole="button" onPress={() =>
                  router.push({ pathname: '/(farmer)/messages/[userId]', params: { userId: id, name: buyer.buyer_name } })
                }>
                  <Text style={styles.buttonText}>Message buyer</Text>
                </Pressable>
              </View>
              <Text style={[styles.heading, { color }]}>Orders with you ({history.length})</Text>
            </>
          }
          renderItem={({ item }) => (
            <Pressable style={[styles.card, { backgroundColor: surface }]} accessibilityRole="button"
              onPress={() => router.push({ pathname: '/(farmer)/orders/[id]', params: { id: item.id } })}>
              <View style={styles.row}>
                <Text style={[styles.name, { color }]}>{item.crop_name}</Text>
                <StatusBadge status={item.status} />
              </View>
              <Text style={{ color }}>{item.id} · {item.quantity} {item.unit} · LKR {item.total_price.toLocaleString()}</Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 16, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  card: { padding: 18, borderRadius: 18, marginBottom: 12, gap: 12 },
  title: { fontSize: 21, fontWeight: '700' },
  heading: { marginVertical: 14, fontSize: 17, fontWeight: '700' },
  name: { flex: 1, fontSize: 16, fontWeight: '600' },
  message: { padding: 14, borderRadius: 12, backgroundColor: '#26542D' },
  buttonText: { color: '#FFFFFF', fontWeight: '700', textAlign: 'center' },
});
