import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import {
  UserProfile,
  UserRole,
  FarmerProfileDetails,
  BuyerProfileDetails,
  SupplierProfileDetails,
} from '../types/auth.types';
<<<<<<< HEAD
import {
  isAdminIdentifier,
  getAdminProfile,
} from '../constants/adminConfig';
=======
import { ADMIN_CONFIG, isAdminIdentifier } from '../constants/adminConfig';
>>>>>>> origin/main
import { validateRealEmail } from '../utils/emailValidation';
import { isValidNewPassword, PASSWORD_REQUIREMENTS } from '../utils/passwordValidation';

// Complete any pending browser auth sessions on startup
WebBrowser.maybeCompleteAuthSession();

/** Storage key of the old local-only admin session; now only ever cleared. */
const LEGACY_ADMIN_SESSION_KEY = '@traceroot_admin_session';

let authStateUpdater: ((updates: any) => void) | null = null;
let activeCallbackPromise: Promise<AuthResponse> | null = null;
let lastProcessedCallback: {
  userId: string;
  timestamp: number;
  result: AuthResponse;
} | null = null;

export function registerAuthStateUpdater(updater: (updates: any) => void) {
  authStateUpdater = updater;
}

export function getAuthRedirectUri(): string {
  // 1. Web browser environment
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/auth/callback`;
    }
    return 'http://localhost:8081/auth/callback';
  }

  // 2. Mobile Expo Go environment (runs inside Expo Go client app)
  // In Expo Go, custom schemes like traceroot:// do not work because Expo Go
  // only registers intent filters for exp://.
  const isExpoGo =
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Boolean(
      Constants.expoConfig?.hostUri &&
      Constants.executionEnvironment !== ExecutionEnvironment.Standalone
    );

  if (isExpoGo && Constants.expoConfig?.hostUri) {
    return `exp://${Constants.expoConfig.hostUri}/--/auth/callback`;
  }

  if (isExpoGo) {
    return Linking.createURL('auth/callback', { scheme: 'exp' });
  }

  // 3. Standalone / Development Build (native Android/iOS)
  return 'traceroot://auth/callback';
}

export function parseAuthUrl(url: string): {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  error?: string;
  errorDescription?: string;
} {
  try {
    const params: Record<string, string> = {};
    const queryIndex = url.indexOf('?');
    const hashIndex = url.indexOf('#');

    let queryString = '';
    let hashString = '';

    if (queryIndex !== -1) {
      queryString =
        hashIndex !== -1 && hashIndex > queryIndex
          ? url.substring(queryIndex + 1, hashIndex)
          : url.substring(queryIndex + 1);
    }

    if (hashIndex !== -1) {
      hashString = url.substring(hashIndex + 1);
    }

    if (queryString) {
      const qParams = new URLSearchParams(queryString);
      for (const [key, val] of qParams.entries()) {
        params[key] = val;
      }
    }

    if (hashString) {
      const hParams = new URLSearchParams(hashString);
      for (const [key, val] of hParams.entries()) {
        params[key] = val;
      }
    }

    return {
      code: params.code,
      accessToken: params.access_token,
      refreshToken: params.refresh_token,
      error: params.error,
      errorDescription: params.error_description || params.error,
    };
  } catch (err) {
    console.warn('[parseAuthUrl] Error parsing URL:', err);
    return {};
  }
}

export interface SignUpParams {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  phone?: string;
}

export interface SignInParams {
  email: string;
  password: string;
  selectedRole?: UserRole;
}

export interface AuthResponse {
  user: any;
  profile: UserProfile | null;
  session: any | null;
  token: string | null;
  roleMismatch?: boolean;
  actualRole?: UserRole;
  error: string | null;
}

class AuthService {
  /**
   * Clear any partial or invalid session when rejecting a login/callback.
   */
  private async clearInvalidAuthSession(): Promise<void> {
    await supabase.auth.signOut().catch(() => {});
    await AsyncStorage.removeItem('@traceroot_pending_google_role').catch(() => {});
    lastProcessedCallback = null;
    authStateUpdater?.({
      user: null,
      profile: null,
      session: null,
      token: null,
      isLoading: false,
    });
  }

  /**
   * Check whether an email already belongs to a registered account and return its fixed role.
   */
  async checkEmailRegistration(email: string): Promise<{
    exists: boolean;
    userId?: string | null;
    role?: UserRole | null;
    roleLocked?: boolean;
  }> {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return { exists: false };

    try {
      const { data, error } = await supabase.rpc('check_email_registration', {
        p_email: normalized,
      });

      if (!error && data && typeof data === 'object') {
        return {
          exists: Boolean(data.exists),
          userId: data.user_id || null,
          role: (data.role as UserRole) || null,
          roleLocked: Boolean(data.role_locked),
        };
      }
    } catch {
      // Fall back to direct profile lookup if RPC is not yet deployed
    }

    try {
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id, role, role_locked')
        .ilike('email', normalized)
        .maybeSingle();

      if (existingProfile) {
        return {
          exists: true,
          userId: existingProfile.id,
          role: (existingProfile.role as UserRole) || null,
          roleLocked: existingProfile.role_locked !== false,
        };
      }
    } catch {
      // Ignore query errors
    }

    return { exists: false };
  }

