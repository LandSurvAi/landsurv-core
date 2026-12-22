import React from 'react';
import type { PennDotMappingReport } from '../../services/pennDotStandard.ts';

interface PennDotMappingSectionProps {
  active: boolean;
  standardName: string;
  report?: PennDotMappingReport;
  /** PennDOT preset codes available for inline mapping. */
  codes?: Array<{ code: string; description?: string }>;
  aliases: Record<string, string>;
  onAliasChange: (rawCode: string, targetCode: string) => void;
  saveAliases: boolean;
  onSaveAliasesChange: (value: boolean) => void;
}

/**
 * Shows the active standard and, when the PennDOT preset is active, the
 * mapped/unmapped counts and inline map-to-code controls. Export is never
 * blocked by unmapped codes.
 */
const PennDotMappingSection: React.FC<PennDotMappingSectionProps> = ({
  active,
  standardName,
  report,
  codes = [],
  aliases,
  onAliasChange,
  saveAliases,
  onSaveAliasesChange,
}) => {
  if (!active) {
    return (
      <p className="text-xs text-gray-400" data-testid="export-standard-note">
        Standard: {standardName}
      </p>
    );
  }
  const groups = report?.groups ?? [];
  const mapped = report?.mapped ?? 0;
  const unmapped = report?.unmapped ?? 0;
  return (
    <section aria-label="PennDOT mapping" className="space-y-2 border border-gray-700 rounded-md p-3 bg-gray-900/40">
      <h4 className="text-sm font-semibold text-cyan-300">PennDOT preset</h4>
      <p className="text-xs text-gray-300" data-testid="penndot-counts">
        {mapped} mapped, {unmapped} unmapped
      </p>
      {groups.length > 0 && (
        <ul className="space-y-2">
          {groups.map((group) => {
            const key = `${group.code}|${group.layer ?? ''}`;
            const selectId = `penndot-map-${key}`;
            return (
              <li key={key} className="text-xs text-gray-300 flex flex-wrap items-center gap-2 justify-between">
                <span>
                  <span className="font-mono text-gray-200">{group.code || '(blank code)'}</span>
                  {group.layer ? <span className="text-gray-500"> on {group.layer}</span> : null} ({group.count})
                </span>
                <label htmlFor={selectId} className="sr-only">
                  Map {group.code || 'blank code'} to PennDOT code
                </label>
                <select
                  id={selectId}
                  aria-label={`Map ${group.code || 'blank code'} to PennDOT code`}
                  value={aliases[group.code] ?? ''}
                  onChange={(e) => onAliasChange(group.code, e.target.value)}
                  className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-xs"
                >
                  <option value="">Map to code…</option>
                  {codes.map((code) => (
                    <option key={code.code} value={code.code}>
                      {code.code}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] text-gray-500">
        Unmapped items keep their original layer and are listed in the result summary.
      </p>
      <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
        <input
          type="checkbox"
          checked={saveAliases}
          onChange={(e) => onSaveAliasesChange(e.target.checked)}
          className="h-4 w-4 rounded bg-gray-800 border-gray-600 text-cyan-500 focus:ring-cyan-500"
        />
        Save mappings as aliases
      </label>
    </section>
  );
};

export default PennDotMappingSection;
