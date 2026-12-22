import React, { useMemo, useState } from 'react';
import type {
  LsaiAwarenessEventKind,
  LsaiAwarenessObservation,
  LsaiAwarenessOffer,
} from '../types.ts';

export interface LsaiAwarenessCardProps {
  observation: LsaiAwarenessObservation;
  /** `card` is the floating Quick Thought; `inline` is the chat message block. */
  mode?: 'card' | 'inline';
  visibleOffers?: number;
  disabled?: boolean;
  onOffer: (offer: LsaiAwarenessOffer) => void;
  onIntent: (intent: string) => void;
  onMute: () => void;
  onOpenConversation?: () => void;
}

// Keep the intent ask inside the supported scope. LSAI should not propose
// deliverable workflows the app cannot actually finish.
const INTENT_CHIPS = [
  'Upload points',
  'Manage point lists',
  'Fetch county parcels',
  'Fetch FEMA flood',
  'Fetch soils',
  'Generate contours',
] as const;

const EVENT_LABELS: Record<LsaiAwarenessEventKind, string> = {
  'aoi.held': 'you held an AOI',
  'aoi.released': 'you released an AOI',
  'aoi.replaced': 'the active AOI changed',
  upload: 'new points or files landed',
  'deed.boundary': 'a deed or boundary was processed',
  'projection.location': 'the project location was resolved',
  'analysis.result': 'an analysis result landed',
  idle: 'the workspace went quiet',
  'agent.edit': 'an agent changed the drawing',
  'cold.start': 'the workspace is empty',
};

const chipClass =
  'shrink-0 rounded-md border border-white/15 bg-white/[0.04] px-2 py-1 text-left text-[10px] font-semibold text-white/80 transition-colors hover:border-cyan-300/45 hover:bg-cyan-400/[0.10] hover:text-white disabled:cursor-not-allowed disabled:opacity-50';

const stackedRowClass =
  'group flex w-full items-center gap-2 rounded-md border border-white/15 bg-white/[0.035] px-2 py-1.5 text-left text-[11px] font-medium leading-snug text-white/85 transition-colors hover:border-cyan-300/40 hover:bg-cyan-400/[0.08] disabled:cursor-not-allowed disabled:opacity-50';

