import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ImageBackground,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useDarkMode } from '@/store/uiStore';
import { AdminTabBar } from '@/components/admin/AdminTabBar';

type AboutDetailItem = {
  label: string;
  value: string;
  iconLibrary: 'feather' | 'mci';
  iconName: string;
};

const ABOUT_DETAILS: AboutDetailItem[] = [
  {
    label: 'Phone',
    value: '+94 11 555 0192',
    iconLibrary: 'feather',
    iconName: 'phone',
  },
  {
    label: 'Email',
    value: 'dilani@traceroot.lk',
    iconLibrary: 'feather',
    iconName: 'mail',
  },
  {
    label: 'Team',
    value: 'Trust & Verification',
    iconLibrary: 'feather',
    iconName: 'users',
  },
  {
    label: 'Staff ID',
    value: 'ADM-007',
    iconLibrary: 'mci',
    iconName: 'shield-check-outline',
  },
];

/**
 * Admin Profile Screen
 * UI-only design preview featuring Dilani Fernando (sample persona).
 * Adheres strictly to the design reference:
 * - Circular back button with safe fallback to Admin Overview
 * - "Your account" label with leaf icon & "My Profile" serif heading
 * - Dark green "Edit" pill button triggering local design preview alert
 * - Prominent "Design preview — sample data" badge
 * - Profile summary card with farm produce background, dark green gradient
 * - Initials "DF" squircle avatar with white border and orange check badge
 * - "Platform Admin" pill, "Dilani Fernando", "Colombo HQ · Super admin"
 * - Mission quote and translucent frosted 3-column statistics panel
 * - Bottom navigation clearance with active Profile tab
 */
