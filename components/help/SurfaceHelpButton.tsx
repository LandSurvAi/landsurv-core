import React from 'react';
import { HelpCircle } from 'lucide-react';
import { openHelpTopic, type HelpOpenSource } from '../../services/helpSurfaces.ts';

interface SurfaceHelpButtonProps {
  topicId: string;
  source: HelpOpenSource;
  /** Accessible name. */
  label: string;
  /** Native tooltip. */
  title?: string;
  testId?: string;
  className?: string;
}

const DEFAULT_CLASS =
  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.03] text-stone-400 transition-colors hover:border-white/30 hover:bg-white/[0.08] hover:text-stone-100 surface-light:border-gray-300 surface-light:bg-white surface-light:text-gray-500 surface-light:hover:border-gray-400 surface-light:hover:bg-gray-100 surface-light:hover:text-gray-800';

/**
 * Shared icon-only help trigger. Surfaces that want a local guide entry point
 * use this rather than their own button, so the affordance stays consistent.
 */
export const SurfaceHelpButton: React.FC<SurfaceHelpButtonProps> = ({
  topicId,
  source,
  label,
  title,
  testId,
  className = DEFAULT_CLASS,
}) => (
  <button
    type="button"
    data-no-drag
    data-testid={testId}
    aria-label={label}
    title={title ?? label}
    onClick={() => openHelpTopic(topicId, source)}
    className={className}
  >
    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
  </button>
);

export default SurfaceHelpButton;
