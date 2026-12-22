import { validateProfileInputs } from '@/utils/profileValidation';
import { AppAlert as Alert } from '@/components/ui/popupQueue';
import { AppModal as Modal } from '@/components/ui/Popup';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  getCurrentGpsLocation,
  formatCoordinates,
} from '../../services/location.service';

export interface FarmerProfileEditData {
  full_name: string;
  farm_name?: string;
  farm_size_acres?: string;
  phone?: string;
  email?: string;
  district?: string;
  province?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  bio?: string;
  avatar_url?: string;
}

interface FarmerEditProfileModalProps {
  visible: boolean;
  profile: FarmerProfileEditData;
  isDark?: boolean;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (
    updatedProfile: Partial<FarmerProfileEditData>,
    localAvatarUri?: string,
    avatarBase64?: string
  ) => void;
}

export const FarmerEditProfileModal: React.FC<FarmerEditProfileModalProps> = ({
  visible,
  profile,
  isDark = false,
  isSaving = false,
  onClose,
  onSave,
}) => {
  const [fullName, setFullName] = useState(profile.full_name?.trim() || '');
  const [farmName, setFarmName] = useState(profile.farm_name?.trim() || '');
  const [farmSize, setFarmSize] = useState(profile.farm_size_acres?.toString() || '');
  const [phone, setPhone] = useState(profile.phone?.trim() || '');
  const [email, setEmail] = useState(profile.email?.trim() || '');
  const [district, setDistrict] = useState(profile.district?.trim() || '');
  const [province, setProvince] = useState(profile.province?.trim() || '');
  const [address, setAddress] = useState(profile.address?.trim() || '');
  const [bio, setBio] = useState(profile.bio?.trim() || '');
  const [latitude, setLatitude] = useState<number | null>(profile.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(profile.longitude ?? null);
  const [localAvatarUri, setLocalAvatarUri] = useState<string | undefined>(undefined);
  const [avatarBase64, setAvatarBase64] = useState<string | undefined>(undefined);
  const [gpsLoading, setGpsLoading] = useState(false);

  const handlePickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Media library access is needed to change photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
        base64: true,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setLocalAvatarUri(res.assets[0].uri);
        setAvatarBase64(res.assets[0].base64 || undefined);
      }
    } catch {
      Alert.alert('Error', 'Could not pick profile photo.');
    }
  };

  const handleUseGps = async () => {
    try {
      setGpsLoading(true);
      const loc = await getCurrentGpsLocation();
      if (loc) {
        setLatitude(loc.latitude ?? null);
        setLongitude(loc.longitude ?? null);
        if (loc.district) setDistrict(loc.district);
        if (loc.province) setProvince(loc.province);
        if (loc.address && !address) setAddress(loc.address);
      }
    } catch {
      Alert.alert('Location Error', 'Could not retrieve current GPS location.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSave = () => {
    const validationError = validateProfileInputs({
      fullName, farmName, farmSize, phone, email, district, province, address, bio,
    }, 'fullName');
    if (validationError) {
      Alert.alert('Check profile details', validationError);
      return;
    }

    onSave(
      {
        full_name: fullName.trim(),
        farm_name: farmName.trim(),
        farm_size_acres: farmSize.trim(),
        phone: phone.trim(),
        email: email.trim(),
        district: district.trim(),
        province: province.trim(),
        address: address.trim(),
        latitude,
        longitude,
        bio: bio.trim(),
      },
      localAvatarUri,
      avatarBase64
    );
  };

  const avatarSource = localAvatarUri || profile.avatar_url;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheet, isDark && styles.sheetDark]}>
          <View style={styles.header}>
            <Text style={[styles.title, isDark && styles.titleDark]}>Edit Farmer Profile</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <MaterialCommunityIcons
                name="close"
                size={20}
                color={isDark ? '#E5EDE6' : '#1E3523'}
              />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Avatar */}
            <View style={styles.avatarSection}>
              <TouchableOpacity onPress={handlePickAvatar} style={styles.avatarWrapper}>
                {avatarSource ? (
                  <Image source={{ uri: avatarSource }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <MaterialCommunityIcons name="account" size={44} color="#6E8272" />
                  </View>
                )}
                <View style={styles.cameraBadge}>
                  <MaterialCommunityIcons name="camera" size={14} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={handlePickAvatar}>
                <Text style={styles.changePhotoText}>Change Profile Photo</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.label, isDark && styles.labelDark]}>
              Full Name <Text style={{ color: '#D92D20' }}>*</Text>
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Enter full name"
              placeholderTextColor="#8B9A8E"
            />

            <Text style={[styles.label, isDark && styles.labelDark]}>Farm Name</Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={farmName}
              onChangeText={setFarmName}
              placeholder="e.g. Green Valley Organic Farm"
              placeholderTextColor="#8B9A8E"
            />

            <Text style={[styles.label, isDark && styles.labelDark]}>Farm Size (Acres)</Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={farmSize}
              onChangeText={setFarmSize}
              placeholder="e.g. 5"
              keyboardType="numeric"
              placeholderTextColor="#8B9A8E"
            />

            <Text style={[styles.label, isDark && styles.labelDark]}>Contact Phone</Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 0761766993"
              keyboardType="phone-pad"
              placeholderTextColor="#8B9A8E"
            />

            <Text style={[styles.label, isDark && styles.labelDark]}>Email</Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={email}
              onChangeText={setEmail}
              placeholder="farmer@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor="#8B9A8E"
            />

            {/* Location & GPS */}
            <View style={styles.gpsHeaderRow}>
              <Text style={[styles.label, isDark && styles.labelDark, { marginTop: 0 }]}>
                Real Location & GPS
              </Text>
              <TouchableOpacity
                onPress={handleUseGps}
                style={styles.gpsBtn}
                disabled={gpsLoading}
              >
                {gpsLoading ? (
                  <ActivityIndicator size="small" color="#1E3523" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="crosshairs-gps" size={14} color="#1E3523" />
                    <Text style={styles.gpsBtnText}>Use Current GPS</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.rowTwo}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={[styles.subLabel, isDark && styles.labelDark]}>District</Text>
                <TextInput
                  style={[styles.input, isDark && styles.inputDark]}
                  value={district}
                  onChangeText={setDistrict}
                  placeholder="District"
                  placeholderTextColor="#8B9A8E"
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={[styles.subLabel, isDark && styles.labelDark]}>Province</Text>
                <TextInput
                  style={[styles.input, isDark && styles.inputDark]}
                  value={province}
                  onChangeText={setProvince}
                  placeholder="Province"
                  placeholderTextColor="#8B9A8E"
                />
              </View>
            </View>

            <Text style={[styles.label, isDark && styles.labelDark]}>Farm Address</Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={address}
              onChangeText={setAddress}
              placeholder="Village, District, Province"
              placeholderTextColor="#8B9A8E"
            />

            {latitude !== null && longitude !== null ? (
              <View style={[styles.gpsCard, isDark && styles.inputDark]}>
                <View style={styles.gpsIconBox}>
                  <MaterialCommunityIcons name="map-marker" size={20} color="#F97316" />
                </View>
                <View style={{ marginLeft: 12 }}>
                  <Text style={styles.gpsCoordLabel}>GPS Coordinates:</Text>
                  <Text style={[styles.gpsCoordVal, isDark && { color: '#FFFFFF' }]}>
                    {formatCoordinates(latitude, longitude)}
                  </Text>
                </View>
              </View>
            ) : null}

            <Text style={[styles.label, isDark && styles.labelDark]}>Farmer Bio</Text>
            <TextInput
              style={[styles.input, styles.textArea, isDark && styles.inputDark]}
              value={bio}
              onChangeText={setBio}
              placeholder="Brief summary of your organic farming practices..."
              placeholderTextColor="#8B9A8E"
              multiline
              numberOfLines={3}
            />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity onPress={onClose} style={styles.cancelBtn} disabled={isSaving}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSave} style={styles.saveBtn} disabled={isSaving}>
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#F5F2EB',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
  },
  sheetDark: { backgroundColor: '#121E15' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 19, fontWeight: '700', color: '#18311B' },
  titleDark: { color: '#F5F2EB' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E8E3D7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { paddingBottom: 16 },
  avatarSection: { alignItems: 'center', marginVertical: 10 },
  avatarWrapper: { position: 'relative' },
  avatarImg: { width: 84, height: 84, borderRadius: 42 },
  avatarPlaceholder: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#E3EAE1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#2A5C37',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#F5F2EB',
  },
  changePhotoText: { marginTop: 8, fontSize: 13, fontWeight: '600', color: '#2A5C37' },
  label: { fontSize: 13, fontWeight: '600', color: '#1E3523', marginTop: 14, marginBottom: 6 },
  labelDark: { color: '#D3DED5' },
  subLabel: { fontSize: 12, fontWeight: '600', color: '#475467', marginBottom: 4 },
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#18311B',
    borderWidth: 1,
    borderColor: '#E6E1D5',
  },
  inputDark: { backgroundColor: '#1B2B1F', borderColor: '#2B3F30', color: '#FFFFFF' },
  textArea: { minHeight: 84, textAlignVertical: 'top' },
  gpsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E5EFE7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 5,
  },
  gpsBtnText: { fontSize: 12, fontWeight: '600', color: '#1E3523' },
  rowTwo: { flexDirection: 'row' },
  gpsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E6E1D5',
  },
  gpsIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#163820',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gpsCoordLabel: { fontSize: 11, color: '#667085' },
  gpsCoordVal: { fontSize: 13, fontWeight: '700', color: '#18311B', marginTop: 2 },
  footer: { flexDirection: 'row', gap: 12, paddingTop: 12 },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#E8E3D7',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '700', color: '#1E3523' },
  saveBtn: {
    flex: 1.5,
    backgroundColor: '#163820',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
