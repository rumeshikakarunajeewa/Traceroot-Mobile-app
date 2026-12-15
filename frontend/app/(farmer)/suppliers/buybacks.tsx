import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LegacyBuybacksRoute() {
  const { tab, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  return (
    <Redirect href={{
      pathname: '/(farmer)/buybacks',
      params: { tab: tab === 'projects' ? 'projects' : 'agreements', ...(filter ? { filter } : {}) },
    }} />
  );
}
