import { TOS_SECTIONS, type TosSectionData } from './tosContent.ts';

/**
 * Free CAD Trial Terms
 *
 * A short trial-specific layer built on the authoritative TOS. The selected
 * sections are rendered verbatim so the trial and the full agreement cannot
 * drift. Counsel should review the selected set, the intro, and the bullets.
 */

export const TRIAL_TERMS_VERSION = '1.2';
export const TRIAL_TERMS_EFFECTIVE_DATE = 'November 17, 2026';

export const TRIAL_TERMS_INTRO =
  'Free CAD is and always will be free — drawing, COGO, surfaces, sheets, project saving, and DXF exports never expire and are built on our open-source Apache-2.0 core (landsurv-core). Only cloud AI inference carries a compute cost. This unsigned evaluation trial includes 20 free AI inference prompts on this device (up to 5 for deeds); when those prompts are used, Free CAD continues at no cost and only AI inference pauses until you connect your own AI key or a LandSurv key.';

export const TRIAL_TERMS_BULLETS = [
  'Free CAD is free forever: draw, edit, build surfaces, lay out print-ready sheets, save .lsvz files, and export DXF for other drafting programs.',
  'Only AI inference carries a compute cost: this device includes 20 free trial inference prompts across chat and agents (up to 5 for deeds).',
  'Using your own AI provider key (Gemini, OpenAI, Anthropic, or xAI) or a LandSurv Enabling Key bypasses the 20-prompt trial meter.',
  'When the 20 free inferences are used, CAD drawing, editing, saving, and exports stay free; only AI inference pauses until a key is added.',
  'Assistant output is probabilistic and must be verified by a qualified professional.',
];

/**
 * These sections carry the risk-critical statements the trial relies on:
 * software-tool status, limited license, AI verification, keys/allowances,
 * acceptable use, privacy, warranty, liability, indemnity, venue, and disputes.
 */
export const TRIAL_TERMS_EXCERPT_NUMBERS = [
  '3',
  '4',
  '6',
  '7',
  '10',
  '14',
  '16',
  '17',
  '18',
  '21',
  '22',
] as const;

export interface TrialTermsExcerpt {
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: TosSectionData['bullets'];
  footerParagraphs?: string[];
}

export function getTrialTermsExcerpts(): TrialTermsExcerpt[] {
  const wanted = new Set<string>(TRIAL_TERMS_EXCERPT_NUMBERS);
  return TOS_SECTIONS
    .filter((section) => wanted.has(section.number))
    .map((section) => ({
      number: section.number,
      title: section.title.replace(/^\d+\.\s*/, ''),
      paragraphs: section.paragraphs,
      bullets: section.bullets,
      footerParagraphs: section.footerParagraphs,
    }));
}
