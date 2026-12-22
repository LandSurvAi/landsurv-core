import React from 'react';
import { BookOpen, ExternalLink, HelpCircle } from 'lucide-react';
import { HELP_DOCS_BASE } from '../../data/help/helpContent.ts';

interface HelpFallbackSurfaceProps {
  /** Title of the surface that had no registered guide. */
  surfaceTitle?: string;
  /** Explicit topic id that did not resolve. */
  missingTopicId?: string;
  onBrowseGuides?: () => void;
}

/**
 * Honest empty state: no invented guide, just a route to the index and the
 * public documentation. Used for unregistered surfaces and unknown topic ids.
 */
export const HelpFallbackSurface: React.FC<HelpFallbackSurfaceProps> = ({
  surfaceTitle,
  missingTopicId,
  onBrowseGuides,
}) => {
  const notFound = Boolean(missingTopicId);
  return (
    <div
      data-testid="help-fallback-surface"
      className="space-y-3 p-3.5 text-stone-200 surface-light:text-gray-800"
    >
      <header className="space-y-1">
        <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-stone-400 surface-light:text-gray-500">
          Help
        </p>
        <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-stone-50 surface-light:text-gray-900">
          <HelpCircle className="h-3.5 w-3.5 text-stone-300 surface-light:text-gray-600" aria-hidden="true" />
          {notFound ? 'Guide not found' : 'No guide for this surface yet'}
        </h2>
      </header>

      <p className="text-[11.5px] leading-relaxed text-stone-300 surface-light:text-gray-600">
        {notFound ? (
          <>
            There is no guide registered for{' '}
            <code className="rounded bg-black/40 px-1 py-px font-mono text-[10px] text-stone-100 surface-light:bg-gray-100 surface-light:text-gray-700">
              {missingTopicId}
            </code>
            . Browse the guides that exist, or read the documentation portal.
          </>
        ) : (
          <>
            {surfaceTitle ? `${surfaceTitle} does not have a written guide. ` : ''}
            Browse the guides that exist, or read the documentation portal.
          </>
        )}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-no-drag
          data-testid="help-fallback-browse"
          onClick={onBrowseGuides}
          disabled={!onBrowseGuides}
          className="black-hole-btn black-hole-btn--neutral inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          Browse all guides
        </button>
        <a
          href={HELP_DOCS_BASE}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] font-semibold text-stone-200 transition-colors hover:border-white/30 hover:bg-white/[0.06] hover:text-white surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-700 surface-light:hover:border-gray-400 surface-light:hover:text-gray-900"
        >
          documentation.landsurv.ai
          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
        </a>
      </div>

      <p className="border-t border-white/10 pt-2.5 text-[9.5px] leading-snug text-stone-500 surface-light:border-gray-200 surface-light:text-gray-500">
        You can also ask the agent, for example: <code className="font-mono text-[9.5px]">help AOI</code>.
      </p>
    </div>
  );
};

export default HelpFallbackSurface;
