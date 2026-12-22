export function getStoredUserApiKey(): string | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return null;
  }

  // `landsurv_user_api_key` is the canonical slot, but older sessions and the
  // Enabling Key panel may only have written `landsurv_service_key`. Both hold
  // the same LandSurv `lsa_…` credential, and the backend accepts either as a
  // Bearer token.
  return localStorage.getItem('landsurv_user_api_key')
    || localStorage.getItem('landsurv_service_key');
}

export function withOptionalUserApiKeyHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const next = { ...headers };

  // Billing identity for hosted-AI routes. The server trusts this id, never the
  // checkout email (which anyone can type).
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const userId = localStorage.getItem('landsurv_user_id');
    if (userId) next['x-landsurv-user-id'] = userId;
  }

  const apiKey = getStoredUserApiKey();
  if (apiKey) {
    next.Authorization = `Bearer ${apiKey}`;
  }

  return next;
}

export interface ApiKeyEntitlements {
  accessProfile?: 'standard' | 'restricted';
  deniedFeatures?: string[];
  permissions?: string[];
}

export async function fetchApiKeyEntitlements(apiKey: string): Promise<ApiKeyEntitlements | null> {
  if (!apiKey) {
    return null;
  }

  const response = await fetch('/api/auth/verify', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!response.ok) {
    return null;
  }

  const data = await response.json().catch(() => null);
  return data?.user ? {
    accessProfile: data.user.accessProfile,
    deniedFeatures: Array.isArray(data.user.deniedFeatures) ? data.user.deniedFeatures : undefined,
    permissions: Array.isArray(data.user.permissions) ? data.user.permissions : undefined,
  } : null;
}