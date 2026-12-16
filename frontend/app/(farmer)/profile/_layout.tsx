import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'index' };

export default function FarmerProfileLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen
        name="edit"
        options={{
          presentation: 'modal',
          gestureEnabled: false,
          title: 'Edit farmer profile',
        }}
      />
    </Stack>
  );
}
