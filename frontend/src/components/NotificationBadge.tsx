import { Text } from 'react-native';

export function NotificationBadge({ count }: { count: number }) {
  return (
    <Text style={{
      position: 'absolute', top: -3, right: -4, minWidth: 18, paddingHorizontal: 4,
      lineHeight: 18, borderRadius: 9, overflow: 'hidden', textAlign: 'center',
      fontSize: 11, fontWeight: '700', color: '#FFF', backgroundColor: '#C74910',
    }}>
      {count > 99 ? '99+' : count}
    </Text>
  );
}
