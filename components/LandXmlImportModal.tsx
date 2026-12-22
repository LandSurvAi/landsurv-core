import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpTrayIcon, XMarkIcon } from './icons.tsx';
import {
  parseLandXmlDocument,
  type LandXmlParseResult,
} from '../services/landXml/parse.ts';
import {
  linearUnitFromLandXml,
  type LandXmlIssueCount,
} from '../services/landXml/types.ts';

export interface LandXmlImportSummary {
  fileName: string;
  points: number;
  pointListName?: string;
  boundaries: number;
  centerlines: number;
  surfaces: number;
  warnings: LandXmlIssueCount[];
}

export interface LandXmlImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (parsed: LandXmlParseResult, fileName: string) => LandXmlImportSummary;
  projectEpsg?: number | string | null;
  projectLinearUnit?: string;
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

function collectMismatchWarnings(
  parsed: LandXmlParseResult,
  projectEpsg: number | string | null | undefined,
  projectLinearUnit: string | undefined,
): string[] {
  const warnings: string[] = [];
  const meta = parsed.document.metadata;
  const fileUnit = linearUnitFromLandXml(meta.units.linearUnit);
  if (projectLinearUnit && fileUnit && fileUnit !== projectLinearUnit) {
    warnings.push(
      `File units (${meta.units.linearUnit}) differ from project units (${projectLinearUnit}). Coordinates are imported as written; no conversion is applied.`,
    );
  }
  const fileEpsg = meta.coordinateSystem?.epsgCode;
  if (projectEpsg != null && fileEpsg != null && String(fileEpsg) !== String(projectEpsg)) {
    warnings.push(
      `File coordinate system (EPSG:${fileEpsg}) differs from the project (EPSG:${projectEpsg}). Coordinates are imported as written; review the reference system before use.`,
    );
  }
  return warnings;
}

/**
 * LandXML import dialog. Parses the chosen file, shows the counts, skipped
 * elements and unit/CRS mismatch warnings, then waits for explicit confirmation
 * before any session state changes. A successful import shows a result summary.
 */
