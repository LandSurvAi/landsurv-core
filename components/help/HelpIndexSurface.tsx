import React from 'react';
import { BookOpen, ExternalLink, Search } from 'lucide-react';
import {
  HELP_GROUP_LABELS,
  HELP_DOCS_BASE,
  listHelpTopics,
  searchHelpTopics,
  type HelpGroupId,
} from '../../data/help/helpContent.ts';

interface HelpIndexSurfaceProps {
  initialQuery?: string;
  onOpenTopic?: (topicId: string) => void;
}

const GROUP_ORDER = Object.keys(HELP_GROUP_LABELS) as HelpGroupId[];

/**
 * Searchable index of every workspace help topic. Topics are grouped by the
 * registry's group id; adding a topic is enough for it to appear here.
 */
export const HelpIndexSurface: React.FC<HelpIndexSurfaceProps> = ({
  initialQuery,
  onOpenTopic,
}) => {
  const [query, setQuery] = React.useState(initialQuery ?? '');
  const allTopics = React.useMemo(() => listHelpTopics('workspace'), []);
  const matches = React.useMemo(() => searchHelpTopics(query, 'workspace'), [query]);

  return (
    <div
      data-testid="help-index-surface"
      className="space-y-3 p-3.5 text-stone-200 surface-light:text-gray-800"
    >
      <header className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-stone-50 surface-light:text-gray-900">
            Help &amp; guides
          </h2>
          <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-[8.5px] text-stone-400 surface-light:border-gray-300 surface-light:bg-gray-100 surface-light:text-gray-600">
            {allTopics.length} {allTopics.length === 1 ? 'guide' : 'guides'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-stone-300 surface-light:text-gray-600">
          Short explanations and how-to steps, with the full article on documentation.landsurv.ai.
        </p>
      </header>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-stone-500 surface-light:text-gray-400"
          aria-hidden="true"
        />
        <input
          data-testid="help-index-search"
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          aria-label="Search guides"
          placeholder="Search AOI, points, redline…"
          className="h-8 w-full rounded-lg border border-white/15 bg-black/40 pl-7 pr-2 text-[11.5px] text-stone-50 placeholder:text-stone-500 outline-none transition-colors focus:border-white/35 focus:ring-2 focus:ring-white/10 surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-900 surface-light:placeholder:text-gray-400 surface-light:focus:border-gray-500"
        />
      </div>

      {matches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/10 bg-white/[0.015] px-3 py-4 text-center surface-light:border-gray-300 surface-light:bg-gray-50">
          <p className="text-[11.5px] text-stone-200 surface-light:text-gray-700">
            No guides match “{query}”.
          </p>
          <a
            href={HELP_DOCS_BASE}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-stone-300 underline decoration-white/30 underline-offset-2 hover:text-white surface-light:text-gray-700 surface-light:decoration-gray-400 surface-light:hover:text-gray-900"
          >
            Browse documentation.landsurv.ai
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <div className="space-y-2.5">
          {GROUP_ORDER.map(groupId => {
            const topics = matches.filter(topic => topic.group === groupId);
            if (topics.length === 0) return null;
            return (
              <section key={groupId} data-testid={`help-index-group-${groupId}`}>
                <h3 className="mb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-stone-400 surface-light:text-gray-500">
                  {HELP_GROUP_LABELS[groupId]}
                </h3>
                <div className="space-y-1">
                  {topics.map(topic => {
                    const planned = topic.chapters?.length ?? 0;
                    const live = topic.chapters?.filter(chapter => chapter.videoUrl).length ?? 0;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        data-no-drag
                        data-testid={`help-index-topic-${topic.id}`}
                        disabled={!onOpenTopic}
                        onClick={() => onOpenTopic?.(topic.id)}
                        className="group w-full rounded-lg border border-white/[0.08] bg-white/[0.025] px-2.5 py-2 text-left transition-colors hover:border-white/25 hover:bg-white/[0.06] disabled:cursor-default disabled:hover:border-white/[0.08] disabled:hover:bg-white/[0.025] surface-light:border-gray-200 surface-light:bg-gray-50 surface-light:hover:border-gray-400 surface-light:hover:bg-gray-100"
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[11.5px] font-semibold text-stone-50 surface-light:text-gray-900">
                            {topic.title}
                          </span>
                          {planned > 0 && (
                            <span className="ml-auto shrink-0 rounded-full border border-white/10 px-1.5 py-px text-[8px] font-semibold text-stone-500 surface-light:border-gray-300 surface-light:text-gray-500">
                              {live > 0 ? `${live} recordings` : `${planned} walkthroughs planned`}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone-300 surface-light:text-gray-600">
                          {topic.summary}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <p className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[9px] text-stone-500 surface-light:border-gray-200 surface-light:text-gray-500">
        <span>Guides are added as surfaces ship.</span>
        <a
          href={HELP_DOCS_BASE}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-semibold text-stone-300 underline decoration-white/30 underline-offset-2 hover:text-white surface-light:text-gray-700 surface-light:decoration-gray-400 surface-light:hover:text-gray-900"
        >
          <BookOpen className="h-2.5 w-2.5" aria-hidden="true" />
          Docs
          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
        </a>
      </p>
    </div>
  );
};

export default HelpIndexSurface;
