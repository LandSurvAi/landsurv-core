import { useState, useEffect, useCallback } from 'react';
import { PROVIDER_KEY_STORAGE, resolveKeyProvider, hasAnyProviderKey } from '../services/providerKeys.ts';
import {
  clearSuperUserSession,
  hasStoredSuperUserSession,
  requestSuperUserSession,
  verifyStoredSuperUserSession,
} from '../utils/superUserAccess.ts';

/**
 * Usage-credentials hook.
 *
 * The historical 4h-on / 4h-off free cycle is gone: Free CAD keeps its lifetime
 * prompt allowance and every CAD tool, and paid plans (BYOK / Business CAD) replace
 * the pause. The public shape stays the same so existing callers keep working,
 * but `isLocked` is always false and `timeUntilAvailable` is always 0.
 *
 * What still lives here: provider/service key state, cached service access,
 * superuser mode, and compute credits. These feed the key-status UI and the
 * remaining legacy `lsa_` entitlements.
 */

const API_KEY_STORAGE = 'landsurv_user_api_key';
const SERVICE_KEY_STORAGE = 'landsurv_service_key';
const SERVICE_EXPIRY_STORAGE = 'landsurv_service_access_expires_at';
const SERVICE_TIMER_OVERRIDE_STORAGE = 'landsurv_service_disable_free_cycle_timer';
const CREDITS_STORAGE = 'landsurv_compute_credits';
const SUPERUSER_STORAGE = 'landsurv_superuser';
const NOMINAL_CYCLE_SECONDS = 4 * 60 * 60;

interface UseUsageTimerReturn {
  elapsedTime: number;
  remainingTime: number;
  timeUntilAvailable: number;
  hasApiKey: boolean;
  hasLandSurvKey: boolean;
  hasServiceAccess: boolean;
  serviceAccessExpiresAt: string | null;
  isSuperUser: boolean;
  computeCredits: number;
  isLocked: boolean;
  isInitialized: boolean;
  unlockWithApiKey: (apiKey: string) => boolean;
  unlockWithSuperUserPassword: (password: string) => Promise<boolean>;
  unlockWithServiceKey: (serviceKey: string) => Promise<'active' | 'expired' | 'invalid' | 'claim_required'>;
  resetTimer: () => void;
  addCredits: (amount: number) => void;
}

interface ServiceKeyVerification {
  requiresRecipientEmail?: boolean;
  user?: {
    keyPurpose?: string;
    serviceAccessExpiresAt?: string;
    serviceAccessActive?: boolean;
    disableFreeCycleTimer?: boolean;
  };
}