const LandXmlImportModal: React.FC<LandXmlImportModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  projectEpsg = null,
  projectLinearUnit,
}) => {
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<LandXmlParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LandXmlImportSummary | null>(null);
  const [reading, setReading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFileName('');
    setParsed(null);
    setError(null);
    setSummary(null);
    setReading(false);
    if (inputRef.current) inputRef.current.value = '';
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleFile = useCallback(async (file: File) => {
    setReading(true);
    setError(null);
    setSummary(null);
    setParsed(null);
    setFileName(file.name);
    try {
      const content = await readFileText(file);
      const result = parseLandXmlDocument(content);
      setParsed(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse the LandXML file.');
    } finally {
      setReading(false);
    }
  }, []);

  if (!isOpen) return null;

  const totalItems = parsed
    ? parsed.document.cgPoints.length
      + parsed.document.parcels.length
      + parsed.document.alignments.length
      + parsed.document.surfaces.length
    : 0;

  const parseWarnings = parsed ? parsed.stats.warnings : [];
  const skippedEntries = parsed
    ? Object.entries(parsed.stats.skippedElements).filter(([, count]) => count > 0)
    : [];
  const mismatchWarnings = parsed
    ? collectMismatchWarnings(parsed, projectEpsg, projectLinearUnit)
    : [];

  const handleConfirm = () => {
    if (!parsed) return;
    try {
      const result = onConfirm(parsed, fileName || 'LandXML import');
      setSummary(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'LandXML import failed.');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-gray-900/80 backdrop-blur-sm z-[9990] flex items-center justify-center p-4"
      style={{ zIndex: 9990 }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="landxml-import-title"
        className="bg-gray-800 border border-gray-700 rounded-lg shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 id="landxml-import-title" className="text-xl font-bold text-cyan-400 flex items-center gap-2">
            <ArrowUpTrayIcon className="w-6 h-6" /> Import LandXML
          </h2>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-700" aria-label="Close">
            <XMarkIcon className="w-6 h-6 text-gray-400" />
          </button>
        </header>

        <main className="p-6 space-y-4 overflow-y-auto">
          {summary ? (
            <div className="space-y-3" data-testid="landxml-import-summary">
              <div>
                <h3 className="text-lg font-semibold text-cyan-300">Import complete</h3>
                <p className="text-sm text-gray-300">{summary.fileName}</p>
              </div>
              <dl className="grid grid-cols-2 gap-1 text-sm">
                <dt className="text-gray-400">Points</dt>
                <dd className="text-gray-100 font-mono" data-testid="landxml-summary-points">
                  {summary.points}{summary.pointListName ? ` (${summary.pointListName})` : ''}
                </dd>
                <dt className="text-gray-400">Boundaries</dt>
                <dd className="text-gray-100 font-mono" data-testid="landxml-summary-boundaries">{summary.boundaries}</dd>
                <dt className="text-gray-400">Alignments</dt>
                <dd className="text-gray-100 font-mono" data-testid="landxml-summary-centerlines">{summary.centerlines}</dd>
                <dt className="text-gray-400">Surfaces</dt>
                <dd className="text-gray-100 font-mono" data-testid="landxml-summary-surfaces">{summary.surfaces}</dd>
              </dl>
              {summary.warnings.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium text-amber-300">Warnings</h4>
                  <ul className="list-disc list-inside text-xs text-amber-200 space-y-0.5">
                    {summary.warnings.map((warning) => (
                      <li key={warning.code}>{warning.count > 0 ? `${warning.count}: ` : ''}{warning.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white rounded-md"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="landxml-file-input" className="block text-sm font-medium text-gray-400 mb-1">
                  LandXML file (.xml)
                </label>
                <input
                  ref={inputRef}
                  id="landxml-file-input"
                  type="file"
                  accept=".xml,.landxml,application/xml,text/xml"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                  className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-100"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Reads LandXML 1.2 CgPoints, Parcels, simple Alignments and TIN Surfaces. Unknown elements are skipped and reported.
                </p>
              </div>

              {reading && <p className="text-sm text-gray-300" role="status">Reading file…</p>}

              {error && (
                <div role="alert" className="rounded-md border border-red-600 bg-red-900/40 p-3 text-sm text-red-200">
                  {error}
                </div>
              )}

              {parsed && !error && (
                <div className="space-y-3" data-testid="landxml-import-preview">
                  <div className="rounded-md border border-gray-700 p-3 text-xs text-gray-300 space-y-1">
                    <div>
                      <span className="text-gray-400">File: </span>
                      <span className="text-gray-100">{fileName}</span>
                    </div>
                    {parsed.document.metadata.project?.name && (
                      <div>
                        <span className="text-gray-400">Project: </span>
                        <span className="text-gray-100">{parsed.document.metadata.project.name}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-gray-400">Units: </span>
                      <span className="text-gray-100">{parsed.document.metadata.units.linearUnit}</span>
                    </div>
                    {parsed.document.metadata.coordinateSystem?.name && (
                      <div>
                        <span className="text-gray-400">Coordinate system: </span>
                        <span className="text-gray-100">
                          {parsed.document.metadata.coordinateSystem.name}
                          {parsed.document.metadata.coordinateSystem.epsgCode != null
                            ? ` (EPSG:${parsed.document.metadata.coordinateSystem.epsgCode})`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <dl className="grid grid-cols-2 gap-1 text-sm">
                    <dt className="text-gray-400">CgPoints</dt>
                    <dd className="text-gray-100 font-mono" data-testid="landxml-preview-points">{parsed.stats.cgPoints}</dd>
                    <dt className="text-gray-400">Parcels</dt>
                    <dd className="text-gray-100 font-mono" data-testid="landxml-preview-parcels">{parsed.stats.parcels}</dd>
                    <dt className="text-gray-400">Alignments</dt>
                    <dd className="text-gray-100 font-mono" data-testid="landxml-preview-alignments">{parsed.stats.alignments}</dd>
                    <dt className="text-gray-400">Surfaces</dt>
                    <dd className="text-gray-100 font-mono" data-testid="landxml-preview-surfaces">{parsed.stats.surfaces}</dd>
                  </dl>

                  {(mismatchWarnings.length > 0 || parseWarnings.length > 0 || skippedEntries.length > 0) && (
                    <div className="rounded-md border border-amber-600/60 bg-amber-900/30 p-3 text-xs text-amber-200 space-y-1" data-testid="landxml-import-warnings">
                      {mismatchWarnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                      {parseWarnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                      {skippedEntries.length > 0 && (
                        <p>
                          Skipped unsupported elements: {skippedEntries.map(([name, count]) => `${name} (${count})`).join(', ')}.
                        </p>
                      )}
                    </div>
                  )}

                  {totalItems === 0 && (
                    <p className="text-sm text-amber-300">
                      This file has no supported LandXML points, parcels, alignments or surfaces.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </main>

        {!summary && (
          <footer className="p-4 bg-gray-700/50 flex items-center justify-end gap-3 rounded-b-lg">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold bg-gray-600 hover:bg-gray-500 text-white rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!parsed || reading || totalItems === 0}
              className="px-4 py-2 text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Import into project
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};

export default LandXmlImportModal;
