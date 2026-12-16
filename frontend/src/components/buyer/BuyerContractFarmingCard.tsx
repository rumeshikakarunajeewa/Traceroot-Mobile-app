import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useDarkMode } from '../../store/uiStore';
import { ActiveContractItem } from '../../types/buyer.types';

interface BuyerContractFarmingCardProps {
  contract: ActiveContractItem;
  onPress: (contract: ActiveContractItem) => void;
}

/**
 * Card for displaying a buyer contract farming requirement/agreement on the Contract Farming screen.
 */
export const BuyerContractFarmingCard: React.FC<BuyerContractFarmingCardProps> = ({
  contract,
  onPress,
}) => {
  const [isDark] = useDarkMode();

  const isPending = contract.status === 'Pending';
  const isCompleted = contract.status === 'Completed';

  const farmingLabel =
    contract.farmingType === 'greenhouse' ? 'Greenhouse' : 'Open-field';

  const farmerOrMatchingLabel =
    contract.farmerName?.trim() ||
    contract.farmerStatusText?.trim() ||
    'Matching farmers...';

  const deliveryLabel =
    contract.deliveryMonth?.trim() ||
    contract.dueDate.replace(/^Due\s+/i, '').trim() ||
    'TBD';

  const statusText = isPending
    ? 'Pending'
    : isCompleted
      ? '100% grown'
      : `${contract.progressPercentage}% grown`;

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onPress(contract)}
      style={[styles.card, isDark && styles.cardDark]}
      accessibilityRole="button"
      accessibilityLabel={`${contract.code} ${contract.cropName}`}
    >
      {/* Top Row: Circular Image + Metadata + Status Pill */}
      <View style={styles.topRow}>
        <View style={[styles.avatarRing, isDark && styles.avatarRingDark]}>
          <Image
            source={{ uri: contract.coverImageUrl }}
            style={styles.avatarImage}
            resizeMode="cover"
          />
        </View>

        <View style={styles.infoColumn}>
          <Text style={[styles.codeMeta, isDark && styles.codeMetaDark]} numberOfLines={1}>
            {contract.code} · {farmingLabel}
          </Text>

          <Text style={[styles.cropName, isDark && styles.cropNameDark]} numberOfLines={1}>
            {contract.cropName}
          </Text>

          <View style={styles.farmerRow}>
            <MaterialCommunityIcons
              name="account-cowboy-hat-outline"
              size={14}
              color={isDark ? '#92AB96' : '#5F7161'}
            />
            <Text
              style={[styles.farmerText, isDark && styles.farmerTextDark]}
              numberOfLines={1}
            >
              {farmerOrMatchingLabel}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusPill,
            isPending
              ? [styles.statusPillPending, isDark && styles.statusPillPendingDark]
              : [styles.statusPillActive, isDark && styles.statusPillActiveDark],
          ]}
        >
          <View
            style={[
              styles.statusDot,
              isPending ? styles.statusDotPending : styles.statusDotActive,
            ]}
          />
          <Text
            style={[
              styles.statusText,
              isPending
                ? [styles.statusTextPending, isDark && styles.statusTextPendingDark]
                : [styles.statusTextActive, isDark && styles.statusTextActiveDark],
            ]}
          >
            {statusText}
          </Text>
        </View>
      </View>

      {/* Bottom Row: Quantity & Delivery Boxes */}
      <View style={styles.metricsRow}>
        <View style={[styles.metricBox, isDark && styles.metricBoxDark]}>
          <View style={styles.metricLabelRow}>
            <MaterialCommunityIcons
              name="basket-outline"
              size={13}
              color={isDark ? '#8FA693' : '#768274'}
            />
            <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
              Quantity
            </Text>
          </View>
          <Text style={[styles.metricValue, isDark && styles.metricValueDark]}>
            {contract.quantityKg} kg
          </Text>
        </View>

        <View style={[styles.metricBox, isDark && styles.metricBoxDark]}>
          <View style={styles.metricLabelRow}>
            <MaterialCommunityIcons
              name="weather-sunny"
              size={13}
              color={isDark ? '#8FA693' : '#768274'}
            />
            <Text style={[styles.metricLabel, isDark && styles.metricLabelDark]}>
              Delivery
            </Text>
          </View>
          <Text style={[styles.metricValue, isDark && styles.metricValueDark]}>
            {deliveryLabel}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ECE7DD',
    shadowColor: '#1B3220',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#18271C',
    borderColor: '#263B2B',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2.5,
    borderColor: '#436647',
    padding: 2,
    backgroundColor: '#FFFFFF',
  },
  avatarRingDark: {
    borderColor: '#4ADE80',
    backgroundColor: '#18271C',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 26,
  },
  infoColumn: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  codeMeta: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6C7D6E',
    marginBottom: 2,
  },
  codeMetaDark: {
    color: '#93AB97',
  },
  cropName: {
    fontSize: 21,
    fontWeight: '700',
    color: '#152E1B',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    marginBottom: 3,
  },
  cropNameDark: {
    color: '#F0F5F1',
  },
  farmerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  farmerText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#5F7161',
    flexShrink: 1,
  },
  farmerTextDark: {
    color: '#98B39B',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
  },
  statusPillActive: {
    backgroundColor: '#EEF1EC',
  },
  statusPillActiveDark: {
    backgroundColor: '#213626',
  },
  statusPillPending: {
    backgroundColor: '#FBF0E6',
  },
  statusPillPendingDark: {
    backgroundColor: '#332418',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusDotActive: {
    backgroundColor: '#5B8052',
  },
  statusDotPending: {
    backgroundColor: '#E17B32',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusTextActive: {
    color: '#465F48',
  },
  statusTextActiveDark: {
    color: '#A7F3D0',
  },
  statusTextPending: {
    color: '#C75D18',
  },
  statusTextPendingDark: {
    color: '#FDBA74',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  metricBox: {
    flex: 1,
    backgroundColor: '#F4F0E6',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  metricBoxDark: {
    backgroundColor: '#122015',
    borderWidth: 0.5,
    borderColor: '#253929',
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#768274',
  },
  metricLabelDark: {
    color: '#8FA693',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '600',
    color: '#152E1B',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  },
  metricValueDark: {
    color: '#F0F5F1',
  },
});
