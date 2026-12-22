import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronRight,
  ExternalLink,
  Info,
  Lightbulb,
  Lock,
} from 'lucide-react';
import {
  getHelpTopic,
  helpDocUrl,
  helpTopicVersionLabel,
  isHelpTopicCurrent,
  type HelpBlock,
  type HelpRecordingChapter,
} from '../../data/help/helpContent.ts';
import { APP_VERSION } from '../../utils/appVersion.ts';
import { trackEvent } from '../../utils/analytics.ts';
import { HelpFallbackSurface } from './HelpFallbackSurface.tsx';

interface HelpTopicSurfaceProps {
  topicId: string;
  /** Navigate to another help topic (related chips). */
  onOpenTopic?: (topicId: string) => void;
  /** Open the searchable guide index (used by the missing-topic fallback). */
  onBrowseIndex?: () => void;
}

/*
 * Guides read like a printed field manual: warm charcoal ground, off-white
 * prose, and hierarchy carried by type weight rather than neon accents.
 * Amber is reserved for warnings so it keeps its meaning.
 */
const CALLOUT_STYLES = {
  info: {
    panel: 'border-white/10 bg-white/[0.035] surface-light:border-gray-300 surface-light:bg-gray-50',
    icon: 'text-stone-300 surface-light:text-gray-600',
    title: 'text-stone-100 surface-light:text-gray-800',
    Icon: Info,
  },
  tip: {
    panel: 'border-white/[0.14] bg-white/[0.055] surface-light:border-gray-300 surface-light:bg-gray-100',
    icon: 'text-stone-200 surface-light:text-gray-700',
    title: 'text-stone-50 surface-light:text-gray-900',
    Icon: Lightbulb,
  },
  warning: {
    panel: 'border-amber-400/30 bg-amber-400/[0.07] surface-light:border-amber-300 surface-light:bg-amber-50',
    icon: 'text-amber-300 surface-light:text-amber-700',
    title: 'text-amber-100 surface-light:text-amber-900',
    Icon: AlertTriangle,
  },
} as const;

const blockTitle = (title?: string) =>
  title ? (
    <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400 surface-light:text-gray-500">
      {title}
    </h3>
  ) : null;

