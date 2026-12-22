import React, { useState } from 'react';
import type { AgentType } from '../types.ts';

export type WorkflowQuickThoughtAttention = 'active' | 'away' | 'complete';

export interface WorkflowQuickThoughtStep {
  id: string;
  label: string;
  status: 'complete' | 'current' | 'pending';
}

export interface WorkflowQuickThoughtActionPrompt {
  label: string;
  placeholder?: string;
  submitLabel?: string;
  /** Receives the trimmed feedback; an empty string means no note. */
  onSubmit: (feedback: string) => void;
}

export interface WorkflowQuickThoughtAction {
  label: string;
  /** Stable test id for the extra action button. */
  testId?: string;
  tone?: 'default' | 'emerald' | 'fuchsia';
  onClick?: () => void;
  /** When set, the action first reveals a one-line feedback prompt. */
  prompt?: WorkflowQuickThoughtActionPrompt;
}

export interface WorkflowQuickThoughtNotice {
  key: string;
  title: string;
  /** Agent whose workflow this proposition belongs to. */
  ownerAgent?: AgentType;
  /** A2UI surface this generation proposition represents, when applicable. */
  surface?: 'visual-qa' | 'point-efficiency';
  attention: WorkflowQuickThoughtAttention;
  progressLabel: string;
  summary: string;
  steps: WorkflowQuickThoughtStep[];
  actionLabel: string;
  onAction: () => void;
  /** Use the recessed black-hole control chrome for this workflow's actions. */
  actionAppearance?: 'default' | 'black-hole';
  /** Optional second choice shown beside the primary action. */
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  /** Runs the welcome-screen edge chase around the secondary action. */
  secondaryActionFlare?: boolean;
  /** Extra persistent actions (e.g. Visual QA Refine). */
  actions?: WorkflowQuickThoughtAction[];
  onDismiss?: () => void;
}

const VisualQaGlyph: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    {...props}
    data-testid="visual-qa-glyph"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.8 12c1.5-3.4 4.9-5.8 9.2-5.8s7.7 2.4 9.2 5.8c-1.5 3.4-4.9 5.8-9.2 5.8S4.3 15.4 2.8 12Z" />
    <circle cx="12" cy="12" r="2.7" />
    <path d="M12 2.7v2.4M12 18.9v2.4M2.7 12h2.4M18.9 12h2.4" />
  </svg>
);

const ACTION_TONE_STYLES: Record<NonNullable<WorkflowQuickThoughtAction['tone']>, string> = {
  default:
    'border-white/15 bg-white/[0.03] text-white/70 hover:border-white/30 hover:bg-white/[0.06] hover:text-white',
  emerald: 'border-emerald-400/35 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20',
  fuchsia: 'border-fuchsia-400/35 bg-fuchsia-400/10 text-fuchsia-100 hover:bg-fuchsia-400/20',
};

const BLACK_HOLE_ACTION_TONES: Record<NonNullable<WorkflowQuickThoughtAction['tone']>, string> = {
  default: 'black-hole-btn black-hole-btn--neutral black-hole-btn--static text-white',
  emerald: 'black-hole-btn black-hole-btn--emerald text-emerald-100',
  fuchsia: 'black-hole-btn black-hole-btn--violet text-fuchsia-100',
};

const ATTENTION_STYLES: Record<
  WorkflowQuickThoughtAttention,
  { box: string; badge: string; action: string }
> = {
  active: {
    box: 'border-cyan-400/25 bg-cyan-400/[0.05]',
    badge: 'text-cyan-300',
    action: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-100 hover:bg-cyan-400/20',
  },
  away: {
    box: 'border-amber-400/30 bg-amber-400/[0.06]',
    badge: 'text-amber-300',
    action: 'border-amber-400/45 bg-amber-400/15 text-amber-50 hover:bg-amber-400/25',
  },
  complete: {
    box: 'border-emerald-400/30 bg-emerald-400/[0.06]',
    badge: 'text-emerald-300',
    action: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/20',
  },
};

/**
 * Compact workflow status shown in the Quick Thought bubble. The same card is
 * used for the next-step nudge, the "you stepped away" reminder, and the
 * completed state so the flow is never silently forgotten.
 */
