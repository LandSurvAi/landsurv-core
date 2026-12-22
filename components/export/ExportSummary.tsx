import React from 'react';
import type { ExportResultSummary } from '../../types.ts';

interface ExportSummaryProps {
  summary: ExportResultSummary;
  onDone: () => void;
}

/** Post-export summary shown in place of the dialog body. */
const ExportSummary: React.FC<ExportSummaryProps> = ({ summary, onDone }) => {
  const formatLabel = summary.format === 'landxml' ? 'LandXML' : 'DXF';
  const countRows: Array<[string, number]> = [
    ['Points', summary.counts.points],
    ['Lines', summary.counts.lines],
    ['Boundaries', summary.counts.boundaries],
    ['Alignments', summary.counts.alignments],
    ['Surfaces', summary.counts.surfaces],
    ['Triangles', summary.counts.triangles],
  ];
  return (
    <div className="space-y-4" data-testid="export-summary">
      <div>
        <h3 className="text-lg font-semibold text-cyan-300">Export complete</h3>
        <p className="text-sm text-gray-300">
          {summary.fileName} ({formatLabel})
        </p>
        <p className="text-xs text-gray-400">
          This file is not a sealed or stamped deliverable. A licensed professional must review it.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-1 text-sm">
        {countRows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-gray-400">{label}</dt>
            <dd className="text-gray-100 font-mono">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {summary.warnings.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-amber-300">Warnings</h4>
          <ul className="list-disc list-inside text-xs text-amber-200 space-y-0.5">
            {summary.warnings.map((w) => (
              <li key={w.code}>{w.count > 0 ? `${w.count}: ` : ''}{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {summary.unmappedCodes.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-amber-300">Unmapped codes</h4>
          <ul className="list-disc list-inside text-xs text-amber-200 space-y-0.5">
            {summary.unmappedCodes.map((u) => (
              <li key={`${u.code}|${u.layers.join(',')}`}>
                {u.code || '(blank code)'} ({u.count}){u.layers.length > 0 ? ` — ${u.layers.join(', ')}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onDone}
          className="px-4 py-2 text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white rounded-md"
        >
          Done
        </button>
      </div>
    </div>
  );
};

export default ExportSummary;