export const useUsageTimer = (
  _cycleDurationSeconds = NOMINAL_CYCLE_SECONDS
): UseUsageTimerReturn => {
  const [hasApiKey, setHasApiKey] = useState(false);
  const [hasLandSurvKey, setHasLandSurvKey] = useState(false);
  const [hasServiceAccess, setHasServiceAccess] = useState(false);
  const [serviceAccessExpiresAt, setServiceAccessExpiresAt] = useState<string | null>(null);
  const [isSuperUser, setIsSuperUser] = useState(false);
  const [computeCredits, setComputeCredits] = useState(0);
  const [isInitialized, setIsInitialized] = useState(false);

  const applyCachedServiceAccess = useCallback(() => {
    const expiresAt = localStorage.getItem(SERVICE_EXPIRY_STORAGE);
    const disableFreeCycleTimer = localStorage.getItem(SERVICE_TIMER_OVERRIDE_STORAGE) === 'true';
    const storedServiceKey = localStorage.getItem(SERVICE_KEY_STORAGE);
    const storedApiKey = localStorage.getItem(API_KEY_STORAGE);
    const hasLsaKey = Boolean(storedServiceKey?.startsWith('lsa_') || storedApiKey?.startsWith('lsa_'));
    const isUnexpired = Boolean(expiresAt && new Date(expiresAt).getTime() > Date.now());
    const active = disableFreeCycleTimer || isUnexpired || hasLsaKey;
    setServiceAccessExpiresAt(expiresAt);
    setHasServiceAccess(active);
    if (hasLsaKey || active) {
      setHasLandSurvKey(true);
      setHasApiKey(true);
    }
  }, []);

  const verifyServiceKey = useCallback(async (serviceKey: string): Promise<'active' | 'expired' | 'invalid' | 'claim_required'> => {
    try {
      const response = await fetch('/api/auth/verify', {
        headers: { Authorization: `Bearer ${serviceKey}` },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setHasLandSurvKey(false);
          return 'invalid';
        }
        // In case of non-fatal server responses or offline mode, preserve local lsa_ enabling key
        if (serviceKey.startsWith('lsa_')) {
          setHasLandSurvKey(true);
          setHasServiceAccess(true);
          setHasApiKey(true);
          return 'active';
        }
        setHasLandSurvKey(false);
        return 'invalid';
      }
      const verification = await response.json() as ServiceKeyVerification;
      if (verification.requiresRecipientEmail) {
        setHasLandSurvKey(true);
        setHasServiceAccess(false);
        setHasApiKey(true);
        return 'claim_required';
      }
      const user = verification.user;
      const disableFreeCycleTimer = user?.disableFreeCycleTimer === true;

      const expiresAt = user?.serviceAccessExpiresAt || (user as any)?.expiresAt;
      const isExpired = expiresAt ? new Date(expiresAt).getTime() <= Date.now() : false;
      const isActive = !isExpired && (
        user?.serviceAccessActive === true ||
        disableFreeCycleTimer ||
        user?.keyPurpose === 'service' ||
        serviceKey.startsWith('lsa_')
      );

      if (isExpired) {
        setHasLandSurvKey(true);
        setHasServiceAccess(false);
        return 'expired';
      }

      localStorage.setItem(SERVICE_KEY_STORAGE, serviceKey);
      if (expiresAt) {
        localStorage.setItem(SERVICE_EXPIRY_STORAGE, expiresAt);
      } else {
        localStorage.removeItem(SERVICE_EXPIRY_STORAGE);
      }
      localStorage.setItem(SERVICE_TIMER_OVERRIDE_STORAGE, 'true');

      setServiceAccessExpiresAt(expiresAt || null);
      setHasServiceAccess(isActive);
      setHasLandSurvKey(true);
      setHasApiKey(true);
      return isActive ? 'active' : 'expired';
    } catch {
      if (serviceKey.startsWith('lsa_')) {
        setHasLandSurvKey(true);
        setHasServiceAccess(true);
        setHasApiKey(true);
        return 'active';
      }
      setHasLandSurvKey(false);
      return 'invalid';
    }
  }, []);

  useEffect(() => {
    const loadState = () => {
      const storedApiKey = localStorage.getItem(API_KEY_STORAGE);
      const storedSuperUser = hasStoredSuperUserSession();
      const storedCredits = Number(localStorage.getItem(CREDITS_STORAGE) || 0);
      const storedServiceKey = localStorage.getItem(SERVICE_KEY_STORAGE) || (storedApiKey?.startsWith('lsa_') ? storedApiKey : null);
      const hasLsa = Boolean(storedServiceKey?.startsWith('lsa_') || storedApiKey?.startsWith('lsa_'));
      setComputeCredits(Number.isFinite(storedCredits) ? storedCredits : 0);
      setIsSuperUser(storedSuperUser);
      setHasApiKey(storedSuperUser || Boolean(storedApiKey?.trim()) || Boolean(storedServiceKey?.trim()) || hasLsa || hasAnyProviderKey());
      applyCachedServiceAccess();
      setIsInitialized(true);

      setHasLandSurvKey(Boolean(storedServiceKey || storedApiKey?.startsWith('lsa_')));
      if (storedServiceKey) void verifyServiceKey(storedServiceKey);

      // A stored session is only a cache: confirm it with the server and drop it
      // when the server rejects it.
      if (storedSuperUser) {
        void verifyStoredSuperUserSession().then(ok => {
          if (!ok) {
            setIsSuperUser(false);
            localStorage.removeItem(SUPERUSER_STORAGE);
          }
        });
      }
    };

    loadState();
    const handleStorageChange = () => loadState();
    const handleVisibilityChange = () => {
      if (!document.hidden) loadState();
    };

    window.addEventListener('storage', handleStorageChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [applyCachedServiceAccess, verifyServiceKey]);

  const unlockWithApiKey = useCallback((apiKey: string): boolean => {
    const trimmedKey = apiKey.trim();

    if (trimmedKey.length < 20) {
      return false;
    }

    // Route the key to its provider's storage slot. LandSurv (lsa_) and
    // Google (AIza) keys keep the legacy shared slot; OpenAI/xAI/Anthropic
    // keys get their own slots so several provider keys can coexist.
    const provider = resolveKeyProvider(trimmedKey);
    const slot = provider === 'landsurv' ? API_KEY_STORAGE : PROVIDER_KEY_STORAGE[provider];
    localStorage.setItem(slot, trimmedKey);
    clearSuperUserSession();
    setHasApiKey(true);
    setIsSuperUser(false);
    if (trimmedKey.startsWith('lsa_')) {
      setHasLandSurvKey(true);
      void verifyServiceKey(trimmedKey);
    }
    return true;
  }, [verifyServiceKey]);

  const unlockWithSuperUserPassword = useCallback(async (password: string): Promise<boolean> => {
    const session = await requestSuperUserSession(password);
    if (!session) return false;
    localStorage.removeItem(API_KEY_STORAGE);
    setHasApiKey(true);
    setIsSuperUser(true);
    return true;
  }, []);

  const unlockWithServiceKey = useCallback(async (serviceKey: string): Promise<'active' | 'expired' | 'invalid' | 'claim_required'> => {
    const trimmedKey = serviceKey.trim();
    if (!trimmedKey.startsWith('lsa_') || trimmedKey.length < 20) return 'invalid';
    return verifyServiceKey(trimmedKey);
  }, [verifyServiceKey]);

  const resetTimer = useCallback(() => {
    localStorage.removeItem(API_KEY_STORAGE);
    localStorage.removeItem(PROVIDER_KEY_STORAGE.openai);
    localStorage.removeItem(PROVIDER_KEY_STORAGE.xai);
    localStorage.removeItem(PROVIDER_KEY_STORAGE.anthropic);
    localStorage.removeItem(SERVICE_KEY_STORAGE);
    localStorage.removeItem(SERVICE_EXPIRY_STORAGE);
    localStorage.removeItem(SERVICE_TIMER_OVERRIDE_STORAGE);
    clearSuperUserSession();
    setHasApiKey(false);
    setHasLandSurvKey(false);
    setHasServiceAccess(false);
    setServiceAccessExpiresAt(null);
    setIsSuperUser(false);
  }, []);

  const addCredits = useCallback((amount: number) => {
    const newTotal = computeCredits + amount;
    setComputeCredits(newTotal);
    localStorage.setItem(CREDITS_STORAGE, newTotal.toString());
  }, [computeCredits]);

  return {
    hasApiKey,
    hasLandSurvKey,
    hasServiceAccess,
    serviceAccessExpiresAt,
    isSuperUser,
    computeCredits,
    elapsedTime: 0,
    remainingTime: NOMINAL_CYCLE_SECONDS,
    timeUntilAvailable: 0,
    isInitialized,
    isLocked: false,
    unlockWithApiKey,
    unlockWithSuperUserPassword,
    unlockWithServiceKey,
    resetTimer,
    addCredits,
  };
};
