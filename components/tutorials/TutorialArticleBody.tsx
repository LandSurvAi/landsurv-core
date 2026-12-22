import React, { useId } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  CalendarCheck,
  Clock,
  Info,
  Lightbulb,
  ListChecks,
} from 'lucide-react';
import type {
  Tutorial,
  TutorialCallout,
  TutorialStep,
  TutorialSvgFigureId,
} from '../../data/tutorials/tutorialContent.ts';
import { TUTORIAL_FIGURE_COMPONENTS } from './TutorialFigures.tsx';

export interface TutorialArticleBodyProps {
  tutorial: Tutorial;
  /** `docs` sits inside the documentation article; `surface` is denser. */
  variant?: 'docs' | 'surface';
  className?: string;
}

const formatReviewed = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
};

const calloutStyles: Record<TutorialCallout['tone'], { box: string; icon: string; Icon: React.FC<React.SVGProps<SVGSVGElement>> }> = {
  info: {
    box: 'border-cyan-400/30 bg-cyan-950/25 text-cyan-100 light-theme:border-cyan-600/30 light-theme:bg-cyan-50 light-theme:text-cyan-950',
    icon: 'text-cyan-400',
    Icon: Info,
  },
  tip: {
    box: 'border-emerald-400/30 bg-emerald-950/25 text-emerald-100 light-theme:border-emerald-600/30 light-theme:bg-emerald-50 light-theme:text-emerald-950',
    icon: 'text-emerald-400',
    Icon: Lightbulb,
  },
  warning: {
    box: 'border-cyan-400/30 bg-cyan-950/25 text-cyan-100 light-theme:border-cyan-600/30 light-theme:bg-cyan-50 light-theme:text-cyan-950',
    icon: 'text-cyan-400',
    Icon: AlertTriangle,
  },
};

const Chip: React.FC<{ icon: React.FC<React.SVGProps<SVGSVGElement>>; children: React.ReactNode }> = ({ icon: Icon, children }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-gray-300 light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-700">
    <Icon className="h-3 w-3 opacity-70" aria-hidden="true" />
    {children}
  </span>
);

