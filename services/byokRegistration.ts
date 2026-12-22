// Client half of the BYOK registry. Sends a pasted provider key once so the
// server can store a peppered hash and decide grandfather/trial eligibility.
// The raw key is not stored anywhere new here; it already lives in the browser.

import { getDeviceFingerprint } from './deviceFingerprint.ts';

export interface ByokRegistrationResult {
  recorded: boolean;
  keyHash: string | null;
  grandfather: { active: boolean; endsAt: string | null };
  trial: { active: boolean; endsAt: string | null };
}

const KEY_HASH_STORAGE = 'landsurv_byok_key_hash';

export function getStoredByokKeyHash(): string | null {
  if (typeof localStorage === 'undefined') return null;
  const value = localStorage.getItem(KEY_HASH_STORAGE);
  return value && /^[a-f0-9]{64}$/i.test(value) ? value : null;
}

export async function registerByokKey(apiKey: string, provider?: string): Promise<ByokRegistrationResult | null> {
  const trimmed = apiKey.trim();
  if (trimmed.length < 20) return null;

  try {
    const fingerprint = await getDeviceFingerprint().catch(() => null);
    const response = await fetch('/api/billing/byok/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: trimmed,
        provider: provider || null,
        fingerprintId: fingerprint?.id || null,
      }),
    });
    if (!response.ok) return null;
    const data = await response.json() as ByokRegistrationResult;
    if (data.keyHash && typeof localStorage !== 'undefined') {
      localStorage.setItem(KEY_HASH_STORAGE, data.keyHash);
    }
    return data;
  } catch {
    // Registry is best-effort: a network hiccup must not lose the saved key.
    return null;
  }
}

export default registerByokKey;
