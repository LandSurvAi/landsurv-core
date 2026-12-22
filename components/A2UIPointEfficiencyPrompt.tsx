import React, { useContext, useState } from 'react';
import { Check, Gauge, Layers, X, ZoomIn } from 'lucide-react';
import { SettingsContext, type A2UIPointEfficiencyPromptSpec } from '../types.ts';

interface A2UIPointEfficiencyPromptProps {
  spec: A2UIPointEfficiencyPromptSpec;
  onDismiss?: () => void;
}

const chipBase =
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em]';

/**
 * Offered once after a large point import. The switch writes straight to the
 * settings context, so the canvas re-renders in the same frame the user flips
 * it instead of waiting for a chat round trip.
 */
export const A2UIPointEfficiencyPrompt: React.FC<A2UIPointEfficiencyPromptProps> = ({ spec, onDismiss }) => {
  const settingsContext = useContext(SettingsContext);
  const [dismissed, setDismissed] = useState(false);
  const enabled = settingsContext?.settings.pointEfficiencyMode === true;

  if (dismissed) return null;

  const setEnabled = (next: boolean) => {
    settingsContext?.setSettings(prev => ({ ...prev, pointEfficiencyMode: next }));
  };

  const dismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div
      data-testid="a2ui-point-efficiency-prompt"
      className="overflow-hidden rounded-lg border border-amber-400/25 bg-[#08111c]"
    >
      <div className="flex items-start gap-2.5 border-b border-amber-400/15 bg-amber-400/[0.055] px-3 py-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-400/30 bg-amber-400/10 text-amber-300">
          <Gauge className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h4 className="text-[12.5px] font-semibold text-slate-100">Large point cloud loaded</h4>
          <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">
            Point Efficiency Mode collapses crowded points into screen-space dots while zoomed out,
            so pan and zoom stay responsive. Full detail returns as you zoom in.
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className={`${chipBase} border-amber-400/30 bg-amber-400/10 text-amber-200`}>
              <Layers className="h-2.5 w-2.5" />
              {spec.pointCount.toLocaleString()} points
            </span>
            <span className={`${chipBase} border-white/10 bg-white/[0.04] text-slate-400`}>
              <Gauge className="h-2.5 w-2.5" />
              Screen-space dots
            </span>
            <span className={`${chipBase} border-white/10 bg-white/[0.04] text-slate-400`}>
              <ZoomIn className="h-2.5 w-2.5" />
              Auto detail on zoom
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2.5 p-3">
        <div className="flex items-center justify-between gap-3 rounded-md border border-white/[0.09] bg-black/20 px-2.5 py-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[11px] font-medium text-slate-200">Point Efficiency Mode</p>
              <span
                className={`${chipBase} ${
                  enabled
                    ? 'border-amber-300/40 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-slate-400'
                }`}
              >
                {enabled ? 'On' : 'Off'}
              </span>
            </div>
            <p
              className={`mt-0.5 text-[9.5px] ${
                enabled ? 'text-amber-200/90' : 'text-slate-500'
              }`}
            >
              {enabled
                ? 'The canvas is compressing the cloud right now.'
                : 'Every point is rendering at full detail.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Point Efficiency Mode"
            disabled={!settingsContext}
            onClick={() => setEnabled(!enabled)}
            className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 disabled:cursor-not-allowed disabled:opacity-50 ${
              enabled
                ? 'justify-end border-amber-300/60 bg-amber-400/80'
                : 'justify-start border-white/15 bg-white/[0.08]'
            }`}
          >
            <span className="h-3.5 w-3.5 rounded-full bg-white shadow-sm" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[9.5px] leading-snug text-slate-500">
            You can change this any time in Settings or Point Studio.
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={dismiss}
              className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              Not now
            </button>
            {enabled ? (
              <button
                type="button"
                onClick={dismiss}
                className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors"
              >
                <Check className="h-3.5 w-3.5" />
                Done
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEnabled(true);
                  dismiss();
                }}
                disabled={!settingsContext}
                className="black-hole-btn black-hole-btn--neutral black-hole-btn--static inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Gauge className="h-3.5 w-3.5" />
                Enable now
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default A2UIPointEfficiencyPrompt;
