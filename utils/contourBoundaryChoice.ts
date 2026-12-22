/**
 * contourBoundaryChoice — the mandatory boundary question for contour work.
 *
 * Contours are clipped to exactly one boundary. When the drawing holds more
 * than one usable scope (named inclusion boundaries and held AOIs), the app
 * must ask which one to use instead of silently following whichever boundary
 * happens to be active. A held AOI is the stronger default for GIS imports,
 * which is exactly why it must not be applied behind the user's back while
 * another inclusion boundary is present.
 *
 * The helpers here are shared by the chat contour flow, the CACP contouring
 * skills, and tests, so the wording and the parsing can never drift apart.
 */

import type { AoiBoundary, InclusionBoundary, SurveyLine, SurveyPoint } from '../types.ts';
import { tinBoundaryChoices, type TinBoundaryChoice } from './tinClip.ts';

export type ContourBoundaryChoice = TinBoundaryChoice;

/** Closed inclusion boundaries and AOIs, AOIs first, open chains skipped. */
export function contourBoundaryChoices(
  inclusionBoundaries: readonly InclusionBoundary[],
  aoiBoundaries: readonly AoiBoundary[],
  lines: readonly SurveyLine[],
  points: readonly SurveyPoint[],
): ContourBoundaryChoice[] {
  return tinBoundaryChoices(inclusionBoundaries, aoiBoundaries, lines, points);
}

export function contourBoundaryKindLabel(kind: ContourBoundaryChoice['kind']): string {
  return kind === 'aoi' ? 'AOI' : 'inclusion boundary';
}

/** Question copy that names the ambiguity in plain language. */
export function contourBoundaryQuestionText(choiceCount: number): string {
  return (
    `There ${choiceCount === 1 ? 'is' : 'are'} <strong>${choiceCount} boundaries</strong> on the drawing ` +
    '(inclusion boundaries and held AOIs). Which one should the contours use? ' +
    'An active AOI is not applied automatically while another boundary is present.'
  );
}

/**
 * One clickable choice per boundary. The source token is carried into the
 * label so the next message fetches from the source the user already chose
 * instead of falling back to a generic GIS lookup.
 */
export function contourBoundaryOptionLabel(
  choice: ContourBoundaryChoice,
  sourceToken = 'GIS',
): string {
  return `Use ${contourBoundaryKindLabel(choice.kind)} "${choice.name}" for ${sourceToken} contours`;
}

export function contourBoundaryOptions(
  choices: readonly ContourBoundaryChoice[],
  sourceToken = 'GIS',
): string[] {
  return choices.map(choice => contourBoundaryOptionLabel(choice, sourceToken));
}

/**
 * Inside/outside choices for a specific boundary. Quoting the name lets the
 * next message resolve both the boundary and the scope in one pass.
 */
export function contourBoundaryScopeOptions(
  choice: ContourBoundaryChoice,
  sourceToken: string,
): string[] {
  return ['inside', 'outside'].map(
    scope => `Fetch ${sourceToken} contours ${scope} the boundary "${choice.name}"`,
  );
}

/**
 * Match a user message back to one of the offered boundaries.
 *
 * Quoted names win, then exact substring names (longest first so
 * "Inclusion 10" is not mistaken for "Inclusion 1"). When two boundaries share
 * a name, "AOI" / "inclusion" in the message disambiguates them.
 */
export function matchContourBoundaryChoice(
  query: string,
  choices: readonly ContourBoundaryChoice[],
): ContourBoundaryChoice | null {
  if (!query || choices.length === 0) return null;
  const text = query.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const preferAoi = /\b(?:aoi|area\s+of\s+interest)\b/i.test(text);
  const preferInclusion = /\binclusion\b/i.test(text);

  const quoted = Array.from(text.matchAll(/"([^"]+)"/g))
    .map(match => match[1].trim().toLowerCase())
    .filter(Boolean);

  let candidates = choices.filter(
    choice => quoted.includes(choice.name.trim().toLowerCase()),
  );
  if (candidates.length === 0) {
    candidates = choices.filter(choice => {
      const name = choice.name.trim().toLowerCase();
      return name.length >= 3 && lower.includes(name);
    });
  }
  if (candidates.length === 0) return null;

  const longestName = (pool: ContourBoundaryChoice[]) =>
    pool
      .slice()
      .sort((a, b) => b.name.trim().length - a.name.trim().length)[0];

  if (preferAoi) {
    const aois = candidates.filter(choice => choice.kind === 'aoi');
    if (aois.length > 0) return longestName(aois);
  }
  if (preferInclusion) {
    const inclusions = candidates.filter(choice => choice.kind === 'inclusion');
    if (inclusions.length > 0) return longestName(inclusions);
  }
  return longestName(candidates);
}
