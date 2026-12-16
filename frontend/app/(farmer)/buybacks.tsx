import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../src/hooks/useAuth';
import { CancellationControl } from '../../src/components/buyback/CancellationControl';
import {
  cancellationService,
  CancellationRequest,
} from '../../src/services/cancellation.service';
import {
  BuybackProgram,
  BuybackProjectApplication,
  contractsService,
} from '../../src/services/contracts.service';
import { useDarkMode } from '../../src/store/uiStore';
const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

function BuybackProjects({ isDark, farmerId }: { isDark: boolean; farmerId: string }) {
  const [projects, setProjects] = useState<BuybackProgram[]>([]);
  const [applications, setApplications] = useState<BuybackProjectApplication[]>([]);
  const [cancellationRequests, setCancellationRequests] = useState<Record<string, CancellationRequest>>({});
  const [activeTab, setActiveTab] = useState<'applied' | 'available'>('available');
  const [selectedProject, setSelectedProject] = useState<BuybackProgram | null>(null);
  const [requestedQuantity, setRequestedQuantity] = useState('');
  const [applicationNotes, setApplicationNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [cancellingApplicationId, setCancellingApplicationId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const request = React.useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const [rows, farmerApplications] = await Promise.all([
        contractsService.getActiveBuybackProjects(),
        contractsService.getFarmerBuybackProjectApplications(farmerId),
      ]);
      const requests = await cancellationService.getLatestRequests(
        'application',
        farmerApplications.map((application) => application.id)
      );
      if (id !== request.current) return;
      setProjects(rows);
      setApplications(farmerApplications);
      setCancellationRequests(requests);
      setFailed(false);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [farmerId]);
  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { request.current++; };
  }, [refresh]));
  useEffect(() => {
    if (!farmerId) return;
    const reload = () => void refresh();
    const stopProjects = contractsService.subscribeToPrograms(farmerId, reload);
    const stopApplications = contractsService.subscribeToProjectApplications(farmerId, reload);
    const stopCancellations = cancellationService.subscribe(reload);
    return () => {
      stopProjects();
      stopApplications();
      stopCancellations();
    };
  }, [farmerId, refresh]);

  const cancelPendingApplication = (application: BuybackProjectApplication) => {
    Alert.alert(
      'Cancel project selection?',
      `Cancel your selection for ${application.cropName || 'this project'}?`,
      [
        { text: 'Keep project', style: 'cancel' },
        {
          text: 'Cancel selection',
          style: 'destructive',
          onPress: async () => {
            setCancellingApplicationId(application.id);
            try {
              const result = await contractsService.cancelFarmerBuybackProjectApplication(application.id);
              if (!result.success) {
                Alert.alert('Could not cancel project', result.error || 'Please try again.');
                return;
              }
              await refresh();
              Alert.alert('Project selection cancelled', 'Your project selection has been cancelled.');
            } catch (error) {
              console.warn('[FarmerBuybacks] Failed to cancel project application:', error);
              Alert.alert('Could not cancel project', 'Please try again.');
            } finally {
              setCancellingApplicationId(null);
            }
          },
        },
      ]
    );
  };

  const submitApplication = async () => {
    if (!selectedProject) return;
    const quantity = Number(requestedQuantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) {
      Alert.alert('Invalid quantity', 'Enter a requested quantity greater than zero and at most 100,000.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await contractsService.applyToBuybackProject({
        programId: selectedProject.id,
        farmerId,
        requestedQuantity: quantity,
        notes: applicationNotes,
      });
      const application = result.application;
      if (!result.success || !application) {
        Alert.alert('Application failed', result.error || 'Could not apply to this project.');
        return;
      }

      setApplications((current) => [
        {
          ...application,
          programCode: selectedProject.programCode,
          cropName: selectedProject.cropName,
          unit: selectedProject.unit,
          buybackPrice: selectedProject.buybackPrice,
          expectedVolumeKg: selectedProject.expectedVolumeKg,
          includedInputs: selectedProject.includedInputs,
          projectNotes: selectedProject.notes,
          projectStatus: selectedProject.status,
          supplierName: selectedProject.supplierName,
          supplierCompany: selectedProject.supplierCompany,
          supplierDistrict: selectedProject.supplierDistrict,
          supplierProvince: selectedProject.supplierProvince,
          supplierPhone: selectedProject.supplierPhone,
          supplierAvatar: selectedProject.supplierAvatar,
        },
        ...current,
      ]);
      setSelectedProject(null);
      setRequestedQuantity('');
      setApplicationNotes('');
      Alert.alert(
        'Project selected',
        'The supplier can now see your project selection and requested quantity.'
      );
    } catch (error) {
      console.warn('[FarmerBuybacks] Failed to apply to project:', error);
      Alert.alert('Application failed', 'Could not apply to this project. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const title = [styles.headerTitle, isDark && styles.headerTitleDark];
  const detail = [styles.headerSubtitle, isDark && styles.headerSubtitleDark];
  const appliedProgramIds = new Set(applications.map((application) => application.programId));
  const availableProjects = projects.filter((project) => !appliedProgramIds.has(project.id));
  const refreshError = failed && !loading ? (
    <TouchableOpacity accessibilityRole="button" onPress={refresh} style={styles.card}>
      <Text style={styles.filterText}>Could not load projects. Tap to retry.</Text>
    </TouchableOpacity>
  ) : undefined;
  return (
    <>
      <View style={styles.projectContent}>
        <View style={[styles.projectTabs, isDark && styles.projectTabsDark]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'available' }}
            onPress={() => setActiveTab('available')}
            style={[
              styles.projectTab,
              activeTab === 'available' && styles.projectTabActive,
              activeTab === 'available' && isDark && styles.projectTabActiveDark,
            ]}
          >
            <Text
              style={[
                styles.projectTabText,
                isDark && styles.projectTabTextDark,
                activeTab === 'available' &&
                  (isDark ? styles.projectTabTextActiveDark : styles.projectTabTextActive),
              ]}
            >
              Available Projects
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: activeTab === 'applied' }}
            onPress={() => setActiveTab('applied')}
            style={[
              styles.projectTab,
              activeTab === 'applied' && styles.projectTabActive,
              activeTab === 'applied' && isDark && styles.projectTabActiveDark,
            ]}
          >
            <Text
              style={[
                styles.projectTabText,
                isDark && styles.projectTabTextDark,
                activeTab === 'applied' &&
                  (isDark ? styles.projectTabTextActiveDark : styles.projectTabTextActive),
              ]}
            >
              Your Applied Projects
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'applied' ? (
          <FlatList
            data={applications}
            keyExtractor={(item) => item.id}
            refreshing={loading}
            onRefresh={refresh}
            contentContainerStyle={styles.projectList}
            ListHeaderComponent={refreshError}
            ListEmptyComponent={!loading && !failed ? (
              <View style={[styles.card, isDark && styles.cardDark]}>
                <Text style={title}>No applied projects yet</Text>
                <Text style={detail}>Projects you apply to will appear here.</Text>
              </View>
            ) : undefined}
            renderItem={({ item }) => (
              <View style={[styles.card, isDark && styles.cardDark, styles.projectCard]}>
                <View style={styles.projectSupplierRow}>
                  {item.supplierAvatar ? (
                    <Image source={{ uri: item.supplierAvatar }} style={styles.projectSupplierAvatar} />
                  ) : (
                    <View style={[styles.projectSupplierAvatar, styles.projectSupplierAvatarFallback]}>
                      <MaterialCommunityIcons name="storefront-outline" size={17} color="#255D35" />
                    </View>
                  )}
                  <View style={styles.projectSupplierInfo}>
                    <Text style={title}>{item.supplierCompany || item.supplierName || 'Supplier'}</Text>
                    <Text style={detail}>
                      {item.supplierName}
                      {item.supplierDistrict ? ` · ${item.supplierDistrict}` : ''}
                      {item.supplierProvince ? `, ${item.supplierProvince}` : ''}
                    </Text>
                    {item.supplierPhone ? <Text style={detail}>Contact · {item.supplierPhone}</Text> : null}
                  </View>
                </View>

                <Text style={styles.projectProgramCode}>
                  {item.programCode || 'Buyback project'}
                </Text>
                <Text style={title}>{item.cropName || 'Selected project'}</Text>
                {item.buybackPrice !== undefined && item.unit ? (
                  <Text style={[styles.projectPrice, isDark && styles.headerTitleDark]}>
                    LKR {item.buybackPrice.toLocaleString()}/{item.unit}
                  </Text>
                ) : null}
                {item.expectedVolumeKg ? (
                  <Text style={detail}>Project target · {item.expectedVolumeKg.toLocaleString()} kg</Text>
                ) : null}
                {item.includedInputs && item.includedInputs.length > 0 ? (
                  <Text style={detail}>Supplied inputs · {item.includedInputs.join(', ')}</Text>
                ) : null}
                {item.projectStatus ? (
                  <Text style={detail}>
                    Project status · {item.projectStatus === 'active' ? 'Active' : item.projectStatus === 'closed' ? 'Closed' : 'Draft'}
                  </Text>
                ) : null}
                <Text style={detail}>
                  Your requested quantity · {item.requestedQuantity.toLocaleString()} {item.unit || 'kg'}
                </Text>
                {item.projectNotes ? <Text style={detail}>Project details · {item.projectNotes}</Text> : null}
                {item.notes ? <Text style={detail}>Your note · {item.notes}</Text> : null}
                {item.status === 'pending' ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={cancellingApplicationId === item.id}
                    onPress={() => cancelPendingApplication(item)}
                    style={[styles.cancelProjectButton, cancellingApplicationId === item.id && styles.projectApplyButtonDisabled]}
                  >
                    {cancellingApplicationId === item.id ? (
                      <ActivityIndicator size="small" color="#B91C1C" />
                    ) : (
                      <Text style={styles.cancelProjectButtonText}>Cancel Project</Text>
                    )}
                  </TouchableOpacity>
                ) : item.status === 'agreement_sent' || cancellationRequests[item.id] ? (
                  <View>
                    {item.status === 'agreement_sent' ? (
                      <Text style={detail}>Accepted · cancelling requires admin approval.</Text>
                    ) : null}
                    <CancellationControl
                      targetType="application"
                      targetId={item.id}
                      targetLabel={item.cropName || 'buyback project'}
                      request={cancellationRequests[item.id]}
                      currentUserId={farmerId}
                      isDark={isDark}
                      onChanged={() => void refresh()}
                    />
                  </View>
                ) : (
                  <Text style={detail}>Project selection cancelled.</Text>
                )}
              </View>
            )}
          />
        ) : (
          <FlatList
            data={availableProjects}
            keyExtractor={(item) => item.id}
            refreshing={loading}
            onRefresh={refresh}
            contentContainerStyle={styles.projectList}
            ListHeaderComponent={refreshError}
            ListEmptyComponent={!loading && !failed ? (
              <View style={[styles.card, isDark && styles.cardDark]}>
                <Text style={title}>
                  {applications.length > 0 ? 'No other active projects' : 'No active projects'}
                </Text>
                <Text style={detail}>New supplier projects will appear here. Pull down to refresh.</Text>
              </View>
            ) : undefined}
            renderItem={({ item }) => {
              const remaining = Math.max(0, item.maxFarmers - item.reservedFarmers);
              return (
                <View style={[styles.card, isDark && styles.cardDark, styles.projectCard]}>
                  <View style={styles.projectSupplierRow}>
                    {item.supplierAvatar ? (
                      <Image source={{ uri: item.supplierAvatar }} style={styles.projectSupplierAvatar} />
                    ) : (
                      <View style={[styles.projectSupplierAvatar, styles.projectSupplierAvatarFallback]}>
                        <MaterialCommunityIcons name="storefront-outline" size={17} color="#255D35" />
                      </View>
                    )}
                    <View style={styles.projectSupplierInfo}>
                      <Text style={title}>{item.supplierCompany || item.supplierName}</Text>
                      <Text style={detail}>
                        {item.supplierName}
                        {item.supplierDistrict ? ` · ${item.supplierDistrict}` : ''}
                        {item.supplierProvince ? `, ${item.supplierProvince}` : ''}
                      </Text>
                      {item.supplierPhone ? <Text style={detail}>Contact · {item.supplierPhone}</Text> : null}
                    </View>
                  </View>

                  <Text style={styles.projectProgramCode}>{item.programCode}</Text>
                  <Text style={title}>{item.cropName}</Text>
                  <Text style={[styles.projectPrice, isDark && styles.headerTitleDark]}>
                    LKR {item.buybackPrice.toLocaleString()}/{item.unit}
                  </Text>
                  {item.expectedVolumeKg > 0 && (
                    <Text style={detail}>Project target · {item.expectedVolumeKg.toLocaleString()} kg</Text>
                  )}
                  {item.includedInputs.length > 0 && (
                    <Text style={detail}>Supplied inputs · {item.includedInputs.join(', ')}</Text>
                  )}
                  {!!item.notes && <Text style={detail}>{item.notes}</Text>}

                  <View style={styles.projectFooter}>
                    <Text style={detail}>
                      {remaining ? `${remaining} of ${item.maxFarmers} slots open` : 'Full'}
                    </Text>
                  </View>

                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={remaining === 0}
                    onPress={() => setSelectedProject(item)}
                    style={[styles.projectApplyButton, remaining === 0 && styles.projectApplyButtonDisabled]}
                  >
                    <Text style={styles.projectApplyButtonText}>
                      {remaining > 0 ? 'Apply to Project' : 'Project Full'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        )}
      </View>

      <Modal
        visible={selectedProject !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isSubmitting) setSelectedProject(null);
        }}
      >
        <View style={styles.projectModalOverlay}>
          <View style={[styles.projectModalCard, isDark && styles.cardDark]}>
            <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
              Apply to {selectedProject?.cropName}
            </Text>
            <Text style={detail}>
              {selectedProject?.supplierCompany || selectedProject?.supplierName} · Project price
              {' '}LKR {selectedProject?.buybackPrice}/{selectedProject?.unit}
            </Text>
            <TextInput
              value={requestedQuantity}
              onChangeText={setRequestedQuantity}
              placeholder={`Your requested quantity (${selectedProject?.unit || 'kg'})`}
              placeholderTextColor={isDark ? '#9AB19D' : '#718676'}
              keyboardType="decimal-pad"
              editable={!isSubmitting}
              style={[styles.projectInput, isDark && styles.projectInputDark]}
            />
            <TextInput
              value={applicationNotes}
              onChangeText={setApplicationNotes}
              placeholder="Message to supplier (optional)"
              placeholderTextColor={isDark ? '#9AB19D' : '#718676'}
              multiline
              maxLength={400}
              editable={!isSubmitting}
              style={[styles.projectInput, styles.projectNotesInput, isDark && styles.projectInputDark]}
            />
            <View style={styles.projectModalActions}>
              <TouchableOpacity
                disabled={isSubmitting}
                onPress={() => setSelectedProject(null)}
                style={[styles.projectModalButton, styles.projectModalCancel]}
              >
                <Text style={styles.projectModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isSubmitting}
                onPress={() => void submitApplication()}
                style={[styles.projectModalButton, styles.projectApplyButton]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.projectApplyButtonText}>Send Application</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

export default function FarmerBuybacksScreen() {
  const [isDark] = useDarkMode();
  const { farmerId } = useAuth();
  return (
    <SafeAreaView
      style={[styles.safeArea, isDark && styles.safeAreaDark]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header */}
      <View style={[styles.header, isDark && styles.headerDark]}>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(farmer)')}
          style={[styles.backButton, isDark && styles.backButtonDark]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={20} color={isDark ? '#E8F5E9' : '#1C3723'} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
            Buyback projects
          </Text>
          <Text style={[styles.headerSubtitle, isDark && styles.headerSubtitleDark]}>
            Active supplier projects
          </Text>
        </View>
      </View>
      {farmerId && farmerId !== 'farmer-1' ? (
        <BuybackProjects isDark={isDark} farmerId={farmerId} />
      ) : (
        <Text style={[styles.headerSubtitle, isDark && styles.headerSubtitleDark]}>
          Sign in as a farmer to view buyback projects.
        </Text>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  projectContent: { flex: 1 },
  projectTabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#EAEFEA',
  },
  projectTabsDark: { backgroundColor: '#17261B' },
  projectTab: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 11,
  },
  projectTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#162A19',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 1,
  },
  projectTabActiveDark: { backgroundColor: '#294331' },
  projectTabText: { color: '#667569', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  projectTabTextDark: { color: '#9CB3A0' },
  projectTabTextActive: { color: '#1C3723' },
  projectTabTextActiveDark: { color: '#E8F5E9' },
  projectList: { padding: 16, paddingBottom: 100 },
  projectCard: { gap: 8 },
  projectPrice: { fontWeight: '700', color: '#21623D', fontSize: 16 },
  projectFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  projectSupplierRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  projectSupplierInfo: { flex: 1, gap: 2 },
  projectSupplierAvatar: { width: 42, height: 42, borderRadius: 21 },
  projectSupplierAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F0E9',
  },
  projectProgramCode: { fontSize: 11, fontWeight: '700', color: '#708474' },
  projectApplyButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#1E462C',
  },
  cancelProjectButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FFF5F5',
  },
  cancelProjectButtonText: { color: '#B91C1C', fontSize: 13, fontWeight: '700' },
  projectApplyButtonDisabled: { opacity: 0.55 },
  projectApplyButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  projectModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  projectModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    gap: 12,
  },
  projectInput: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE4DD',
    color: '#1E3524',
    backgroundColor: '#FFFFFF',
  },
  projectInputDark: {
    color: '#E8F5E9',
    backgroundColor: '#18271C',
    borderColor: '#334A37',
  },
  projectNotesInput: { minHeight: 82, textAlignVertical: 'top' },
  projectModalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  projectModalButton: { flex: 1 },
  projectModalCancel: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#F0F2EF',
  },
  projectModalCancelText: { color: '#415746', fontWeight: '700' },
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F2EB',
  },
  safeAreaDark: {
    backgroundColor: '#0E1710',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0DCD0',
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
    fontSize: 18,
    fontWeight: '700',
    color: '#1C3723',
    fontFamily: SERIF_FONT,
  },
  headerTitleDark: {
    color: '#E8F5E9',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#667569',
    marginTop: 1,
  },
  headerSubtitleDark: {
    color: '#9CB3A0',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#465848',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EAE5D9',
    shadowColor: '#162A19',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#17261B',
    borderColor: '#253B2A',
  },
});
