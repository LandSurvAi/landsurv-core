import {
  LEGAL_AGREEMENT_STORAGE_KEY,
  LEGAL_AGREEMENT_VERSION,
  type SignatureRecord,
} from '../components/SignatureForm.tsx';

/**
 * Terms-of-Service signature captured inside the checkout flow, before payment.
 *
 * The typed legal name plus the explicit acknowledgement checkbox is the
 * electronic signature. The record is written in the same shape the workspace
 * gate reads, so a paying customer signs once and never sees a second gate.
 */

export const CHECKOUT_TOS_VERSION = LEGAL_AGREEMENT_VERSION;

export function buildCheckoutSignatureDataUrl(name: string): string {
  const safe = name
    .slice(0, 120)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="150">`
    + `<rect width="600" height="150" fill="#ffffff"/>`
    + `<text x="30" y="100" font-family="'Segoe Script','Brush Script MT',cursive" font-size="44" fill="#0f172a">${safe}</text>`
    + `</svg>`;
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

/**
 * Persist the checkout signature locally so `LegalAgreementGate` recognises it
 * on the first workspace launch after payment. Best effort: a blocked
 * localStorage must never prevent a purchase.
 */
export function persistCheckoutSignature(input: {
  name: string;
  email: string;
}): SignatureRecord | null {
  const record: SignatureRecord = {
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    signedAt: new Date().toISOString(),
    signatureDataUrl: buildCheckoutSignatureDataUrl(input.name),
    version: CHECKOUT_TOS_VERSION,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    advancedAiSafetyAcknowledged: true,
    newsletterOptIn: false,
  };

  try {
    localStorage.setItem(LEGAL_AGREEMENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage blocked (private mode, quota). The server audit record still
    // exists and the gate can be satisfied on the next launch.
  }
  return record;
}
