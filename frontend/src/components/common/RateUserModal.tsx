import { AppModal as Modal } from '@/components/ui/Popup';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';

interface RateUserModalProps {
  visible: boolean;
  targetName: string;
  targetRoleLabel?: string;
  initialRating?: number;
  initialReview?: string;
  isSubmitting?: boolean;
  isDark?: boolean;
  onClose: () => void;
  onSubmit: (rating: number, reviewText: string) => Promise<void> | void;
}

const STAR_LABELS = ['Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];

export const RateUserModal: React.FC<RateUserModalProps> = ({
  visible,
  targetName,
  targetRoleLabel = 'Partner',
  initialRating = 0,
  initialReview = '',
  isSubmitting = false,
  isDark = false,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      {visible ? (
        <RateUserModalContent
          targetName={targetName}
          targetRoleLabel={targetRoleLabel}
          initialRating={initialRating}
          initialReview={initialReview}
          isSubmitting={isSubmitting}
          isDark={isDark}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      ) : null}
    </Modal>
  );
};

const RateUserModalContent: React.FC<Omit<RateUserModalProps, 'visible'>> = ({
  targetName,
  targetRoleLabel = 'Partner',
  initialRating = 0,
  initialReview = '',
  isSubmitting = false,
  isDark = false,
  onClose,
  onSubmit,
}) => {
  const [selectedRating, setSelectedRating] = useState<number>(initialRating || 0);
  const [reviewText, setReviewText] = useState<string>(initialReview || '');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (selectedRating < 1 || selectedRating > 5) {
      setValidationError('Please tap a star from 1 to 5 to set your rating.');
      return;
    }
    setValidationError(null);
    await onSubmit(selectedRating, reviewText.trim());
  };

  return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={[styles.card, isDark && styles.cardDark]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.overline, isDark && styles.overlineDark]}>
                RATE {targetRoleLabel.toUpperCase()}
              </Text>
              <Text style={[styles.title, isDark && styles.titleDark]} numberOfLines={1}>
                {targetName}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              disabled={isSubmitting}
              style={[styles.closeBtn, isDark && styles.closeBtnDark]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color={isDark ? '#DCE8DF' : '#334B37'} />
            </TouchableOpacity>
          </View>

          {/* Star Selector */}
          <Text style={[styles.prompt, isDark && styles.promptDark]}>
            How was your experience working together?
          </Text>

          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = star <= selectedRating;
              return (
                <TouchableOpacity
                  key={star}
                  onPress={() => {
                    setSelectedRating(star);
                    if (validationError) setValidationError(null);
                  }}
                  activeOpacity={0.75}
                  style={styles.starBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Rate ${star} out of 5 stars`}
                >
                  <Ionicons
                    name={filled ? 'star' : 'star-outline'}
                    size={34}
                    color={filled ? '#F59E0B' : isDark ? '#546E58' : '#C7CEC8'}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.starCaption, isDark && styles.starCaptionDark]}>
            {selectedRating > 0
              ? `${selectedRating}.0 / 5 · ${STAR_LABELS[selectedRating - 1]}`
              : 'Tap a star to select a rating'}
          </Text>

          {validationError && <Text style={styles.errorText}>{validationError}</Text>}

          {/* Optional Review Input */}
          <TextInput
            value={reviewText}
            onChangeText={setReviewText}
            placeholder="Write an optional review about quality, timeliness, or communication..."
            placeholderTextColor={isDark ? '#6E8573' : '#94A396'}
            multiline
            numberOfLines={3}
            maxLength={400}
            style={[styles.textArea, isDark && styles.textAreaDark]}
          />

          {/* Actions */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={onClose}
              disabled={isSubmitting}
              style={[styles.cancelBtn, isDark && styles.cancelBtnDark]}
            >
              <Text style={[styles.cancelText, isDark && styles.cancelTextDark]}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleConfirm}
              disabled={isSubmitting}
              style={[styles.submitBtn, isSubmitting && { opacity: 0.7 }]}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>
                  {initialRating > 0 ? 'Update Rating' : 'Submit Rating'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 20, 12, 0.65)',
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 10,
  },
  cardDark: {
    backgroundColor: '#18271C',
    borderWidth: 1,
    borderColor: '#293E2E',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  overline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#537857',
    marginBottom: 2,
  },
  overlineDark: {
    color: '#8CD194',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#17301C',
  },
  titleDark: {
    color: '#F0F5F1',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnDark: {
    backgroundColor: '#25382A',
  },
  prompt: {
    fontSize: 13.5,
    color: '#4F6452',
    marginBottom: 14,
  },
  promptDark: {
    color: '#B5C9B8',
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  starBtn: {
    padding: 4,
  },
  starCaption: {
    textAlign: 'center',
    fontSize: 12.5,
    fontWeight: '600',
    color: '#395E3F',
    marginBottom: 14,
  },
  starCaptionDark: {
    color: '#8CD194',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 10,
  },
  textArea: {
    backgroundColor: '#F7F8F5',
    borderWidth: 1,
    borderColor: '#E2E7E1',
    borderRadius: 14,
    padding: 12,
    minHeight: 84,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: '#17301C',
    marginBottom: 16,
  },
  textAreaDark: {
    backgroundColor: '#101D13',
    borderColor: '#293E2E',
    color: '#F0F5F1',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#EEF2EE',
    alignItems: 'center',
  },
  cancelBtnDark: {
    backgroundColor: '#25382A',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#3E5542',
  },
  cancelTextDark: {
    color: '#DCE8DF',
  },
  submitBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#255D35',
    alignItems: 'center',
  },
  submitText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
