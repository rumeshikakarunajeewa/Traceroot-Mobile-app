import { Stack } from 'expo-router';
import React from 'react';

export const unstable_settings = {
  anchor: 'index',
};

export default function FarmerMessagesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen
        name="select"
        options={{
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen
        name="[userId]"
        getId={({ params }) => String(params?.userId ?? 'chat')}
      />
    </Stack>
  );
}
