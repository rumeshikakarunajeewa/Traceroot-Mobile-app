import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useDarkMode } from '../../store/uiStore';

const sections = [
  { label: 'Products', icon: 'shopping-bag', href: '/(farmer)/suppliers' },
  { label: 'My Orders', icon: 'package', href: '/(farmer)/suppliers/orders' },
] as const;

export function SupplierCatalogueHeader({ active, onSwitch }: {
  active: typeof sections[number]['label'];
  onSwitch?: () => void;
}) {
  const [isDark] = useDarkMode();
  return (
    <>
      <View style={[styles.header, isDark && styles.headerDark]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={active === 'My Orders' && onSwitch ? onSwitch : () => router.back()}
          style={[styles.backButton, isDark && styles.backButtonDark]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={20} color={isDark ? '#E8F5E9' : '#1C3723'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
          Supplier Catalogue
        </Text>
      </View>

      <View style={[styles.tabs, isDark && styles.tabsDark]}>
        {sections.map(({ label, icon, href }) => {
          const selected = label === active;
          const color = selected ? '#FFFFFF' : isDark ? '#D4E8D8' : '#36553C';
          return (
            <TouchableOpacity
              key={label}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[styles.tab, selected && styles.selected]}
              onPress={() => {
                if (selected) return;
                if (onSwitch) onSwitch();
                else router.navigate(href);
              }}
            >
              <Feather name={icon} size={17} color={color} />
              <Text style={[styles.label, { color }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
    backgroundColor: '#FFFFFF',
  },
  headerDark: {
    backgroundColor: '#162219',
    borderBottomColor: '#1E2F23',
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F0EFEA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonDark: {
    backgroundColor: '#203324',
  },
  headerTitle: {
    flex: 1,
    marginLeft: 12,
    color: '#1C3723',
    fontSize: 18,
    fontWeight: '700',
  },
  headerTitleDark: {
    color: '#E8F5E9',
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#E3E8DF',
    borderRadius: 16,
    padding: 4,
  },
  tabsDark: { backgroundColor: '#203324' },
  tab: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
  },
  selected: { backgroundColor: '#255D35' },
  label: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
});
