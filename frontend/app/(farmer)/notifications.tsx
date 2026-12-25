import NotificationsScreen from '@/components/NotificationsScreen';
import { useCropsStore } from '@/store/cropStore';
import { useDarkMode } from '@/store/uiStore';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

export default function Notifications() {
  const { fields } = useCropsStore();
  const [dark] = useDarkMode();
  return (
    <NotificationsScreen role="farmer">
      {fields.filter(field => field.daysToHarvest <= 14)
        .sort((a, b) => a.daysToHarvest - b.daysToHarvest)
        .map(({ id, cropName, daysToHarvest }) => (
          <Pressable key={id} accessibilityRole="button"
            onPress={() => router.push({ pathname: '/(farmer)/harvests/[id]', params: { id } })}
            style={{ padding: 16, borderRadius: 16, backgroundColor: dark ? '#17221A' : '#FFFFFF' }}>
            <Text style={{ fontWeight: '700', color: dark ? '#F0F5F1' : '#203E26' }}>
              {daysToHarvest <= 0 ? `${cropName} is ready to harvest` : `${cropName} approaching harvest`}
            </Text>
            <Text style={{ marginTop: 6, color: dark ? '#AAB8AC' : '#718075' }}>
              {daysToHarvest <= 0 ? 'Record your harvest when you are ready.' : `Estimated harvest in ${daysToHarvest} days.`}
            </Text>
          </Pressable>
        ))}
    </NotificationsScreen>
  );
}
