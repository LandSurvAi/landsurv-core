import React from 'react';
import type { ExportFormat } from '../../types.ts';

interface ExportFormatTabsProps {
  format: ExportFormat;
  onChange: (format: ExportFormat) => void;
  disabled?: boolean;
  /** Legacy DXF-only wrapper hides the selector. */
  hidden?: boolean;
}

/**
 * Format selector for the shared export dialog. IFC is shown disabled until
 * Phase 2.
 */
const ExportFormatTabs: React.FC<ExportFormatTabsProps> = ({ format, onChange, disabled, hidden }) => {
  if (hidden) return null;
  const tabClass = (active: boolean) =>
    `px-3 py-2 text-sm font-semibold rounded-md border transition-colors ${
      active
        ? 'bg-cyan-600 border-cyan-500 text-white'
        : 'bg-gray-700 border-gray-600 text-gray-200 hover:bg-gray-600'
    }`;

  return (
    <div>
      <span className="block text-sm font-medium text-gray-400 mb-2" id="export-format-label">Format</span>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby="export-format-label">
        <button
          type="button"
          aria-pressed={format === 'dxf'}
          disabled={disabled}
          onClick={() => onChange('dxf')}
          className={tabClass(format === 'dxf')}
        >
          DXF
        </button>
        <button
          type="button"
          aria-pressed={format === 'landxml'}
          disabled={disabled}
          onClick={() => onChange('landxml')}
          className={tabClass(format === 'landxml')}
        >
          LandXML
        </button>
        <button
          type="button"
          disabled
          title="IFC 4.3 export is planned for Phase 2."
          className="px-3 py-2 text-sm font-semibold rounded-md border border-gray-700 bg-gray-800 text-gray-500 cursor-not-allowed"
        >
          IFC — Phase 2
        </button>
      </div>
    </div>
  );
};

export default ExportFormatTabs;