const StepBlock: React.FC<{ step: TutorialStep; index: number; tutorial: Tutorial; dense: boolean }> = ({
  step,
  index,
  tutorial,
  dense,
}) => {
  const bodyId = `tutorial-${tutorial.id}-step-${step.id}`;
  return (
    <section id={step.id} aria-labelledby={`${bodyId}-title`} className="scroll-mt-28">
      <div className="flex gap-3 sm:gap-4">
        <div className="flex w-7 shrink-0 flex-col items-center sm:w-9">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/10 text-[11px] font-bold text-cyan-300 sm:h-9 sm:w-9 sm:text-sm">
            {index + 1}
          </span>
          <span className="mt-2 w-px flex-1 bg-gradient-to-b from-cyan-400/30 to-transparent" aria-hidden="true" />
        </div>

        <div className={`min-w-0 flex-1 ${dense ? 'pb-7' : 'pb-10'}`}>
          <h2 id={`${bodyId}-title`} className={`${dense ? 'text-base' : 'text-xl'} font-bold tracking-tight text-white light-theme:text-gray-900`}>
            {step.title}
          </h2>
          <p className="mt-1 text-sm font-medium text-cyan-200/80 light-theme:text-cyan-800">{step.summary}</p>

          <div className={`mt-3 space-y-2.5 ${dense ? 'text-[13px]' : 'text-[15px]'} leading-relaxed text-gray-300 light-theme:text-gray-700`}>
            {step.body.map((paragraph, pIndex) => (
              <p key={pIndex}>{paragraph}</p>
            ))}
          </div>

          {step.uiPath && step.uiPath.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-500">Where to click</p>
              <ol className="flex flex-wrap items-center gap-1.5">
                {step.uiPath.map((hop, hopIndex) => (
                  <li key={`${hop}-${hopIndex}`} className="flex items-center gap-1.5">
                    {hopIndex > 0 && <span className="text-gray-600" aria-hidden="true">›</span>}
                    <span className="rounded border border-white/[0.08] bg-slate-900/70 px-2 py-0.5 font-mono text-[10.5px] text-slate-200 light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-800">
                      {hop}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {step.expected && (
            <div className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.03] p-3 light-theme:border-gray-200 light-theme:bg-gray-50">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-400">
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                Expected result
              </p>
              <p className="mt-1 text-xs leading-relaxed text-gray-300 light-theme:text-gray-700">{step.expected}</p>
            </div>
          )}

          {step.callout && (() => {
            const tone = calloutStyles[step.callout.tone];
            const Icon = tone.Icon;
            return (
              <div className={`mt-3 rounded-lg border p-3 ${tone.box}`}>
                <p className="flex items-center gap-1.5 text-xs font-bold">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${tone.icon}`} aria-hidden="true" />
                  {step.callout.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed opacity-90">{step.callout.text}</p>
              </div>
            );
          })()}

          {step.figureIds?.map(figureId => {
            const figure = tutorial.figures.find(item => item.id === figureId);
            if (!figure) return null;
            const Figure = figure.src
              ? undefined
              : TUTORIAL_FIGURE_COMPONENTS[figureId as TutorialSvgFigureId];
            if (!Figure && !figure.src) return null;
            return <TutorialFigureBlock key={figureId} figure={figure} Figure={Figure} />;
          })}
        </div>
      </div>
    </section>
  );
};

const TutorialFigureBlock: React.FC<{
  figure: Tutorial['figures'][number];
  Figure?: React.FC<{ className?: string; titleId: string; descId: string }>;
}> = ({ figure, Figure }) => {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const titleId = `fig-title-${id}`;
  const descId = `fig-desc-${id}`;
  return (
    <figure className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-slate-900/50 p-3 sm:p-4 light-theme:border-gray-200 light-theme:bg-gray-50">
      <div className="mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-500">
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        {figure.title}
        {figure.src && (
          <span className="ml-auto font-medium normal-case tracking-normal text-cyan-300/80">
            Click to enlarge
          </span>
        )}
      </div>
      {figure.src ? (
        <a
          href={figure.src}
          target="_blank"
          rel="noopener noreferrer"
          title="Open full-size screenshot"
          className="mx-auto block w-fit max-w-full"
        >
          <img
            src={figure.src}
            alt={figure.alt}
            decoding="async"
            className="h-auto max-w-full cursor-zoom-in rounded-lg border border-white/[0.08] bg-black/20"
          />
        </a>
      ) : Figure ? (
        <Figure className="h-auto w-full" titleId={titleId} descId={descId} />
      ) : null}
      <figcaption className="mt-3 text-xs leading-relaxed text-gray-400 light-theme:text-gray-600">
        {figure.caption}
      </figcaption>
    </figure>
  );
};

export const TutorialArticleBody: React.FC<TutorialArticleBodyProps> = ({ tutorial, variant = 'docs', className }) => {
  const dense = variant === 'surface';
  return (
    <div className={className}>
      {/* Provenance row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip icon={Clock}>{tutorial.timeMinutes} min</Chip>
        <Chip icon={ListChecks}>{tutorial.difficulty}</Chip>
        <Chip icon={BadgeCheck}>Tested on v{tutorial.testedOnVersion}</Chip>
        <Chip icon={CalendarCheck}>Reviewed {formatReviewed(tutorial.reviewedAt)}</Chip>
      </div>

      {/* Prerequisites */}
      <section aria-labelledby="tutorial-prerequisites" className="mt-5">
        <h2 id="tutorial-prerequisites" className={`${dense ? 'text-sm' : 'text-lg'} font-bold text-white light-theme:text-gray-900`}>
          Before you start
        </h2>
        <ul className="mt-2.5 space-y-2">
          {tutorial.prerequisites.map(item => (
            <li key={item.label} className="flex gap-2 text-xs leading-relaxed text-gray-300 light-theme:text-gray-700">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400/70" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-gray-200 light-theme:text-gray-900">{item.label}.</strong>{' '}
                {item.detail}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Outcome */}
      <section aria-labelledby="tutorial-outcome" className="mt-6">
        <h2 id="tutorial-outcome" className={`${dense ? 'text-sm' : 'text-lg'} font-bold text-white light-theme:text-gray-900`}>
          What you will have
        </h2>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {tutorial.outcome.map(item => (
            <li key={item} className="flex gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-xs leading-relaxed text-gray-300 light-theme:border-gray-200 light-theme:bg-gray-50 light-theme:text-gray-700">
              <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </section>

      {/* Step index */}
      <nav aria-label="Steps in this guide" className="mt-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-gray-500">In this guide</p>
        <ol className="flex flex-wrap gap-1.5">
          {tutorial.steps.map((step, index) => (
            <li key={step.id}>
              <a
                href={`#${step.id}`}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/[0.08] bg-slate-900/60 px-2.5 py-1 text-[11px] text-gray-300 transition hover:border-cyan-400/40 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-700"
              >
                <span className="font-mono text-[9.5px] text-cyan-300/80">{index + 1}</span>
                <span className="truncate">{step.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {/* Steps */}
      <div className="mt-7">
        {tutorial.steps.map((step, index) => (
          <StepBlock key={step.id} step={step} index={index} tutorial={tutorial} dense={dense} />
        ))}
      </div>

      {/* Troubleshooting */}
      <section aria-labelledby="tutorial-troubleshooting" className="mt-2">
        <h2 id="tutorial-troubleshooting" className={`${dense ? 'text-sm' : 'text-lg'} font-bold text-white light-theme:text-gray-900`}>
          If something looks wrong
        </h2>
        <div className="mt-2.5 overflow-x-auto rounded-xl border border-white/[0.08] light-theme:border-gray-200">
          <table className="w-full min-w-[520px] border-collapse text-left text-xs">
            <caption className="sr-only">
              {tutorial.title}: common symptoms, likely causes, and fixes
            </caption>
            <thead className="bg-white/[0.04] text-[10px] uppercase tracking-[0.1em] text-gray-400 light-theme:bg-gray-100">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Symptom</th>
                <th scope="col" className="px-3 py-2 font-semibold">Likely cause</th>
                <th scope="col" className="px-3 py-2 font-semibold">Fix</th>
              </tr>
            </thead>
            <tbody>
              {tutorial.troubleshooting.map(row => (
                <tr key={row.symptom} className="border-t border-white/[0.06] align-top text-gray-300 light-theme:border-gray-200 light-theme:text-gray-700">
                  <td className="px-3 py-2.5 font-medium text-gray-200 light-theme:text-gray-900">{row.symptom}</td>
                  <td className="px-3 py-2.5">{row.likelyCause}</td>
                  <td className="px-3 py-2.5">{row.fix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Coming soon */}
      <section aria-labelledby="tutorial-coming-soon" className="mt-8">
        <h2 id="tutorial-coming-soon" className={`${dense ? 'text-sm' : 'text-lg'} font-bold text-white light-theme:text-gray-900`}>
          Next in the library
        </h2>
        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">
          In review. These are not published guides yet.
        </p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
          {tutorial.comingSoon.map(item => (
            <div
              key={item.id}
              className="rounded-xl border border-dashed border-white/[0.14] bg-white/[0.02] p-3 light-theme:border-gray-300 light-theme:bg-gray-50"
            >
              <span className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-gray-500">{item.category} · Coming soon</span>
              <p className="mt-1 text-xs font-semibold text-gray-200 light-theme:text-gray-900">{item.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-gray-400 light-theme:text-gray-600">{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default TutorialArticleBody;