export const LsaiAwarenessCard: React.FC<LsaiAwarenessCardProps> = ({
  observation,
  mode = 'card',
  visibleOffers = 3,
  disabled = false,
  onOffer,
  onIntent,
  onMute,
  onOpenConversation,
}) => {
  const [whyOpen, setWhyOpen] = useState(false);
  const [intentOpen, setIntentOpen] = useState(false);

  const { primary, overflow } = useMemo(() => {
    const available = observation.offers.filter(offer => offer.available);
    const firstCount = Math.max(2, Math.min(5, visibleOffers));
    return {
      primary: available.slice(0, firstCount),
      overflow: available.slice(firstCount),
    };
  }, [observation.offers, visibleOffers]);

  const whyFacts = observation.facts.slice(0, 3);
  // Cold start is the one card that leads with the intent ask; its upload and
  // grounding offers sit in the overflow row instead of above the form.
  const isColdStart =
    observation.kind === 'cold.start' && observation.offers.some(offer => offer.id === 'intent');
  const showIntentForm = intentOpen || isColdStart;
  const defineAoiOffer = observation.offers.find(
    offer => offer.id === 'define-aoi' && offer.available,
  );
  const submitIntent = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    setIntentOpen(false);
    onIntent(trimmed);
  };
  // Cold start uses the stacked presentation the user prefers: one full-width
  // row per action, with Define an AOI leading the list.
  const coldStartRows = isColdStart
    ? [
        ...(defineAoiOffer
          ? [{
              key: defineAoiOffer.id,
              label: defineAoiOffer.label,
              testId: `lsai-awareness-offer-${defineAoiOffer.id}`,
              onClick: () => onOffer(defineAoiOffer),
            }]
          : []),
        ...INTENT_CHIPS.map(label => ({
          key: label,
          label,
          testId: `lsai-awareness-intent-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          onClick: () => submitIntent(label),
        })),
      ]
    : [];

  const renderOfferChip = (offer: LsaiAwarenessOffer) => (
    <button
      key={offer.id}
      type="button"
      data-no-drag
      data-testid={`lsai-awareness-offer-${offer.id}`}
      disabled={disabled}
      title={offer.label}
      onClick={() => {
        if (offer.id === 'intent') {
          setIntentOpen(true);
          setWhyOpen(false);
          return;
        }
        onOffer(offer);
      }}
      className={chipClass}
    >
      <span className="block max-w-[190px] truncate">{offer.label}</span>
    </button>
  );

  return (
    <section
      data-testid={mode === 'inline' ? 'lsai-awareness-inline' : 'lsai-awareness-card'}
      aria-live="polite"
      className={
        mode === 'inline'
          ? 'mt-2 rounded-lg border border-cyan-300/20 bg-cyan-400/[0.035] px-2.5 py-2'
          : 'rounded-md border border-cyan-300/20 bg-cyan-400/[0.035] px-2.5 py-2'
      }
    >
      <p className="text-[11px] leading-snug text-white/78">{observation.text}</p>

      <button
        type="button"
        data-no-drag
        data-testid="lsai-awareness-why-toggle"
        aria-expanded={whyOpen}
        onClick={() => setWhyOpen(open => !open)}
        className="mt-1 text-[9px] font-semibold text-cyan-200/65 underline-offset-2 transition-colors hover:text-cyan-100 hover:underline"
      >
        why?
      </button>

      {whyOpen && (
        <div
          data-testid="lsai-awareness-why"
          className="mt-1.5 space-y-0.5 rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1.5 text-[9.5px] leading-snug text-white/60"
        >
          {whyFacts.map((fact, index) => (
            <div key={`${fact.label}-${index}`} className="flex gap-1.5">
              <span className="shrink-0 font-semibold text-white/45">{fact.label}</span>
              <span className="min-w-0 truncate text-white/70" title={fact.value}>{fact.value}</span>
            </div>
          ))}
          {observation.why && <div className="pt-0.5 text-cyan-200/60">{observation.why}</div>}
          <div className="pt-0.5 text-white/35">
            {EVENT_LABELS[observation.kind]} · {new Date(observation.createdAt).toLocaleTimeString([], { hour12: false })}
          </div>
        </div>
      )}

      {!showIntentForm && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {primary.map(renderOfferChip)}
          </div>
          {overflow.length > 0 && (
            <div
              data-testid="lsai-awareness-offer-scroll"
              tabIndex={0}
              className="mt-1.5 flex gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5 [scrollbar-width:thin]"
              aria-label="More LSAI offers"
            >
              {overflow.map(renderOfferChip)}
            </div>
          )}
        </>
      )}

      {showIntentForm && (
        <div data-testid="lsai-awareness-intent" className="mt-2 space-y-1.5">
          <p data-testid="lsai-awareness-intent-prompt" className="text-[9.5px] text-white/55">
            {isColdStart ? 'Before we draw anything — what are we working on?' : 'What are we working on?'}
          </p>
          {isColdStart ? (
            <div
              data-testid="lsai-awareness-cold-start-list"
              data-visible-rows="3"
              tabIndex={0}
              className="flex max-h-[6.75rem] flex-col gap-1 overflow-y-auto overscroll-y-contain pb-0.5 pr-0.5 [scrollbar-width:thin]"
              aria-label="Cold-start choices, scroll for more"
            >
              {coldStartRows.map((row, index) => (
                <button
                  key={row.key}
                  type="button"
                  data-no-drag
                  data-testid={row.testId}
                  disabled={disabled}
                  onClick={row.onClick}
                  className={stackedRowClass}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border border-white/20 bg-white/[0.06] font-mono text-[8px] font-bold text-white/85">
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className="line-clamp-2 min-w-0 flex-1">{row.label}</span>
                  <span aria-hidden="true" className="shrink-0 text-white/35 transition-colors group-hover:text-white">
                    ›
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {INTENT_CHIPS.map(label => (
                <button
                  key={label}
                  type="button"
                  data-no-drag
                  data-testid={`lsai-awareness-intent-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  disabled={disabled}
                  onClick={() => submitIntent(label)}
                  className={chipClass}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <p data-testid="lsai-awareness-intent-hint" className="text-[9.5px] text-white/35">
            or ask below
          </p>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5">
        {onOpenConversation ? (
          <button
            type="button"
            data-no-drag
            onClick={onOpenConversation}
            className="text-[9px] font-medium text-white/40 transition-colors hover:text-white"
          >
            Open conversation →
          </button>
        ) : <span />}
        <button
          type="button"
          data-no-drag
          data-testid="lsai-awareness-mute"
          onClick={onMute}
          className="text-[9px] font-medium text-white/35 transition-colors hover:text-white/70"
        >
          LSAI will stop noticing things
        </button>
      </div>
    </section>
  );
};

export default LsaiAwarenessCard;
