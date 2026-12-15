// import React from 'react';
// import { Stack } from 'expo-router';

// export default function AdminLayout() {
//   return (
//     <Stack
//       screenOptions={{
//         headerShown: false,
//         contentStyle: {
//           backgroundColor: '#000000',
//         },
//       }}
//     >
//       <Stack.Screen name="index" />
//     </Stack>
//   );
// }
import React from 'react';
import { Stack } from 'expo-router';

export default function AdminLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'none',
        contentStyle: {
          backgroundColor: '#F8F6F0',
        },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="users" />
      <Stack.Screen name="records" />
      <Stack.Screen name="reports" />
      <Stack.Screen name="profile" />
    </Stack>
  );
}