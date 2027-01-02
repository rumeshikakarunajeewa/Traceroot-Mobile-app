import { useSyncExternalStore } from 'react';
import { UserProfile, UserRole } from '../types/auth.types';
import { authService, registerAuthStateUpdater } from '../services/auth.service';

interface AuthStoreState {
  user: any | null;
  profile: UserProfile | null;
  session: any | null;
  token: string | null;
  isLoading: boolean;
  isInitialized: boolean;
}

let currentState: AuthStoreState = {
  user: null,
  profile: null,
  session: null,
  token: null,
  isLoading: true,
  isInitialized: false,
};

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  void initializeAuth();
  return () => { listeners.delete(listener); };
}

const getSnapshot = () => currentState;

function notify() {
  listeners.forEach((listener) => listener());
}

export function setAuthState(updates: Partial<AuthStoreState>) {
  currentState = { ...currentState, ...updates };
  notify();
}

// Connect authService callback to update global auth store
registerAuthStateUpdater(setAuthState);

/**
 * Initialize auth listener on app startup
 */
let initialization: Promise<void> | undefined;

export function initializeAuth() {
  return initialization ??= restoreSession();
}

async function restoreSession() {
  try {
    const session = await authService.getSession();
    if (session?.user) {
      const profile = await authService.getProfile(session.user.id);
      currentState = {
        user: session.user,
        profile,
        session,
        token: session.access_token || null,
        isLoading: false,
        isInitialized: true,
      };
    } else {
      currentState = {
        user: null,
        profile: null,
        session: null,
        token: null,
        isLoading: false,
        isInitialized: true,
      };
    }
  } catch (err) {
    console.warn('Failed to initialize auth:', err);
    currentState = {
      ...currentState,
      isLoading: false,
      isInitialized: true,
    };
  }

  notify();

  // Listen to auth state transitions
  authService.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' && session?.access_token === currentState.session?.access_token) return;
    if (session?.user) {
      const profile = currentState.profile?.id === session.user.id ? currentState.profile : null;
      setAuthState({
        user: session.user,
        profile,
        session,
        token: session.access_token || null,
        isLoading: false,
      });
      // Run database queries outside Supabase's auth callback lock.
      if (!profile || event === 'USER_UPDATED') {
        setTimeout(async () => {
          if (currentState.user?.id !== session.user.id) return;
          const updated = await authService.getProfile(session.user.id);
          if (updated && currentState.user?.id === session.user.id) {
            setAuthState({ profile: updated });
          }
        }, 0);
      }
    } else {
      setAuthState({
        user: null,
        profile: null,
        session: null,
        token: null,
        isLoading: false,
      });
    }
  });
}

/**
 * React hook to access authentication state
 */
export function useAuth() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...state,
    isAuthenticated: !!state.user,
    role: state.profile?.role as UserRole | undefined,
    signOut: authService.signOut.bind(authService),
  };
}