  /**
   * Sign in with email and password, verify credentials with Bcrypt,
   * extract the user's role, and return signed JWT access token.
   */
  async signIn({ email, password, selectedRole }: SignInParams): Promise<AuthResponse> {
    try {
<<<<<<< HEAD
=======
      // 1. Administrator sign-in. The admin is a real Supabase account
      //    (profiles.role = 'admin', see migration 040), so admin screens get a
      //    genuine session and the admin-only database functions accept it.
      //    The "admin" username is accepted as a shortcut for the admin email.
      if (isAdminIdentifier(email)) {
        // Clear any session left by the old local-only admin login.
        await AsyncStorage.removeItem(LEGACY_ADMIN_SESSION_KEY).catch(() => {});

        const { data, error } = await supabase.auth.signInWithPassword({
          email: ADMIN_CONFIG.email,
          password,
        });

        if (error || !data.user || !data.session) {
          const lower = (error?.message || '').toLowerCase();
          return {
            user: null,
            profile: null,
            session: null,
            token: null,
            error: lower.includes('invalid login credentials')
              ? 'Incorrect admin password, or the admin account has not been created in Supabase yet ' +
                '(Authentication → Users → Add user, then run migration 040).'
              : lower.includes('email not confirmed')
                ? 'The admin account email is not confirmed. Confirm it in Supabase (Authentication → Users).'
                : error?.message || 'Admin sign-in failed.',
          };
        }

        const adminProfile = await this.getProfile(data.user.id);
        if (adminProfile?.role !== 'admin') {
          await supabase.auth.signOut();
          return {
            user: null,
            profile: null,
            session: null,
            token: null,
            error:
              'This account is not marked as an administrator. Run migration 040 in Supabase to grant the admin role.',
          };
        }

        return {
          user: data.user,
          profile: adminProfile,
          session: data.session,
          token: data.session.access_token,
          roleMismatch: false,
          actualRole: 'admin',
          error: null,
        };
      }

>>>>>>> origin/main
      const emailValidation = await validateRealEmail(email);
      if (!emailValidation.valid) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: emailValidation.error || 'Please enter a valid real email address.',
        };
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailValidation.normalizedEmail,
        password,
      });

      if (error) {
        let friendlyMessage = error.message;
        const lower = error.message.toLowerCase();

        if (lower.includes('invalid login credentials')) {
          friendlyMessage = 'Incorrect email or password. Please verify your credentials.';
        } else if (lower.includes('email not confirmed')) {
          friendlyMessage =
            'Email not confirmed. Please confirm your email or disable "Confirm email" in Supabase settings.';
        } else if (lower.includes('rate limit')) {
          friendlyMessage =
            'Email rate limit exceeded. Please disable "Confirm email" in Supabase Dashboard (Authentication -> Providers -> Email).';
        } else if (lower.includes('network') || lower.includes('fetch')) {
          friendlyMessage = 'Unable to connect to Supabase. Please check your network connection.';
        }

        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: friendlyMessage,
        };
      }

      if (!data.user) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: 'User account not found.',
        };
      }

      // Fetch user profile from public.profiles
      let profile = await this.getProfile(data.user.id);

      // Self-healing fallback: If trigger hasn't fired or profile row was missing,
      // recover the profile from the user's metadata or existing sub-profiles
      if (!profile) {
        const existingSubRole = await this.detectUserAccountRole(data.user.id);
        const metaRole =
          (data.user.user_metadata?.role as UserRole) || existingSubRole || selectedRole || 'farmer';
        const metaName = data.user.user_metadata?.full_name || 'TraceRoot User';
        profile = {
          id: data.user.id,
          email: data.user.email || email.trim(),
          full_name: metaName,
          role: metaRole,
          role_locked: true,
          phone: data.user.user_metadata?.phone || null,
          is_verified: false,
        };

        // Write the recovered profile back to public.profiles
        await supabase.from('profiles').upsert(profile);
      }

      const actualRole = profile.role;

      // Enforce strict role matching (allow admins to sign in from any role tab)
      if (selectedRole && actualRole !== 'admin' && actualRole !== selectedRole) {
        await supabase.auth.signOut();

        const readableActual = actualRole.charAt(0).toUpperCase() + actualRole.slice(1);
        const readableSelected = selectedRole.charAt(0).toUpperCase() + selectedRole.slice(1);

        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          roleMismatch: true,
          actualRole,
          error: `This account is permanently registered as a ${readableActual}, not a ${readableSelected}. Account roles cannot be changed after creation. Please select "${readableActual}" above to sign in.`,
        };
      }

      authStateUpdater?.({
        user: data.user,
        profile,
        session: data.session,
        token: data.session?.access_token || null,
        isLoading: false,
      });

      return {
        user: data.user,
        profile,
        session: data.session,
        token: data.session?.access_token || null,
        roleMismatch: false,
        actualRole,
        error: null,
      };
    } catch (err: any) {
      return {
        user: null,
        profile: null,
        session: null,
        token: null,
        error: err.message || 'An unexpected error occurred during sign in.',
      };
    }
  }

  /**
   * Sign up a new user with bcrypt password hashing and JWT issuance
   */
  async signUp({
    email,
    password,
    fullName,
    role,
    phone,
  }: SignUpParams): Promise<AuthResponse> {
    if (!isValidNewPassword(password)) {
      return { user: null, profile: null, session: null, token: null, error: PASSWORD_REQUIREMENTS };
    }
    try {
      const emailValidation = await validateRealEmail(email);
      if (!emailValidation.valid) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: emailValidation.error || 'Please enter a valid real email address.',
        };
      }

      const normalizedEmail = emailValidation.normalizedEmail;
      if (isAdminIdentifier(normalizedEmail)) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: 'This email address is reserved and cannot be used to register.',
        };
      }

      // 1. Pre-check: Block duplicate registration across roles for the same email
      const existing = await this.checkEmailRegistration(normalizedEmail);
      if (existing.exists) {
        const actualRole = existing.role || undefined;
        const readableRole = actualRole
          ? actualRole.charAt(0).toUpperCase() + actualRole.slice(1)
          : null;
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          roleMismatch: Boolean(actualRole && actualRole !== role),
          actualRole,
          error: readableRole
            ? actualRole !== role
              ? `This email is already registered as a ${readableRole}. You cannot create another role account with the same email. Please sign in as "${readableRole}".`
              : `An account with this email already exists as a ${readableRole}. Please sign in instead.`
            : 'An account with this email already exists. Please sign in with your registered role.',
        };
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: fullName,
            role,
            phone: phone || null,
          },
        },
      });

      if (error) {
        let friendlyMessage = error.message;
        const lower = error.message.toLowerCase();
        if (lower.includes('rate limit')) {
          friendlyMessage =
            'Email rate limit exceeded. Please disable "Confirm email" in Supabase Dashboard (Authentication -> Providers -> Email) to allow instant testing.';
        } else if (lower.includes('already registered') || lower.includes('already exists')) {
          friendlyMessage =
            'This email is already registered. Each email can only hold one fixed role account — please sign in instead.';
        }
        return { user: null, profile: null, session: null, token: null, error: friendlyMessage };
      }

      if (!data.user) {
        return { user: null, profile: null, session: null, token: null, error: 'Failed to create user account' };
      }

      // Guard against duplicate signup on an already-registered email (Supabase obfuscated empty identities)
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error:
            'An account with this email already exists. Account roles are fixed at creation — please sign in with your registered role.',
        };
      }

      // Fallback manual profile upsert in case trigger is pending
      const newProfile: UserProfile = {
        id: data.user.id,
        email: normalizedEmail,
        full_name: fullName,
        role,
        role_locked: true,
        phone: phone || null,
        is_verified: false,
      };

      const { error: profileError } = await supabase
        .from('profiles')
        .upsert(newProfile);

      if (profileError) {
        const lowerProf = profileError.message.toLowerCase();
        if (lowerProf.includes('duplicate') || lowerProf.includes('unique') || lowerProf.includes('already')) {
          await this.clearInvalidAuthSession();
          return {
            user: null,
            profile: null,
            session: null,
            token: null,
            error: 'An account with this email already exists under a fixed role. Please sign in instead.',
          };
        }
        console.warn('Profile creation error (trigger may handle it):', profileError.message);
      }

      // Also ensure connected role-based profile row is initialized
      await this.ensureSubProfileRow(data.user.id, role, fullName);

      return {
        user: data.user,
        profile: newProfile,
        session: data.session,
        token: data.session?.access_token || null,
        error: null,
      };
    } catch (err: any) {
      return {
        user: null,
        profile: null,
        session: null,
        token: null,
        error: err.message || 'An unexpected error occurred during sign up',
      };
    }
  }

  /**
   * Save extra details for farmer registration
   */
  async saveFarmerProfile(
    userId: string,
    details: FarmerProfileDetails
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      // 1. Upsert into farmer_profiles
      const { error: farmerErr } = await supabase.from('farmer_profiles').upsert({
        id: userId,
        farming_type: details.farming_type,
        farm_name: details.farm_name,
        farm_location: details.farm_location,
        farm_lat: details.farm_lat,
        farm_lng: details.farm_lng,
        nic_number: details.nic_number,
        total_acreage: details.total_acreage || 1.0,
        primary_crops: details.primary_crops || [],
        description: details.description,
        updated_at: new Date().toISOString(),
      });

      if (farmerErr) {
        console.error('[AuthService] Error saving farmer_profiles:', farmerErr.message);
        return { success: false, error: farmerErr.message };
      }

      // 2. Sync farm_name and phone to base profiles table
      const profileUpdates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (details.farm_name) profileUpdates.farm_name = details.farm_name;
      if (details.phone) profileUpdates.phone = details.phone;

      await supabase
        .from('profiles')
        .update(profileUpdates)
        .eq('id', userId);

      return { success: true, error: null };
    } catch (err: any) {
      console.error('[AuthService] Exception in saveFarmerProfile:', err);
      return { success: false, error: err.message || 'Failed to save farmer profile' };
    }
  }

  /**
   * Save extra details for buyer registration
   */
  async saveBuyerProfile(
    userId: string,
    details: BuyerProfileDetails
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      const payload: Record<string, any> = {
        id: userId,
        buyer_type: details.buyer_type,
        company_name: details.company_name,
        address: details.address,
        br_number: details.br_number,
      };

      if (details.buyer_name !== undefined && details.buyer_name.trim() !== '') {
        payload.buyer_name = details.buyer_name.trim();
      }

      const { error } = await supabase.from('buyer_profiles').upsert(payload);

      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true, error: null };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to save buyer profile' };
    }
  }

  /**
   * Save extra details for supplier registration
   */
  async saveSupplierProfile(
    userId: string,
    details: SupplierProfileDetails
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      const payload: Record<string, any> = {
        id: userId,
        company_name: details.company_name,
        address: details.address,
        br_number: details.br_number,
        description: details.description,
      };

      if (details.supplier_name !== undefined && details.supplier_name.trim() !== '') {
        payload.supplier_name = details.supplier_name.trim();
      }

      const { error } = await supabase.from('supplier_profiles').upsert(payload);

      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true, error: null };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to save supplier profile' };
    }
  }

  /**
   * Get user profile by ID from public.profiles
   */
  async getProfile(userId: string): Promise<UserProfile | null> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return data as UserProfile;
    } catch {
      return null;
    }
  }

  /**
   * Ensure the matching role-specific sub-profile row exists (without modifying role).
   */
  private async ensureSubProfileRow(userId: string, role: UserRole, fullName: string): Promise<void> {
    try {
      if (role === 'farmer') {
        await supabase.from('farmer_profiles').upsert({
          id: userId,
          farming_type: 'open_field',
          farmer_name: fullName,
        });
      } else if (role === 'buyer') {
        await supabase.from('buyer_profiles').upsert({
          id: userId,
          buyer_type: 'supermarket',
          buyer_name: fullName,
          company_name: '',
        });
      } else if (role === 'supplier') {
        await supabase.from('supplier_profiles').upsert({
          id: userId,
          supplier_name: fullName,
          company_name: '',
        });
      }
    } catch (roleErr) {
      console.warn('Role profile initialization error:', roleErr);
    }
  }

  /**
   * Intelligently inspect the database to determine an existing user account's authentic role.
   * Checks public.profiles (when locked), farmer_profiles, supplier_profiles, and buyer_profiles.
   */
  async detectUserAccountRole(userId: string): Promise<UserRole | null> {
    try {
      // 1. Query public.profiles
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, role_locked')
        .eq('id', userId)
        .maybeSingle();

      if (profile?.role === 'admin') return 'admin';
      if (profile?.role_locked === true && profile?.role) {
        return profile.role as UserRole;
      }

      // 2. Check if user has an established farmer profile
      const { data: farmer } = await supabase
        .from('farmer_profiles')
        .select('id, farm_name, farming_type')
        .eq('id', userId)
        .maybeSingle();

      if (farmer && (farmer.farm_name || farmer.farming_type)) {
        return 'farmer';
      }

      // 3. Check if user has an established supplier profile
      const { data: supplier } = await supabase
        .from('supplier_profiles')
        .select('id, supplier_name, company_name')
        .eq('id', userId)
        .maybeSingle();

      if (supplier && (supplier.company_name || supplier.supplier_name)) {
        return 'supplier';
      }

      // 4. Check if user has an established buyer profile
      const { data: buyer } = await supabase
        .from('buyer_profiles')
        .select('id, company_name, buyer_name')
        .eq('id', userId)
        .maybeSingle();

      if (buyer && (buyer.company_name || buyer.buyer_name)) {
        return 'buyer';
      }

      // 5. Fallback for legacy profiles without role_locked === false
      if (profile?.role_locked !== false && profile?.role) {
        return profile.role as UserRole;
      }

      return null;
    } catch (err) {
      console.warn('[detectUserAccountRole] error:', err);
      return null;
    }
  }

  /**
   * Sign out current user
   */
  async signOut(): Promise<{ error: string | null }> {
    try {
      await AsyncStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
      await AsyncStorage.removeItem('@traceroot_pending_google_role').catch(() => {});
      await AsyncStorage.multiRemove([
        '@traceroot_records_v1',
        '@traceroot_fields_v1',
        '@traceroot_custom_activities_v1',
        '@traceroot_activity_applicabilities_v1',
        '@traceroot_stage_applicabilities_v1',
        '@traceroot_farmer_profile_v1',
        '@traceroot_farmer_settings_v1',
        '@traceroot_supplier_profile_v1',
      ]).catch(() => {});
      lastProcessedCallback = null;
      const { error } = await supabase.auth.signOut();
      if (error) return { error: error.message };
      return { error: null };
    } catch (err: any) {
      return { error: err.message || 'Failed to sign out' };
    }
  }

  /**
   * Get current active session
   */
  async getSession() {
    // The old local-only admin login stored a fake session here; it cannot
    // authorize database calls, so drop it and rely on the real Supabase session.
    await AsyncStorage.removeItem(LEGACY_ADMIN_SESSION_KEY).catch(() => {});

    const { data } = await supabase.auth.getSession();
    return data.session;
  }

  /**
   * Get the current user's signed JWT access token
   */
  async getAccessToken(): Promise<string | null> {
    const session = await this.getSession();
    return session?.access_token || null;
  }

  /**
   * Decode the JWT token payload (for inspection of claims, exp, sub, role)
   */
  decodeJwt(token: string): Record<string, any> | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      // Base64Url decode payload
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  }

  /**
   * Sign in / Sign up with Google OAuth via Supabase and Expo WebBrowser with PKCE
   */
  async signInWithGoogle(params?: { selectedRole?: UserRole }): Promise<AuthResponse> {
    try {
      // Clear previous callback cache so new login starts clean
      lastProcessedCallback = null;

      const selectedRole = params?.selectedRole || 'buyer';
      // Persist the confirmed role to storage so it survives external browser redirect
      await AsyncStorage.setItem('@traceroot_pending_google_role', selectedRole).catch(() => {});

      const redirectTo = getAuthRedirectUri();
      console.log('🔗 [AuthService] Google OAuth redirectTo:', redirectTo, '| confirmedRole:', selectedRole);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: Platform.OS !== 'web',
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: error.message || 'Failed to initiate Google sign in.',
        };
      }

      if (Platform.OS === 'web') {
        // On web, browser redirect is handled automatically
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: null,
        };
      }

      const authUrl = data?.url;
      if (!authUrl) {
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: 'No authorization URL received from Google auth provider.',
        };
      }

      const res = await WebBrowser.openAuthSessionAsync(authUrl, redirectTo);

      if (res.type !== 'success' || !res.url) {
        // Fallback: Check if session was already established (e.g. Android Custom Tabs dismissed on deep link)
        const activeSession = await this.getSession();
        if (activeSession?.user) {
          return await this.handleAuthCallbackUrl('', selectedRole);
        }

        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error:
            res.type === 'cancel' || res.type === 'dismiss'
              ? 'Sign in was cancelled.'
              : 'Authentication did not complete.',
        };
      }

      // Handle the deep link callback
      return await this.handleAuthCallbackUrl(res.url, selectedRole);
    } catch (err: any) {
      console.error('[AuthService] signInWithGoogle error:', err);
      return {
        user: null,
        profile: null,
        session: null,
        token: null,
        error: err.message || 'An unexpected error occurred during Google sign in.',
      };
    }
  }

  /**
   * Handle the redirect callback URL containing the auth code or tokens
   */
  async handleAuthCallbackUrl(
    callbackUrl: string,
    selectedRole?: UserRole
  ): Promise<AuthResponse> {
    // 1. Mutex lock: if a callback handler is already running, await it to prevent duplicate execution
    if (activeCallbackPromise) {
      return await activeCallbackPromise;
    }

    // 2. Cache check: if callback was processed within the last 4 seconds, return the cached result
    if (
      lastProcessedCallback &&
      Date.now() - lastProcessedCallback.timestamp < 4000 &&
      lastProcessedCallback.result.session
    ) {
      console.log('🔗 [AuthService] Returning recently processed callback result');
      return lastProcessedCallback.result;
    }

    activeCallbackPromise = (async (): Promise<AuthResponse> => {
      try {
        // Read pending role from parameter or storage
        let confirmedRole: UserRole | null = selectedRole || null;
        if (!confirmedRole) {
          try {
            const storedRole = await AsyncStorage.getItem('@traceroot_pending_google_role');
            if (storedRole === 'farmer' || storedRole === 'buyer' || storedRole === 'supplier') {
              confirmedRole = storedRole as UserRole;
            }
          } catch (storageErr) {
            console.warn('[AuthService] Could not read pending role from storage:', storageErr);
          }
        }

        console.log('🔗 [AuthService] handleAuthCallbackUrl confirmedRole:', confirmedRole);

        const parsed = parseAuthUrl(callbackUrl);

        if (parsed.errorDescription || parsed.error) {
          return {
            user: null,
            profile: null,
            session: null,
            token: null,
            error: parsed.errorDescription || parsed.error || 'Authentication error from provider.',
          };
        }

        let session = null;
        let user = null;

        // 1. Try PKCE code exchange if code is present
        if (parsed.code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(parsed.code);
          if (!error && data?.session) {
            session = data.session;
            user = data.user;
          } else if (error) {
            console.warn('[AuthService] exchangeCodeForSession failed, checking fallback:', error.message);
          }
        }

        // 2. Try Implicit flow (access_token & refresh_token from hash fragment)
        if (!session && parsed.accessToken && parsed.refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: parsed.accessToken,
            refresh_token: parsed.refreshToken,
          });
          if (!error && data?.session) {
            session = data.session;
            user = data.user;
          } else if (error) {
            console.warn('[AuthService] setSession failed, checking fallback:', error.message);
          }
        }

        // 3. Fallback: check if session is already active in Supabase client
        if (!session) {
          const currentSession = await this.getSession();
          if (currentSession?.user) {
            session = currentSession;
            user = currentSession.user;
          }
        }

        if (!session || !user) {
          return {
            user: null,
            profile: null,
            session: null,
            token: null,
            error: 'No valid authentication session or tokens found in callback.',
          };
        }

        // 3b. Cross-provider duplicate email guard:
        // If this email already belongs to a different user_id with a fixed role,
        // reject creating a duplicate account under another role.
        if (user.email) {
          const emailCheck = await this.checkEmailRegistration(user.email);
          if (emailCheck.exists && emailCheck.userId && emailCheck.userId !== user.id) {
            await this.clearInvalidAuthSession();
            const existingRole = emailCheck.role || undefined;
            const readableExisting = existingRole
              ? existingRole.charAt(0).toUpperCase() + existingRole.slice(1)
              : null;
            return {
              user: null,
              profile: null,
              session: null,
              token: null,
              roleMismatch: Boolean(confirmedRole && existingRole && confirmedRole !== existingRole),
              actualRole: existingRole,
              error: readableExisting
                ? `This email is already registered as a ${readableExisting}. You cannot create another role account with the same email. Please sign in with your ${readableExisting} account.`
                : 'This email is already registered under another account. Please sign in with your original account.',
            };
          }
        }

        // 4. Enforce immutable initial user role:
        // - If this Google user already has a fixed/locked account role, NEVER change it.
        //   Reject login if the user selected a different role in the modal.
        // - Only if this is a brand-new unlocked Google user, finalize & lock their chosen initial role once.
        let profile = await this.getProfile(user.id);
        const subProfileRole = await this.detectUserAccountRole(user.id);
        const rawMetaRole = user.user_metadata?.role;
        const metadataRole: UserRole | null =
          rawMetaRole === 'farmer' ||
          rawMetaRole === 'buyer' ||
          rawMetaRole === 'supplier' ||
          rawMetaRole === 'admin'
            ? (rawMetaRole as UserRole)
            : null;

        const createdAtMs = user.created_at ? new Date(user.created_at).getTime() : 0;
        const isVeryFreshGoogleUser =
          createdAtMs > 0 && Date.now() - createdAtMs < 45000 && !metadataRole && !subProfileRole;

        let fixedRole: UserRole | null = null;
        if (profile?.role_locked === true) {
          fixedRole = profile.role;
        } else if (profile && profile.role_locked === false) {
          fixedRole = metadataRole || subProfileRole || null;
        } else if (profile) {
          // Legacy schema fallback when role_locked column is not yet present
          if (!isVeryFreshGoogleUser) {
            fixedRole = subProfileRole || metadataRole || profile.role;
          } else if (metadataRole || subProfileRole) {
            fixedRole = metadataRole || subProfileRole;
          }
        } else if (metadataRole || subProfileRole) {
          fixedRole = metadataRole || subProfileRole;
        }

        const googleName =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.email?.split('@')[0] ||
          'TraceRoot User';
        const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture || null;

        let effectiveRole: UserRole;

        if (fixedRole) {
          // Existing account: enforce fixed role, never overwrite!
          if (confirmedRole && confirmedRole !== fixedRole) {
            await this.clearInvalidAuthSession();

            const readableFixed = fixedRole.charAt(0).toUpperCase() + fixedRole.slice(1);
            const readableSelected = confirmedRole.charAt(0).toUpperCase() + confirmedRole.slice(1);
            return {
              user: null,
              profile: null,
              session: null,
              token: null,
              roleMismatch: true,
              actualRole: fixedRole,
              error: `This Google account is permanently registered as a ${readableFixed}, not a ${readableSelected}. Account roles cannot be changed after creation. Please select "${readableFixed}" to sign in.`,
            };
          }

          effectiveRole = fixedRole;
          if (!profile) {
            profile = {
              id: user.id,
              email: user.email || '',
              full_name: googleName,
              role: effectiveRole,
              role_locked: true,
              avatar_url: avatarUrl,
              is_verified: true,
            };
            await supabase.from('profiles').upsert(profile);
          } else if (avatarUrl && !profile.avatar_url) {
            await supabase
              .from('profiles')
              .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
              .eq('id', user.id);
            profile.avatar_url = avatarUrl;
          }
          await this.ensureSubProfileRow(user.id, effectiveRole, profile.full_name || googleName);
        } else {
          // Brand-new account: commit & permanently lock initial role once
          effectiveRole = confirmedRole || 'buyer';
          let finalizedOk = false;

          try {
            const { data: rpcRes, error: rpcErr } = await supabase.rpc('finalize_initial_user_role', {
              p_role: effectiveRole,
            });

            if (!rpcErr && rpcRes) {
              if (rpcRes.success) {
                finalizedOk = true;
                profile = await this.getProfile(user.id);
              } else if (rpcRes.duplicate_email) {
                await this.clearInvalidAuthSession();
                const dupRole = (rpcRes.role as UserRole) || undefined;
                const readableDup = dupRole
                  ? dupRole.charAt(0).toUpperCase() + dupRole.slice(1)
                  : null;
                return {
                  user: null,
                  profile: null,
                  session: null,
                  token: null,
                  roleMismatch: Boolean(confirmedRole && dupRole && confirmedRole !== dupRole),
                  actualRole: dupRole,
                  error: readableDup
                    ? `This email is already registered as a ${readableDup}. You cannot create another role account with the same email.`
                    : rpcRes.error || 'This email is already registered under another role.',
                };
              } else if (rpcRes.locked && rpcRes.role) {
                // Race condition or already locked server-side
                const lockedRole = rpcRes.role as UserRole;
                if (confirmedRole && confirmedRole !== lockedRole) {
                  await this.clearInvalidAuthSession();

                  const readableFixed = lockedRole.charAt(0).toUpperCase() + lockedRole.slice(1);
                  const readableSelected =
                    confirmedRole.charAt(0).toUpperCase() + confirmedRole.slice(1);
                  return {
                    user: null,
                    profile: null,
                    session: null,
                    token: null,
                    roleMismatch: true,
                    actualRole: lockedRole,
                    error: `This Google account is permanently registered as a ${readableFixed}, not a ${readableSelected}. Account roles cannot be changed after creation.`,
                  };
                }
                effectiveRole = lockedRole;
                finalizedOk = true;
                profile = await this.getProfile(user.id);
              }
            }
          } catch (rpcException) {
            console.warn('[AuthService] finalize_initial_user_role fallback:', rpcException);
          }

          if (!finalizedOk) {
            if (!profile) {
              profile = {
                id: user.id,
                email: user.email || '',
                full_name: googleName,
                role: effectiveRole,
                role_locked: true,
                avatar_url: avatarUrl,
                is_verified: true,
              };
              const { error: insertErr } = await supabase.from('profiles').upsert(profile);
              if (insertErr) {
                console.warn('[AuthService] Profile upsert error in Google callback:', insertErr.message);
              }
            } else {
              await supabase
                .from('profiles')
                .update({
                  role: effectiveRole,
                  role_locked: true,
                  updated_at: new Date().toISOString(),
                  ...(avatarUrl && !profile.avatar_url ? { avatar_url: avatarUrl } : {}),
                })
                .eq('id', user.id);
              profile.role = effectiveRole;
              profile.role_locked = true;
            }
            await this.ensureSubProfileRow(user.id, effectiveRole, profile?.full_name || googleName);
          }

          // Sync Supabase Auth User metadata once at initial lock
          try {
            await supabase.auth.updateUser({
              data: {
                role: effectiveRole,
                full_name: profile?.full_name || googleName,
              },
            });
          } catch (metaErr) {
            console.warn('[AuthService] updateUser metadata sync error:', metaErr);
          }
        }

        if (!profile) {
          profile = {
            id: user.id,
            email: user.email || '',
            full_name: googleName,
            role: effectiveRole,
            role_locked: true,
            avatar_url: avatarUrl,
            is_verified: true,
          };
        }

        console.log(
          `🔗 [AuthService] User ${user.id} -> confirmedRole: ${confirmedRole} | effectiveRole: ${effectiveRole} | fixedRole: ${fixedRole}`
        );

        // Note: Keep @traceroot_pending_google_role in storage to guard against parallel deep-link re-renders;
        // it gets refreshed on next signInWithGoogle or cleared on signOut.

        const authResponse: AuthResponse = {
          user,
          profile: { ...profile, role: effectiveRole },
          session,
          token: session?.access_token || null,
          actualRole: effectiveRole,
          roleMismatch: false,
          error: null,
        };

        // Cache this result to prevent duplicate execution across app components
        lastProcessedCallback = {
          userId: user.id,
          timestamp: Date.now(),
          result: authResponse,
        };

        // 5. Update global authStore state immediately!
        authStateUpdater?.({
          user,
          profile: { ...profile, role: effectiveRole },
          session,
          token: session?.access_token || null,
          isLoading: false,
        });

        return authResponse;
      } catch (err: any) {
        console.error('[AuthService] handleAuthCallbackUrl error:', err);
        return {
          user: null,
          profile: null,
          session: null,
          token: null,
          error: err.message || 'Failed to complete Google authentication callback.',
        };
      } finally {
        activeCallbackPromise = null;
      }
    })();

    return await activeCallbackPromise;
  }

  /**
   * Listen to auth state changes
   */
  onAuthStateChange(callback: (event: string, session: any) => void) {
    return supabase.auth.onAuthStateChange(callback);
  }

  // ─── Forgot password (email code flow) ───────────────────────────
  // 1. requestPasswordReset  → Supabase emails a one-time code
  //    (the "Reset Password" email template must contain {{ .Token }}).
  // 2. verifyResetCode       → a valid code creates a temporary session.
  // 3. updatePassword        → sets the new password using that session.
  // 4. endRecoverySession    → signs out so the user logs in with the new password.

  /**
   * Sends a password reset code. Resolves without error for unregistered emails
   * too (Supabase does not reveal whether an account exists), so the UI must
   * show the same message either way.
   */
  async requestPasswordReset(rawEmail: string): Promise<{ email: string | null; error: string | null }> {
    try {
      if (isAdminIdentifier(rawEmail.trim())) {
        return {
          email: null,
          error: 'The administrator password cannot be reset from the app.',
        };
      }

      const emailCheck = await validateRealEmail(rawEmail);
      if (!emailCheck.valid) {
        return { email: null, error: emailCheck.error || 'Please enter a valid email address.' };
      }

      const { error } = await supabase.auth.resetPasswordForEmail(emailCheck.normalizedEmail);
      if (error) {
        return { email: null, error: friendlyPasswordResetError(error.message) };
      }
      return { email: emailCheck.normalizedEmail, error: null };
    } catch (err: any) {
      return { email: null, error: friendlyPasswordResetError(err?.message || '') };
    }
  }

  /** Checks the emailed code. On success the user has a short-lived recovery session. */
  async verifyResetCode(email: string, code: string): Promise<{ error: string | null }> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: code.trim(),
        type: 'recovery',
      });
      if (error || !data?.session) {
        return { error: friendlyPasswordResetError(error?.message || 'invalid token', true) };
      }
      return { error: null };
    } catch (err: any) {
      return { error: friendlyPasswordResetError(err?.message || '', true) };
    }
  }

  /** Sets a new password for the currently signed-in (recovery) user. */
  async updatePassword(newPassword: string): Promise<{ error: string | null }> {
    if (!isValidNewPassword(newPassword)) return { error: PASSWORD_REQUIREMENTS };
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return { error: friendlyPasswordResetError(error.message) };
      }
      return { error: null };
    } catch (err: any) {
      return { error: friendlyPasswordResetError(err?.message || '') };
    }
  }

  /**
   * Ends the recovery session. Signs out all devices after a password change;
   * falls back to a local sign-out if the network call fails.
   */
  async endRecoverySession(): Promise<void> {
    try {
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) await supabase.auth.signOut({ scope: 'local' });
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  }
}

function friendlyPasswordResetError(message: string, isCodeStep = false): string {
  const lower = message.toLowerCase();
  if (lower.includes('rate limit') || lower.includes('security purposes') || lower.includes('too many')) {
    return 'Too many attempts. Please wait a minute before trying again.';
  }
  if (lower.includes('different from the old') || lower.includes('should be different')) {
    return 'Your new password must be different from your current password.';
  }
  if (lower.includes('password') && (lower.includes('weak') || lower.includes('at least') || lower.includes('characters'))) {
    return message;
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Unable to connect. Please check your internet connection.';
  }
  if (lower.includes('error sending') || lower.includes('smtp')) {
    // Supabase could not deliver the email (SMTP misconfigured or provider refused).
    console.warn('[AuthService] Password reset email delivery failed:', message);
    return 'We could not send the reset email right now. Please try again in a few minutes.';
  }
  if (isCodeStep || lower.includes('expired')) {
    return 'This code is invalid or has expired. Check the latest email or request a new code.';
  }
  return message || 'Something went wrong. Please try again.';
}

export const authService = new AuthService();