const renderBlock = (
  block: HelpBlock,
  index: number,
  onOpenTopic?: (topicId: string) => void,
) => {
  switch (block.kind) {
    case 'prose':
      return (
        <section key={`prose-${index}`} className="space-y-1.5">
          {blockTitle(block.title)}
          {block.paragraphs.map(paragraph => (
            <p
              key={paragraph}
              className="text-xs leading-relaxed text-stone-100 surface-light:text-gray-700"
            >
              {paragraph}
            </p>
          ))}
        </section>
      );

    case 'checklist':
      return (
        <section key={`checklist-${index}`} className="space-y-1.5">
          {blockTitle(block.title)}
          <ul className="space-y-1.5">
            {block.items.map(item => (
              <li key={item} className="flex items-start gap-2">
                <Check
                  className="mt-[2px] h-3.5 w-3.5 shrink-0 text-stone-300 surface-light:text-gray-600"
                  aria-hidden="true"
                />
                <span className="text-xs leading-relaxed text-stone-100 surface-light:text-gray-700">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </section>
      );

    case 'callout': {
      const styles = CALLOUT_STYLES[block.tone];
      const Icon = styles.Icon;
      return (
        <section
          key={`callout-${index}`}
          className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${styles.panel}`}
        >
          <Icon className={`mt-[2px] h-3.5 w-3.5 shrink-0 ${styles.icon}`} aria-hidden="true" />
          <div className="min-w-0">
            <p className={`text-[10px] font-bold uppercase tracking-[0.1em] ${styles.title}`}>
              {block.title}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-stone-100 surface-light:text-gray-800">
              {block.text}
            </p>
          </div>
        </section>
      );
    }

    case 'steps':
      return (
        <section key={`steps-${index}`} className="space-y-1.5">
          {blockTitle(block.title)}
          <ol className="space-y-2.5">
            {block.steps.map((step, stepIndex) => (
              <li key={step.title} className="flex items-start gap-2.5">
                <span className="mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] font-mono text-[9.5px] font-bold text-stone-200 surface-light:border-gray-300 surface-light:bg-gray-100 surface-light:text-gray-700">
                  {stepIndex + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-stone-50 surface-light:text-gray-900">
                    {step.title}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-stone-300 surface-light:text-gray-600">
                    {step.detail}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      );

    case 'related': {
      const topics = block.topicIds
        .map(topicId => getHelpTopic(topicId))
        .filter((topic): topic is NonNullable<typeof topic> => Boolean(topic));
      if (topics.length === 0) return null;
      return (
        <section key={`related-${index}`} className="space-y-1.5">
          {blockTitle(block.title ?? 'Related guides')}
          <div className="flex flex-wrap gap-1.5">
            {topics.map(topic =>
              onOpenTopic ? (
                <button
                  key={topic.id}
                  type="button"
                  data-no-drag
                  data-testid={`help-topic-related-${topic.id}`}
                  onClick={() => onOpenTopic(topic.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold text-stone-200 transition-colors hover:border-white/30 hover:bg-white/[0.08] hover:text-white surface-light:border-gray-300 surface-light:bg-gray-50 surface-light:text-gray-700 surface-light:hover:bg-gray-100 surface-light:hover:text-gray-900"
                >
                  {topic.title}
                  <ChevronRight className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              ) : (
                <span
                  key={topic.id}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] text-stone-300 surface-light:border-gray-300 surface-light:bg-gray-50 surface-light:text-gray-700"
                >
                  {topic.title}
                </span>
              ),
            )}
          </div>
        </section>
      );
    }

    default:
      return null;
  }
};

export const HelpChapterRow: React.FC<{ chapter: HelpRecordingChapter }> = ({ chapter }) => {
  const live = Boolean(chapter.videoUrl);
  const content = (
    <>
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-stone-400 surface-light:border-gray-300 surface-light:bg-gray-50">
        {live ? (
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium leading-snug text-stone-200 surface-light:text-gray-700">
          {chapter.title}
        </span>
        {chapter.description && (
          <span className="mt-0.5 block text-[10px] leading-snug text-stone-400 surface-light:text-gray-500">
            {chapter.description}
          </span>
        )}
      </span>
      <span className="shrink-0 text-[9.5px] font-semibold text-stone-500 surface-light:text-gray-500">
        {live ? chapter.durationLabel ?? 'Watch' : 'Recording coming soon'}
      </span>
    </>
  );

  if (live) {
    return (
      <a
        data-testid={`help-topic-chapter-${chapter.id}`}
        href={chapter.videoUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5 text-left transition-colors hover:border-white/25 hover:bg-white/[0.06] surface-light:border-gray-200 surface-light:bg-gray-50 surface-light:hover:border-gray-400 surface-light:hover:bg-gray-100"
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      disabled
      data-testid={`help-topic-chapter-${chapter.id}`}
      className="flex w-full cursor-not-allowed items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.015] px-2 py-1.5 text-left opacity-60 surface-light:border-gray-200 surface-light:bg-gray-50"
    >
      {content}
    </button>
  );
};

/**
 * One generic renderer for every help topic. Content comes from the registry;
 * this component never special-cases a topic id.
 */
export const HelpTopicSurface: React.FC<HelpTopicSurfaceProps> = ({
  topicId,
  onOpenTopic,
  onBrowseIndex,
}) => {
  const topic = getHelpTopic(topicId);

  if (!topic) {
    return (
      <HelpFallbackSurface
        missingTopicId={topicId}
        onBrowseGuides={onBrowseIndex}
      />
    );
  }

  const docUrl = helpDocUrl(topic.doc.slug);
  const current = isHelpTopicCurrent(topic, APP_VERSION);
  const chapters = topic.chapters ?? [];

  return (
    <div
      data-testid="help-topic-surface"
      className="space-y-3.5 p-3.5 text-stone-200 surface-light:text-gray-800"
    >
      <header className="space-y-1.5 border-b border-white/10 pb-3 surface-light:border-gray-200">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-stone-400 surface-light:text-gray-500">
            {topic.eyebrow}
          </p>
          <p className="shrink-0 font-mono text-[8.5px] text-stone-500 surface-light:text-gray-500">
            Reviewed {topic.reviewedAt}
          </p>
        </div>
        <h2 className="text-sm font-semibold tracking-tight text-stone-50 surface-light:text-gray-900">
          {topic.title}
        </h2>
        <p className="text-[11.5px] leading-relaxed text-stone-300 surface-light:text-gray-600">
          {topic.summary}
        </p>
      </header>

      {!current && (
        <div
          data-testid="help-topic-stale-warning"
          className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.07] px-3 py-2.5 surface-light:border-amber-300 surface-light:bg-amber-50"
        >
          <AlertTriangle
            className="mt-[2px] h-3.5 w-3.5 shrink-0 text-amber-300 surface-light:text-amber-700"
            aria-hidden="true"
          />
          <p className="text-[11.5px] leading-relaxed text-amber-100 surface-light:text-amber-900">
            This guide was written for {helpTopicVersionLabel(topic)}. The app is now {APP_VERSION},
            so some controls may have moved. The documentation link is kept current.
          </p>
        </div>
      )}

      <div data-testid="help-topic-blocks" className="space-y-3.5">
        {topic.blocks.map((block, index) => renderBlock(block, index, onOpenTopic))}
      </div>

      {chapters.length > 0 && (
        <section data-testid="help-topic-recordings" className="space-y-1.5">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-400 surface-light:text-gray-500">
            Recordings
          </h3>
          <div className="space-y-1">
            {chapters.map(chapter => (
              <HelpChapterRow key={chapter.id} chapter={chapter} />
            ))}
          </div>
          {chapters.every(chapter => !chapter.videoUrl) && (
            <p className="text-[9.5px] text-stone-500 surface-light:text-gray-500">
              Recordings are being produced. The written steps above are complete.
            </p>
          )}
        </section>
      )}

      <a
        data-testid="help-topic-docs-link"
        href={docUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() =>
          trackEvent('help_docs_clicked', {
            topic_id: topic.id,
            doc_slug: topic.doc.slug,
          })
        }
        className="black-hole-btn black-hole-btn--neutral flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-semibold text-white transition-colors"
      >
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        {topic.doc.label ?? 'Read the full guide'}
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
        <span className="sr-only">(opens documentation.landsurv.ai in a new tab)</span>
      </a>
    </div>
  );
};

export default HelpTopicSurface;
