/**
 * Entity and branding facts shown in the product UI.
 *
 * Formation is confirmed against the Delaware Division of Corporations record:
 * File No. 10855447, incorporated 2026-11-30, registered agent Republic
 * Registered Agent LLC (Newark, DE). The filed name is LSAI INC.; product and
 * legal copy render it as LSAI, Inc. LandSurv.ai is the product.
 *
 * The company has NOT filed a foreign qualification in Pennsylvania, so no
 * copy may describe it as Pennsylvania-based or Pennsylvania-registered.
 *
 * Copyright and trademark are still held by the founder until the IP
 * assignment to the Company is executed and recorded, so public copy must say
 * marks are "used by" LSAI, Inc., never "trademarks of" the Company.
 */
import { COMPANY_PUBLIC_FACTS } from '../backend/src/shared/publicSiteKnowledge';

export const COPYRIGHT_YEAR = new Date().getFullYear();

export const COMPANY_LEGAL_NAME = COMPANY_PUBLIC_FACTS.legalName;
export const COMPANY_JURISDICTION = COMPANY_PUBLIC_FACTS.jurisdiction;
export const COMPANY_ENTITY_TYPE = COMPANY_PUBLIC_FACTS.entityType;
export const COMPANY_FILE_NUMBER = COMPANY_PUBLIC_FACTS.fileNumber;
export const COMPANY_INCORPORATION_DATE = COMPANY_PUBLIC_FACTS.incorporationDate;
export const COMPANY_REGISTERED_AGENT = COMPANY_PUBLIC_FACTS.registeredAgent;
export const COMPANY_REGISTERED_AGENT_ADDRESS = COMPANY_PUBLIC_FACTS.registeredAgentAddress;
export const COMPANY_FORMATION_CONFIRMED = COMPANY_PUBLIC_FACTS.formationConfirmed;

/**
 * Flip to true only after the founder has executed the IP assignment to the
 * Company (see legal/IP-ASSIGNMENT.md) and, ideally, recorded it. Until then
 * the founder still owns the marks and copyrights, so public copy says the
 * marks are "used by" LSAI, Inc. rather than "trademarks of" the Company.
 */
export const IP_ASSIGNED_TO_COMPANY = false;

/** Wording that follows "trademark" / "trademarks" in public copy. */
export const TRADEMARK_RELATIONSHIP = IP_ASSIGNED_TO_COMPANY ? 'of' : 'used by';

/**
 * The donation card pays a person, not the corporation. Keep it hidden until
 * LSAI, Inc. has a business bank account and a business payment profile.
 */
export const SHOW_PERSONAL_DONATION_CARD = false;
