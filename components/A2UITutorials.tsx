import React, { useRef, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { AgentType } from '../types.ts';
import { TUTORIALS, getTutorial, type TutorialId } from '../data/tutorials/tutorialContent.ts';
import { TutorialArticleBody } from './tutorials/TutorialArticleBody.tsx';
import { trackEvent } from '../utils/analytics.ts';

export type TutorialOpenSource =
  | 'welcome_header'
  | 'welcome_footer'
  | 'help_modal'
  | 'surface_catalog'
  | 'chat'
  | 'docs';

export interface A2UITutorialsProps {
  /** Close the surface and activate the guide's agent. */
  onOpenAgent?: (agent: AgentType) => void;
  /** Optional override; defaults to the canonical docs URL for the host. */
  docsHref?: string;
  /** Analytics source label. */
  source?: TutorialOpenSource;
}

const canonicalDocsUrl = (slug: string): string => {
  const staging =
    typeof window !== 'undefined' && window.location.hostname.toLowerCase().includes('staging');
  const host = staging ? 'https://staging-documentation.landsurv.ai' : 'https://documentation.landsurv.ai';
  return `${host}?doc=${slug}`;
};

const AGENT_CTA: Record<TutorialId, { agent: AgentType; label: string }> = {
  'steep-slopes-from-points': { agent: AgentType.STEEP_SLOPE_AGENT, label: 'Open Steep Slope Agent' },
  'points-import-create-manage': { agent: AgentType.POINT_EDITOR, label: 'Open Point Editor' },
  'process-a-deed': { agent: AgentType.DEED_READER, label: 'Open Boundary Agent' },
  'fema-flood-lines': { agent: AgentType.FLOOD_AGENT, label: 'Open Flood Zone Agent' },
};

export const A2UITutorials: React.FC<A2UITutorialsProps> = ({ onOpenAgent, docsHref, source = 'surface_catalog' }) => {
  const [selectedTutorialId, setSelectedTutorialId] = useState<TutorialId>(
    TUTORIALS[0]?.id ?? 'steep-slopes-from-points',
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const tutorial = getTutorial(selectedTutorialId);
  const cta = tutorial ? AGENT_CTA[tutorial.id] : undefined;
  const href = docsHref ?? (tutorial ? canonicalDocsUrl(tutorial.docSlug) : 'https://documentation.landsurv.ai');
  const publishedCount = TUTORIALS.length;
  const comingSoonCount = tutorial?.comingSoon.length ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-300">Task recipes</p>
            <h1 className="mt-1 text-lg font-extrabold tracking-tight text-white light-theme:text-gray-900">
              Tutorials &amp; Guides
            </h1>
            <p className="mt-1 text-[11px] text-gray-400">
              {publishedCount} published {publishedCount === 1 ? 'guide' : 'guides'} · {comingSoonCount} coming soon
            </p>
          </div>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackEvent('tutorial_docs_click', {
                tutorial_id: tutorial?.id ?? '',
                source: 'surface',
                url: href,
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-gray-200 transition hover:border-cyan-400/40 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-700"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            documentation.landsurv.ai
          </a>
        </div>

        {TUTORIALS.length > 1 && (
          <div role="tablist" aria-label="Published guides" className="mt-4 grid gap-1.5 sm:grid-cols-3">
            {TUTORIALS.map(item => {
              const active = item.id === selectedTutorialId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (active) return;
                    setSelectedTutorialId(item.id);
                    trackEvent('tutorial_select', { tutorial_id: item.id, source });
                    scrollRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
                  }}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                    active
                      ? 'border-cyan-400/40 bg-cyan-400/[0.08]'
                      : 'border-white/[0.08] bg-white/[0.02] hover:border-cyan-400/25 hover:bg-white/[0.04] light-theme:border-gray-200 light-theme:bg-white light-theme:hover:border-cyan-400/40'
                  }`}
                >
                  <span className={`block text-[9px] font-bold uppercase tracking-[0.14em] ${active ? 'text-cyan-300' : 'text-slate-500'}`}>
                    {item.eyebrow}
                  </span>
                  <span className={`mt-0.5 block text-[11.5px] font-semibold leading-snug ${active ? 'text-white light-theme:text-gray-900' : 'text-slate-300 light-theme:text-gray-700'}`}>
                    {item.title}
                  </span>
                  <span className="mt-0.5 block text-[9.5px] text-slate-500">
                    {item.timeMinutes} min · {item.difficulty}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tutorial ? (
          <>
            <div className="mt-4 rounded-xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/[0.08] to-transparent p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300/80">{tutorial.eyebrow}</p>
              <h2 className="mt-1 text-base font-bold leading-snug text-white light-theme:text-gray-900">
                {tutorial.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-300 light-theme:text-gray-700">{tutorial.summary}</p>
              <p className="mt-2 text-[10.5px] text-gray-500">For {tutorial.audience.toLowerCase()}.</p>
            </div>

            <TutorialArticleBody key={tutorial.id} tutorial={tutorial} variant="surface" className="mt-5" />
          </>
        ) : (
          <p className="mt-6 text-sm text-gray-400">The tutorial catalogue is being updated.</p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-black/20 px-4 py-2.5">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackEvent('tutorial_docs_click', {
              tutorial_id: tutorial?.id ?? '',
              source: 'surface',
              url: href,
            });
          }}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 transition hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          Read on documentation.landsurv.ai
        </a>
        {onOpenAgent && cta && (
          <button
            type="button"
            onClick={() => {
              trackEvent('tutorial_agent_click', { tutorial_id: tutorial?.id ?? '' });
              onOpenAgent(cta.agent);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition hover:border-rose-300 hover:bg-rose-500/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-300"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {cta.label}
          </button>
        )}
      </div>
    </div>
  );
};

export default A2UITutorials;