export const WorkflowQuickThought: React.FC<{ notice: WorkflowQuickThoughtNotice }> = ({
  notice,
}) => {
  const styles = ATTENTION_STYLES[notice.attention];
  const [promptedActionKey, setPromptedActionKey] = useState<string | null>(null);
  const [promptFeedback, setPromptFeedback] = useState('');
  const promptedAction = promptedActionKey
    ? notice.actions?.find(action => (action.testId ?? action.label) === promptedActionKey && action.prompt)
    : undefined;
  const closePrompt = () => {
    setPromptedActionKey(null);
    setPromptFeedback('');
  };
  const isVisualQa = notice.surface === 'visual-qa';
  const isBlackHole = notice.actionAppearance === 'black-hole';
  const primaryActionClass = isBlackHole
    ? 'black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-white transition-colors'
    : `inline-flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${styles.action}`;
  const secondaryActionClass = isBlackHole
    ? 'black-hole-btn black-hole-btn--neutral black-hole-btn--static relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md px-2 py-1 text-[10px] font-semibold text-white transition-colors'
    : 'shrink-0 rounded-md border border-white/15 bg-white/[0.03] px-2 py-1 text-[10px] font-semibold text-white/70 transition-colors hover:border-white/30 hover:bg-white/[0.06] hover:text-white';

  return (
    <div
      data-testid="workflow-quick-thought"
      data-attention={notice.attention}
      className={`mt-1 rounded-lg border px-2.5 py-2 ${
        isBlackHole
          ? 'border-cyan-400/20 bg-[#05080d] shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_18px_40px_-30px_rgba(0,0,0,0.95)]'
          : styles.box
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`flex min-w-0 items-center gap-1.5 ${styles.badge}`}>
          {isVisualQa && <VisualQaGlyph className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate text-[9px] font-bold uppercase tracking-[0.14em]">{notice.title}</span>
        </span>
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-white/45">
          {notice.progressLabel}
        </span>
      </div>

      <div className="mt-1.5 space-y-1">
        {notice.steps.map((step, index) => {
          const isComplete = step.status === 'complete';
          const isCurrent = step.status === 'current';
          return (
            <div key={step.id} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border font-mono text-[8px] font-bold ${
                  isComplete
                    ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                    : isCurrent
                      ? 'border-white/45 bg-white/[0.10] text-white'
                      : 'border-white/15 bg-transparent text-white/35'
                }`}
              >
                {isComplete ? '✓' : index + 1}
              </span>
              <span
                className={`text-[10.5px] leading-tight ${
                  isCurrent ? 'font-semibold text-white' : isComplete ? 'text-white/75' : 'text-white/40'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[10.5px] leading-snug text-white/65">{notice.summary}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-no-drag
          onClick={notice.onAction}
          className={primaryActionClass}
        >
          <span className="truncate">{notice.actionLabel}</span>
          <span aria-hidden="true">→</span>
        </button>
        {notice.secondaryActionLabel && notice.onSecondaryAction && (
          <button
            type="button"
            data-no-drag
            data-testid="workflow-quick-thought-secondary"
            onClick={notice.onSecondaryAction}
            className={secondaryActionClass}
            style={notice.secondaryActionFlare ? { overflow: 'visible' } : undefined}
          >
            {notice.secondaryActionFlare && <span className="free-cad-chase" aria-hidden="true" />}
            <span className="relative z-10">{notice.secondaryActionLabel}</span>
          </button>
        )}
        {notice.actions?.map(action => (
          <button
            key={action.testId ?? action.label}
            type="button"
            data-no-drag
            data-testid={action.testId}
            onClick={() => {
              if (action.prompt) {
                setPromptedActionKey(action.testId ?? action.label);
                setPromptFeedback('');
                return;
              }
              closePrompt();
              action.onClick?.();
            }}
            className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
              isBlackHole
                ? BLACK_HOLE_ACTION_TONES[action.tone ?? 'default']
                : `border ${ACTION_TONE_STYLES[action.tone ?? 'default']}`
            }`}
          >
            {action.label}
          </button>
        ))}
        {notice.onDismiss && (
          <button
            type="button"
            data-no-drag
            onClick={notice.onDismiss}
            className={
              isBlackHole
                ? 'black-hole-btn black-hole-btn--neutral black-hole-btn--static shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold text-white/70 transition-colors'
                : 'shrink-0 rounded-md border border-white/10 px-2 py-1 text-[10px] font-semibold text-white/45 transition-colors hover:border-white/25 hover:text-white/80'
            }
          >
            Not now
          </button>
        )}
      </div>
      {promptedAction?.prompt && (
        <form
          data-testid="workflow-action-prompt"
          onSubmit={event => {
            event.preventDefault();
            const feedback = promptFeedback.trim();
            const prompt = promptedAction.prompt;
            closePrompt();
            prompt?.onSubmit(feedback);
          }}
          className={`mt-2 space-y-1.5 rounded-md border p-2 ${
            isBlackHole ? 'border-white/10 bg-[#03060a]' : 'border-emerald-400/30 bg-black/25'
          }`}
        >
          <label
            htmlFor="workflow-action-prompt-input"
            className="block text-[9px] font-semibold uppercase tracking-[0.1em] text-emerald-300"
          >
            {promptedAction.prompt.label}
          </label>
          <div className="flex gap-1.5">
            <input
              id="workflow-action-prompt-input"
              data-testid="workflow-action-prompt-input"
              type="text"
              value={promptFeedback}
              onChange={event => setPromptFeedback(event.target.value)}
              placeholder={promptedAction.prompt.placeholder}
              autoFocus
              autoComplete="off"
              className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[10px] text-white placeholder:text-white/35 focus:border-emerald-400/60 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="workflow-action-prompt-submit"
              className={`shrink-0 rounded px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.07em] transition-colors ${
                isBlackHole
                  ? 'black-hole-btn black-hole-btn--emerald text-emerald-100'
                  : 'border border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
              }`}
            >
              {promptedAction.prompt.submitLabel ?? 'Run'}
            </button>
            <button
              type="button"
              data-testid="workflow-action-prompt-cancel"
              onClick={closePrompt}
              className={`shrink-0 rounded px-2 py-1 text-[9.5px] transition-colors ${
                isBlackHole
                  ? 'black-hole-btn black-hole-btn--neutral text-white/70'
                  : 'border border-white/10 text-white/50 hover:border-white/25 hover:text-white/80'
              }`}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default WorkflowQuickThought;
