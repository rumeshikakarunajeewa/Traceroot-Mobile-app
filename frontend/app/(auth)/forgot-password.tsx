import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Image,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppButton } from '../../src/components/common/AppButton';
import { AppInput } from '../../src/components/common/AppInput';
import { colors, spacing, typography, radius } from '../../src/lib/theme';
import { authService } from '../../src/services/auth.service';
import { validateEmailSyntaxAndDomain } from '../../src/utils/emailValidation';
import { isValidNewPassword, PASSWORD_REQUIREMENTS } from '../../src/utils/passwordValidation';

type Step = 'email' | 'reset';

const RESEND_COOLDOWN_SECONDS = 60;
// Must match Supabase "Email OTP Expiration" (600 s) and supabase/templates/reset-password.html
const RESET_CODE_EXPIRY_MINUTES = 10;

export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [sentToEmail, setSentToEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeVerified, setCodeVerified] = useState(false);

  // True once the code is accepted: Supabase has signed the user in with a
  // recovery session. A code works only once, so later retries skip verifying.
  const codeVerifiedRef = useRef(false);
  const completedRef = useRef(false);

  // If the user leaves after verifying the code but before saving a new
  // password, end the recovery session so they are not left signed in.
  useEffect(() => {
    return () => {
      if (codeVerifiedRef.current && !completedRef.current) {
        void authService.endRecoverySession();
      }
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const clearFieldError = (field: string) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const sendCode = async (targetEmail: string) => {
    setIsLoading(true);
    setFormError(null);
    setInfo(null);
    const result = await authService.requestPasswordReset(targetEmail);
    setIsLoading(false);

    if (result.error || !result.email) {
      setFormError(result.error || 'Could not send the reset code. Please try again.');
      return false;
    }

    setSentToEmail(result.email);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    setInfo(
      `If an account exists for ${result.email}, we sent it a reset code. The code expires in ${RESET_CODE_EXPIRY_MINUTES} minutes.`
    );
    return true;
  };

  const handleSendCode = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setErrors({ email: 'Email address is required.' });
      return;
    }
    const check = validateEmailSyntaxAndDomain(trimmed);
    if (!check.valid) {
      setErrors({ email: check.error || 'Please enter a valid email address.' });
      return;
    }
    setErrors({});
    if (await sendCode(trimmed)) {
      setStep('reset');
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || isLoading) return;
    setCode('');
    await sendCode(sentToEmail);
  };

  const handleChangeEmail = () => {
    if (codeVerifiedRef.current) {
      codeVerifiedRef.current = false;
      setCodeVerified(false);
      void authService.endRecoverySession();
    }
    setStep('email');
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    setErrors({});
    setFormError(null);
    setInfo(null);
  };

  const validateResetForm = () => {
    const next: Record<string, string> = {};
    if (!codeVerifiedRef.current && !/^\d{6,8}$/.test(code.trim())) {
      next.code = 'Enter the code from the email.';
    }
    if (!isValidNewPassword(newPassword)) {
      next.newPassword = PASSWORD_REQUIREMENTS;
    }
    if (confirmPassword !== newPassword) {
      next.confirmPassword = 'Passwords do not match.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleResetPassword = async () => {
    if (!validateResetForm()) return;

    setIsLoading(true);
    setFormError(null);

    if (!codeVerifiedRef.current) {
      const verify = await authService.verifyResetCode(sentToEmail, code);
      if (verify.error) {
        setIsLoading(false);
        setFormError(verify.error);
        return;
      }
      codeVerifiedRef.current = true;
      setCodeVerified(true);
    }

    const update = await authService.updatePassword(newPassword);
    if (update.error) {
      setIsLoading(false);
      setFormError(update.error);
      return;
    }

    completedRef.current = true;
    await authService.endRecoverySession();
    setIsLoading(false);
    router.replace({ pathname: '/(auth)/login', params: { reset: 'success' } });
  };

  const handleBack = () => {
    if (step === 'reset') {
      handleChangeEmail();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(auth)/login');
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <Image
        source={require('../../assets/images/auth_sprouts.jpg')}
        style={styles.bgImage}
        resizeMode="cover"
      />
      <View style={styles.overlay} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity onPress={handleBack} style={styles.backBtn} hitSlop={12}>
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text.inverse} />
          </TouchableOpacity>

          <Text style={styles.title}>
            {step === 'email' ? 'Forgot password?' : 'Reset password'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'email'
              ? 'Enter your account email and we will send you a reset code.'
              : `Enter the code sent to ${sentToEmail} and choose a new password.`}
          </Text>

          {info && (
            <View style={styles.infoBanner}>
              <MaterialCommunityIcons name="email-check-outline" size={18} color={colors.button.accent} />
              <Text style={styles.infoBannerText}>{info}</Text>
            </View>
          )}

          {step === 'email' ? (
            <AppInput
              icon="email-outline"
              placeholder="Email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                clearFieldError('email');
              }}
              error={errors.email}
            />
          ) : (
            <>
              <AppInput
                icon="shield-key-outline"
                placeholder="Reset code"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={8}
                editable={!codeVerified}
                value={code}
                onChangeText={(text) => {
                  setCode(text.replace(/\D/g, ''));
                  clearFieldError('code');
                }}
                error={errors.code}
              />
              <AppInput
                icon="lock-outline"
                placeholder="New password"
                isPassword
                autoComplete="new-password"
                textContentType="newPassword"
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  clearFieldError('newPassword');
                }}
                error={errors.newPassword}
              />
              {!errors.newPassword && <Text style={styles.subtitle}>{PASSWORD_REQUIREMENTS}</Text>}
              <AppInput
                icon="lock-check-outline"
                placeholder="Confirm new password"
                isPassword
                autoComplete="new-password"
                textContentType="newPassword"
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  clearFieldError('confirmPassword');
                }}
                error={errors.confirmPassword}
              />

              <View style={styles.linkRow}>
                <TouchableOpacity onPress={handleResend} disabled={cooldown > 0 || isLoading}>
                  <Text style={[styles.linkText, cooldown > 0 && styles.linkTextDisabled]}>
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleChangeEmail} disabled={isLoading}>
                  <Text style={styles.linkText}>Change email</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {formError && (
            <View style={styles.errorBanner}>
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color="#FF6B6B" />
              <Text style={styles.errorBannerText}>{formError}</Text>
            </View>
          )}

          <AppButton
            title={step === 'email' ? 'SEND RESET CODE' : 'RESET PASSWORD'}
            variant="accent"
            loading={isLoading}
            onPress={step === 'email' ? handleSendCode : handleResetPassword}
            style={styles.primaryBtn}
          />

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Remembered it? </Text>
            <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
              <Text style={styles.footerLink}>Back to sign in</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  bgImage: { position: 'absolute', width: '100%', height: '100%' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: 60,
    paddingBottom: spacing.xxl,
  },
  backBtn: { alignSelf: 'flex-start', marginBottom: spacing.lg },
  title: {
    ...typography.heading,
    fontSize: 34,
    color: colors.text.inverse,
    marginBottom: 6,
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text.inverse,
    opacity: 0.9,
    marginBottom: spacing.xl,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(124, 217, 88, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(124, 217, 88, 0.5)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
    gap: 8,
  },
  infoBannerText: { color: colors.text.inverse, fontSize: 13, flex: 1 },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    marginTop: -4,
  },
  linkText: {
    color: colors.text.inverse,
    fontSize: 13,
    opacity: 0.9,
    textDecorationLine: 'underline',
  },
  linkTextDisabled: { opacity: 0.5, textDecorationLine: 'none' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.5)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
    gap: 8,
  },
  errorBannerText: { color: '#FF8080', fontSize: 13, fontWeight: '500', flex: 1 },
  primaryBtn: { marginTop: spacing.xs },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  footerText: { color: colors.text.inverse, fontSize: 14, opacity: 0.8 },
  footerLink: {
    color: colors.button.accent,
    fontSize: 14,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
