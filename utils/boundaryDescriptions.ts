import type { DeedSummary, DeedTractSummary } from '../types.ts';

/** One row returned by the deed parser in `descriptionsFound`. */
export interface DescriptionsFoundItem {
  tractId?: string;
  label?: string;
  tractName?: string;
  page?: number;
  sourcePage?: number;
  extracted?: boolean;
  reason?: string;
  snippet?: string;
  textSnippet?: string;
  description?: string;
}

export interface BuildDescriptionsSummaryOptions {
  fileName?: string;
  baseSummary?: DeedSummary | null;
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * The human-readable line shown for a tract. Uses the model-written plain
 * description when present and otherwise assembles one from known facts, so
 * the card never falls back to quoting raw, truncated metes-and-bounds text.
 * The text may be imperfect — callers must show the AI disclaimer with it.
 */
export function readableTractDescription(tract: DeedTractSummary): string {
  const written = clean(tract.description);
  if (written) return written;
  const page = tract.sourcePage != null ? ` on page ${tract.sourcePage} of the deed` : '';
  const facts = [tract.acreage, tract.parcelId ? `parcel ${tract.parcelId}` : undefined]
    .filter(Boolean)
    .join(', ');
  if (facts) return `Boundary description of ${facts}${page}. Open the text view for the full legal description.`;
  if (tract.tractName) return `Boundary description for ${tract.tractName}${page}. Open the text view for the full legal description.`;
  return `Boundary description${page}. Open the text view for the full legal description.`;
}

/**
 * Turn a parser result into the same DeedSummary shape used by the upload
 * summary card. The A2UI surface can then show selectable rows, pending/source
 * notes, text-editor links, and per-tract extract actions in one place.
 */
export function buildDeedSummaryFromDescriptions(
  items: DescriptionsFoundItem[],
  options: BuildDescriptionsSummaryOptions = {},
): DeedSummary {
  const base = options.baseSummary;
  const existing = base?.tracts ?? [];
  const seen = new Map<string, number>();

  const tracts: DeedTractSummary[] = items.map((item, index) => {
    const requestedId = clean(item.tractId) || clean(item.tractName) || clean(item.label) || `Tract ${index + 1}`;
    const occurrence = (seen.get(requestedId) ?? 0) + 1;
    seen.set(requestedId, occurrence);
    const tractId = occurrence === 1 ? requestedId : `${requestedId} (${occurrence})`;
    const prior = existing.find(tract => tract.tractId === requestedId) ?? existing[index];

    return {
      tractId,
      tractName: clean(item.label) || clean(item.tractName) || prior?.tractName,
      sourcePage: item.page ?? item.sourcePage ?? prior?.sourcePage,
      snippet: clean(item.snippet) || clean(item.textSnippet) || prior?.snippet,
      description: clean(item.description) || prior?.description,
      grantor: prior?.grantor,
      grantee: prior?.grantee,
      parcelId: prior?.parcelId,
      acreage: prior?.acreage,
      reason: clean(item.reason),
    };
  });

  return {
    fileName: clean(options.fileName) || base?.fileName || 'Uploaded deed',
    owner: base?.owner,
    grantor: base?.grantor,
    parcelId: base?.parcelId,
    book: base?.book,
    page: base?.page,
    tracts,
  };
}

/**
 * True when a deed parser response contains enough geometry for the boundary
 * pipeline to create a file. A `descriptionsFound` list on its own is not
 * geometry: the extraction attempt is over and any in-flight spinner must be
 * released so the description returns to a pending / needs-source state.
 */
export function hasParsedBoundaryGeometry(parsed: {
  points?: unknown;
  lines?: unknown;
  descriptionsFound?: unknown;
}): boolean {
  return (
    Array.isArray(parsed.points) && parsed.points.length > 0 &&
    Array.isArray(parsed.lines) && parsed.lines.length > 0
  );
}