export default function AdminProfileScreen() {
  const [isDark] = useDarkMode();
  const insets = useSafeAreaInsets();
  const [activeSectionTab, setActiveSectionTab] =
    React.useState<'About' | 'Activity' | 'Permissions'>('About');

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(admin)' as any);
    }
  };

  const handleEdit = () => {
    Alert.alert(
      'Design preview',
      'Design preview: profile editing is not connected yet.'
    );
  };

  return (
    <SafeAreaView
      style={[styles.container, isDark && styles.containerDark]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 120 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header */}
        <View style={styles.headerRow}>
          {/* Circular Back Button */}
          <TouchableOpacity
            style={[styles.backButton, isDark && styles.backButtonDark]}
            activeOpacity={0.7}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back to previous screen or Admin Overview"
          >
            <Feather
              name="chevron-left"
              size={24}
              color={isDark ? '#E2EFE5' : '#183821'}
            />
          </TouchableOpacity>

          {/* Title Block */}
          <View style={styles.titleBlock}>
            <View style={styles.eyebrowRow}>
              <Text style={[styles.eyebrowText, isDark && styles.eyebrowTextDark]}>
                Your account
              </Text>
              <MaterialCommunityIcons
                name="leaf"
                size={14}
                color={isDark ? '#78B285' : '#4C7A53'}
                style={styles.leafIcon}
              />
            </View>
            <Text style={[styles.headingText, isDark && styles.headingTextDark]}>
              My Profile
            </Text>
          </View>

          {/* Edit Button */}
          <TouchableOpacity
            style={styles.editButton}
            activeOpacity={0.8}
            onPress={handleEdit}
            accessibilityRole="button"
            accessibilityLabel="Edit profile (design preview)"
          >
            <MaterialCommunityIcons
              name="file-document-edit-outline"
              size={15}
              color="#FFFFFF"
              style={styles.editIcon}
            />
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
        </View>

        {/* Design Preview Notice Banner */}
        <View style={[styles.previewBadge, isDark && styles.previewBadgeDark]}>
          <Feather
            name="info"
            size={12}
            color={isDark ? '#A3C6AB' : '#3E6646'}
            style={styles.previewIcon}
          />
          <Text style={[styles.previewBadgeText, isDark && styles.previewBadgeTextDark]}>
            Design preview — sample data
          </Text>
        </View>

        {/* Profile Summary Hero Card */}
        <View style={styles.heroCardContainer}>
          <ImageBackground
            source={require('@/assets/images/farm_card_bg.jpg')}
            style={styles.heroCardBackground}
            imageStyle={styles.heroCardImage}
          >
            <LinearGradient
              colors={['rgba(15, 38, 20, 0.45)', 'rgba(12, 30, 16, 0.88)']}
              style={styles.heroGradient}
            >
              {/* Top Persona Row: Avatar + Details */}
              <View style={styles.personaRow}>
                {/* Squircle Avatar with Initials & Check Badge */}
                <View style={styles.avatarWrapper}>
                  <View style={styles.avatarSquircle}>
                    <Text style={styles.avatarInitials}>DF</Text>
                  </View>
                  {/* Small Orange Check Badge */}
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={12} color="#FFFFFF" />
                  </View>
                </View>

                {/* Identity & Role Information */}
                <View style={styles.identityContainer}>
                  {/* "Platform Admin" Pill Badge */}
                  <View style={styles.platformBadge}>
                    <Feather name="shield" size={11} color="#2D5339" />
                    <Text style={styles.platformBadgeText}>Platform Admin</Text>
                  </View>

                  {/* Name */}
                  <Text
                    style={styles.personaName}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Dilani Fernando
                  </Text>

                  {/* Location & Role */}
                  <View style={styles.locationRow}>
                    <Feather name="map-pin" size={12} color="#D1E3D3" />
                    <Text
                      style={styles.locationText}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Colombo HQ · Super admin
                    </Text>
                  </View>
                </View>
              </View>

              {/* Description / Mission Quote */}
              <Text style={styles.missionQuote}>
                Keeping TraceRoot honest — verifying farmers, auditing locked
                records and resolving disputes across the network.
              </Text>

              {/* Translucent Statistics Panel */}
              <View style={styles.statsPanel}>
                {/* Stat 1: Users */}
                <View style={styles.statColumn}>
                  <Feather name="users" size={14} color="#A3C6AB" />
                  <Text style={styles.statValue}>1.2k</Text>
                  <Text style={styles.statLabel}>Users</Text>
                </View>

                {/* Divider */}
                <View style={styles.statDivider} />

                {/* Stat 2: Verified */}
                <View style={styles.statColumn}>
                  <Feather name="shield" size={14} color="#A3C6AB" />
                  <Text style={styles.statValue}>318</Text>
                  <Text style={styles.statLabel}>Verified</Text>
                </View>

                {/* Divider */}
                <View style={styles.statDivider} />

                {/* Stat 3: Open Flags */}
                <View style={styles.statColumn}>
                  <Feather name="bell" size={14} color="#A3C6AB" />
                  <Text style={styles.statValue}>7</Text>
                  <Text style={styles.statLabel}>Open flags</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        {/* Trust Score Card */}
        <View style={[styles.trustCard, isDark && styles.trustCardDark]}>
          {/* Circular Score Indicator */}
          <View style={[styles.scoreCircle, isDark && styles.scoreCircleDark]}>
            <Text style={[styles.scoreNumber, isDark && styles.scoreNumberDark]}>
              100
            </Text>
          </View>

          {/* Details Column */}
          <View style={styles.trustInfoCol}>
            <Text style={styles.trustCategoryLabel}>Trust score</Text>
            <Text style={[styles.trustHeading, isDark && styles.trustHeadingDark]}>
              Exemplary
            </Text>
            <Text
              style={[
                styles.trustSubtitle,
                isDark && styles.trustSubtitleDark,
              ]}
              numberOfLines={2}
            >
              Sample: Two-factor authentication enabled
            </Text>
          </View>
        </View>

        {/* Profile Section Tabs */}
        <View style={styles.sectionTabsRow}>
          {(['About', 'Activity', 'Permissions'] as const).map((tab) => {
            const isActive = activeSectionTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.sectionTabPill,
                  isActive
                    ? styles.sectionTabPillActive
                    : [styles.sectionTabPillInactive, isDark && styles.sectionTabPillInactiveDark],
                ]}
                activeOpacity={0.8}
                onPress={() => setActiveSectionTab(tab)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`${tab} tab`}
              >
                <Text
                  style={[
                    styles.sectionTabText,
                    isActive
                      ? styles.sectionTabTextActive
                      : [styles.sectionTabTextInactive, isDark && styles.sectionTabTextInactiveDark],
                  ]}
                >
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Section Content */}
        {activeSectionTab === 'About' ? (
          <>
            {/* About Details Card */}
            <View style={[styles.contactCard, isDark && styles.contactCardDark]}>
              {ABOUT_DETAILS.map((item, index) => (
                <React.Fragment key={item.label}>
                  {index > 0 && (
                    <View
                      style={[
                        styles.contactDivider,
                        isDark && styles.contactDividerDark,
                      ]}
                    />
                  )}
                  <View style={styles.contactRow}>
                    <View
                      style={[
                        styles.contactIconCircle,
                        isDark && styles.contactIconCircleDark,
                      ]}
                    >
                      {item.iconLibrary === 'feather' ? (
                        <Feather
                          name={item.iconName as React.ComponentProps<typeof Feather>['name']}
                          size={16}
                          color={isDark ? '#78B285' : '#3A6843'}
                        />
                      ) : (
                        <MaterialCommunityIcons
                          name={
                            item.iconName as React.ComponentProps<
                              typeof MaterialCommunityIcons
                            >['name']
                          }
                          size={17}
                          color={isDark ? '#78B285' : '#3A6843'}
                        />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.contactLabel,
                        isDark && styles.contactLabelDark,
                      ]}
                    >
                      {item.label}
                    </Text>
                    <Text
                      style={[
                        styles.contactValue,
                        isDark && styles.contactValueDark,
                      ]}
                      numberOfLines={2}
                      selectable={false}
                    >
                      {item.value}
                    </Text>
                  </View>
                </React.Fragment>
              ))}
            </View>

            {/* Location Card */}
            <View style={[styles.locationCard, isDark && styles.locationCardDark]}>
              {/* Decorative Right Concentric Ring & Dot */}
              <View style={styles.locationGraphic} pointerEvents="none">
                <View style={styles.locationRing}>
                  <View style={styles.locationDot} />
                </View>
              </View>

              <View style={styles.locationContent}>
                <View style={styles.locationEyebrowRow}>
                  <Feather name="map-pin" size={12} color="#B5CEBA" />
                  <Text style={styles.locationEyebrowText}>Location</Text>
                </View>
                <Text style={styles.locationTitle}>Colombo HQ</Text>
                <Text style={styles.locationSubtitle}>
                  Western Province, Sri Lanka
                </Text>
                <Text style={styles.locationCoords}>
                  6.9271° N, 79.8612° E
                </Text>
              </View>
            </View>
          </>
        ) : (
          /* Unavailable Preview State for Activity & Permissions */
          <View
            style={[
              styles.unavailablePreviewCard,
              isDark && styles.unavailablePreviewCardDark,
            ]}
          >
            <Feather
              name={activeSectionTab === 'Activity' ? 'activity' : 'shield'}
              size={24}
              color={isDark ? '#78B285' : '#4C7A53'}
              style={styles.unavailableIcon}
            />
            <Text
              style={[
                styles.unavailableText,
                isDark && styles.unavailableTextDark,
              ]}
            >
              This section is not available in the design preview.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Floating Bottom Navigation Tab Bar */}
      <AdminTabBar activeTab="profile" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F6F0',
  },
  containerDark: {
    backgroundColor: '#0D1A10',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },

  /* Header */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  backButtonDark: {
    backgroundColor: '#1A2E20',
    borderColor: '#2D4834',
    borderWidth: 1,
    shadowOpacity: 0.25,
  },
  titleBlock: {
    flex: 1,
    marginHorizontal: 12,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  eyebrowText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4C7A53',
    letterSpacing: 0.2,
  },
  eyebrowTextDark: {
    color: '#78B285',
  },
  leafIcon: {
    marginLeft: 4,
  },
  headingText: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#183821',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  headingTextDark: {
    color: '#EAF3EC',
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E3E2B',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  editIcon: {
    marginRight: 6,
  },
  editButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },

  /* Preview Notice Banner */
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#E7EFE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#CFDEC0',
  },
  previewBadgeDark: {
    backgroundColor: '#193320',
    borderColor: '#284E33',
  },
  previewIcon: {
    marginRight: 5,
  },
  previewBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3E6646',
  },
  previewBadgeTextDark: {
    color: '#A3C6AB',
  },

  /* Profile Summary Hero Card */
  heroCardContainer: {
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
    backgroundColor: '#183821',
  },
  heroCardBackground: {
    width: '100%',
  },
  heroCardImage: {
    borderRadius: 24,
    resizeMode: 'cover',
  },
  heroGradient: {
    padding: 18,
    borderRadius: 24,
  },

  /* Top Persona Row */
  personaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 14,
  },
  avatarSquircle: {
    width: 74,
    height: 74,
    borderRadius: 22,
    backgroundColor: '#284E33',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },
  avatarInitials: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  checkBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E57338',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Identity Info */
  identityContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 12,
    gap: 4,
    marginBottom: 4,
  },
  platformBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2D5339',
  },
  personaName: {
    fontSize: 22,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#D1E3D3',
    flexShrink: 1,
  },

  /* Mission Quote */
  missionQuote: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#D9E8DC',
    marginBottom: 16,
    fontWeight: '400',
  },

  /* Frosted Statistics Panel */
  statsPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  statColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#FFFFFF',
    marginTop: 2,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#A3C6AB',
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },

  /* Trust Score Card */
  trustCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginTop: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EAEFE9',
  },
  trustCardDark: {
    backgroundColor: '#142517',
    borderColor: '#243C29',
    shadowOpacity: 0.25,
  },
  scoreCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3.5,
    borderColor: '#3A6843',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  scoreCircleDark: {
    borderColor: '#5B9367',
  },
  scoreNumber: {
    fontSize: 19,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#183821',
  },
  scoreNumberDark: {
    color: '#EAF3EC',
  },
  trustInfoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  trustCategoryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#C86228',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  trustHeading: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#183821',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  trustHeadingDark: {
    color: '#EAF3EC',
  },
  trustSubtitle: {
    fontSize: 12,
    color: '#657E6B',
    lineHeight: 16,
  },
  trustSubtitleDark: {
    color: '#8CAE93',
  },

  /* Profile Section Tabs */
  sectionTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
    marginBottom: 12,
  },
  sectionTabPill: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTabPillActive: {
    backgroundColor: '#3E6646',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTabPillInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE7DD',
  },
  sectionTabPillInactiveDark: {
    backgroundColor: '#162A1B',
    borderColor: '#28462F',
  },
  sectionTabText: {
    fontSize: 13,
  },
  sectionTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sectionTabTextInactive: {
    color: '#47684E',
    fontWeight: '600',
  },
  sectionTabTextInactiveDark: {
    color: '#A0BEA7',
  },

  /* About Contact Card */
  contactCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EAEFE9',
  },
  contactCardDark: {
    backgroundColor: '#142517',
    borderColor: '#243C29',
    shadowOpacity: 0.25,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  contactIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E4EFE5',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  contactIconCircleDark: {
    backgroundColor: '#1F3825',
  },
  contactLabel: {
    fontSize: 13,
    color: '#657E6B',
    fontWeight: '500',
    marginRight: 12,
  },
  contactLabelDark: {
    color: '#8CAE93',
  },
  contactValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13.5,
    fontWeight: '600',
    color: '#183821',
  },
  contactValueDark: {
    color: '#EAF3EC',
  },
  contactDivider: {
    height: 1,
    backgroundColor: '#EEF3EE',
    marginVertical: 10,
  },
  contactDividerDark: {
    backgroundColor: '#203926',
  },

  /* Location Card */
  locationCard: {
    backgroundColor: '#1B3923',
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 18,
    marginTop: 14,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 4,
  },
  locationCardDark: {
    backgroundColor: '#142B1A',
    borderWidth: 1,
    borderColor: '#24422B',
  },
  locationGraphic: {
    position: 'absolute',
    right: -12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 16,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#B56B2D',
  },
  locationContent: {
    paddingRight: 76,
    zIndex: 1,
  },
  locationEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationEyebrowText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#B5CEBA',
  },
  locationTitle: {
    fontSize: 22,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    marginTop: 6,
    marginBottom: 2,
  },
  locationSubtitle: {
    fontSize: 13,
    fontWeight: '400',
    color: '#C7DBC9',
    marginBottom: 12,
  },
  locationCoords: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#9FB9A4',
  },

  /* Unavailable Preview State for Activity & Permissions */
  unavailablePreviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EAEFE9',
  },
  unavailablePreviewCardDark: {
    backgroundColor: '#142517',
    borderColor: '#243C29',
    shadowOpacity: 0.25,
  },
  unavailableIcon: {
    marginBottom: 10,
    opacity: 0.8,
  },
  unavailableText: {
    fontSize: 13,
    color: '#657E6B',
    textAlign: 'center',
    lineHeight: 18,
    fontWeight: '500',
  },
  unavailableTextDark: {
    color: '#8CAE93',
  },
});
