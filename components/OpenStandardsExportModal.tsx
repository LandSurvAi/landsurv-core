import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { XMarkIcon, DownloadIcon } from './icons.tsx';
import type {
  DxfExportOptions,
  ExportFormat,
  ExportResultSummary,
  ExportReviewAck,
  ExportSelection,
} from '../types.ts';
import ExportFormatTabs from './export/ExportFormatTabs.tsx';
import ExportContentTree, {
  EXPORT_GROUP_SELECTION_KEY,
  type ExportContentGroups,
  type ExportContentItem,
  type ExportGroupKey,
} from './export/ExportContentTree.tsx';
import PennDotMappingSection from './export/PennDotMappingSection.tsx';
import ExportReviewGate from './export/ExportReviewGate.tsx';
import ExportSummary from './export/ExportSummary.tsx';
import { buildPennDotMappingReport, type PennDotMappingReport } from '../services/pennDotStandard.ts';
import type { StandardDefinition } from '../contexts/types/CadManager.types.ts';
import { APP_VERSION } from '../utils/appVersion.ts';

export type { ExportContentGroups, ExportContentItem, ExportGroupKey } from './export/ExportContentTree.tsx';

export const EXPORT_FORMAT_EXTENSION: Record<ExportFormat, string> = {
  dxf: 'dxf',
  landxml: 'xml',
};

export interface ExportDialogWarning {
  code: string;
  message: string;
  count: number;
}

/** One entity considered by the PennDOT mapped/unmapped report. */
export interface ExportDialogPennDotEntity {
  id: string;
  /** Content group the entity belongs to. */
  group: ExportGroupKey;
  /** Id of the content item (point list, boundary, centerline, surface) that owns the entity. */
  itemId: string;
  /** Raw feature code (for example a survey point code or line code). */
  code?: string;
  /** Original layer, shown for unmapped items. */
  layer?: string;
}

export interface ExportDialogPennDotConfig {
  standard: StandardDefinition;
  entities: ExportDialogPennDotEntity[];
}

export interface ExportDialogProjection {
  label: string;
  epsg?: string | number;
}

/** Payload passed from the dialog to the export handler. */
export interface ExportDialogSubmission {
  format: ExportFormat;
  fileName: string;
  /** Legacy DXF option fields, with the final file name and acknowledgement. */
  dxfOptions: DxfExportOptions;
  selection: ExportSelection;
  ack: ExportReviewAck;
  pennDotAliases: Record<string, string>;
  saveAliases: boolean;
}

export interface OpenStandardsExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (submission: ExportDialogSubmission) => Promise<ExportResultSummary | void> | ExportResultSummary | void;
  defaultFileName: string;
  initialFormat?: ExportFormat;
  /** Legacy DXF-only mode: hides format selector, content tree and projection panel. */
  dxfOnly?: boolean;
  /** Overrides the dialog title (legacy wrapper shows "Export Options"). */
  title?: string;
  /** Blocking human-review gate. Legacy wrapper turns this off to keep the old prop contract. */
  requireReviewAck?: boolean;
  content?: ExportContentGroups;
  initialSelection?: Partial<ExportSelection>;
  projection?: ExportDialogProjection | null;
  linearUnits?: string;
  standardName?: string;
  pennDot?: ExportDialogPennDotConfig;
  warnings?: ExportDialogWarning[];
  toolVersion?: string;
  onSaveAliases?: (aliases: Record<string, string>) => void;
  onOpenProjectionSettings?: () => void;
}

const EMPTY_SELECTION: ExportSelection = {
  pointListIds: [],
  boundaryIds: [],
  centerlineIds: [],
  surfaceIds: [],
};

function defaultSelection(
  content: ExportContentGroups | undefined,
  preselect: Partial<ExportSelection> | undefined,
): ExportSelection {
  const pick = (items: ExportContentItem[] | undefined, override: string[] | undefined): string[] => {
    if (!items) return [];
    const allowed = new Set(items.filter((item) => !item.disabledReason).map((item) => item.id));
    if (override) return override.filter((id) => allowed.has(id));
    return items.filter((item) => item.visible && !item.disabledReason).map((item) => item.id);
  };
  return {
    pointListIds: pick(content?.pointLists, preselect?.pointListIds),
    boundaryIds: pick(content?.boundaries, preselect?.boundaryIds),
    centerlineIds: pick(content?.centerlines, preselect?.centerlineIds),
    surfaceIds: pick(content?.surfaces, preselect?.surfaceIds),
  };
}

function allSelectableSelection(content: ExportContentGroups | undefined): ExportSelection {
  const pick = (items: ExportContentItem[] | undefined): string[] =>
    (items ?? []).filter((item) => !item.disabledReason).map((item) => item.id);
  return {
    pointListIds: pick(content?.pointLists),
    boundaryIds: pick(content?.boundaries),
    centerlineIds: pick(content?.centerlines),
    surfaceIds: pick(content?.surfaces),
  };
}

/**
 * Shared CAD / Open Standards export dialog.
 *
 * Legal guardrails: every user-facing export requires the blocking review
 * acknowledgement, records it in the export metadata, and never creates a
 * seal, signature or stamped deliverable. Open standards only.
 */
const OpenStandardsExportModal: React.FC<OpenStandardsExportModalProps> = ({
  isOpen,
  onClose,
  onExport,
  defaultFileName,
  initialFormat = 'dxf',
  dxfOnly = false,
  title,
  requireReviewAck = true,
  content,
  initialSelection,
  projection,
  linearUnits,
  standardName,
  pennDot,
  warnings,
  toolVersion = APP_VERSION,
  onSaveAliases,
  onOpenProjectionSettings,
}) => {
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [fileName, setFileName] = useState(`${defaultFileName}.${EXPORT_FORMAT_EXTENSION[initialFormat]}`);
  const [includePoints, setIncludePoints] = useState(true);
  const [includeLines, setIncludeLines] = useState(true);
  const [includeCenterlines, setIncludeCenterlines] = useState(true);
  const [pointScale, setPointScale] = useState(1);
  const [steepSlopeFillStyle, setSteepSlopeFillStyle] = useState<'solid' | 'hatch' | 'native-hatch'>('solid');
  const [includePointStyleNames, setIncludePointStyleNames] = useState(true);
  const [selection, setSelection] = useState<ExportSelection>(() => defaultSelection(content, initialSelection));
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [saveAliases, setSaveAliases] = useState(false);
  const [reviewAck, setReviewAck] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExportResultSummary | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // Reset ephemeral state on every open, and follow default file name changes.
  useEffect(() => {
    if (!isOpen) return;
    setFormat(initialFormat);
    setFileName(`${defaultFileName}.${EXPORT_FORMAT_EXTENSION[initialFormat]}`);
    setSelection(defaultSelection(content, initialSelection));
    setAliases({});
    setSaveAliases(false);
    setReviewAck(false);
    setExporting(false);
    setError(null);
    setSummary(null);
    // Only reset when the dialog opens or the default base name changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialFormat, defaultFileName]);

  // Initial focus on open; restore focus to the opener on close.
  useEffect(() => {
    if (!isOpen) return;
    previouslyFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => {
      previouslyFocusedRef.current?.focus?.();
    };
  }, [isOpen]);

  // Esc closes when not exporting.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !exporting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, exporting, onClose]);

  const selectedCount = useMemo(
    () =>
      selection.pointListIds.length +
      selection.boundaryIds.length +
      selection.centerlineIds.length +
      selection.surfaceIds.length,
    [selection],
  );

  const pennDotReport = useMemo<PennDotMappingReport | undefined>(() => {
    if (!pennDot) return undefined;
    const selectedKeys = new Set<string>();
    (Object.keys(EXPORT_GROUP_SELECTION_KEY) as ExportGroupKey[]).forEach((group) => {
      const ids = selection[EXPORT_GROUP_SELECTION_KEY[group]];
      ids.forEach((id) => selectedKeys.add(`${group}:${id}`));
    });
    const entities = pennDot.entities.filter((entity) =>
      selectedKeys.has(`${entity.group}:${entity.itemId}`),
    );
    return buildPennDotMappingReport(
      entities.map((entity) => ({ id: entity.id, code: entity.code, layer: entity.layer })),
      pennDot.standard,
      { aliases },
    );
  }, [pennDot, selection, aliases]);

  const handleClose = useCallback(() => {
    if (exporting) return;
    onClose();
  }, [exporting, onClose]);

  if (!isOpen) return null;

  const formatExt = EXPORT_FORMAT_EXTENSION[format];
  const missingProjection = format === 'landxml' && !projection;
  const emptySelection = Boolean(content) && selectedCount === 0;
  const disabledReason = exporting
    ? 'Export in progress…'
    : emptySelection
      ? 'Select at least one item to export'
      : missingProjection
        ? 'No projection is set. Open Projection Settings to choose a coordinate system.'
        : requireReviewAck && !reviewAck
          ? 'Check the review acknowledgement to enable export.'
          : null;
  const exportDisabled = Boolean(disabledReason);
  const heading = title ?? 'Export CAD / Open Standards';
  const formatLabel = format === 'landxml' ? 'LandXML' : 'DXF';

  const handleFormatChange = (next: ExportFormat) => {
    if (next === format || exporting) return;
    const oldExt = `.${EXPORT_FORMAT_EXTENSION[format]}`;
    const newExt = `.${EXPORT_FORMAT_EXTENSION[next]}`;
    setFormat(next);
    setFileName((prev) => {
      const trimmed = prev.trim();
      if (trimmed.toLowerCase().endsWith(oldExt)) {
        return trimmed.slice(0, -oldExt.length) + newExt;
      }
      return trimmed + newExt;
    });
    setSummary(null);
    setError(null);
  };

  const handleToggleItem = (group: ExportGroupKey, id: string) => {
    const selectionKey = EXPORT_GROUP_SELECTION_KEY[group];
    setSelection((prev) => {
      const current = prev[selectionKey];
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      return { ...prev, [selectionKey]: next };
    });
  };

  const handleExportClick = async () => {
    if (exportDisabled) return;
    let finalFileName = fileName.trim();
    if (!finalFileName.toLowerCase().endsWith(`.${formatExt}`)) {
      finalFileName += `.${formatExt}`;
    }
    const ack: ExportReviewAck = {
      acknowledged: true,
      acknowledgedAt: new Date().toISOString(),
      toolVersion,
      fileName: finalFileName,
      format,
    };
    const dxfOptions: DxfExportOptions = {
      fileName: finalFileName,
      includePoints,
      includeLines,
      includeCenterlines,
      pointScale,
      steepSlopeFillStyle,
      includePointStyleNames,
      ack,
    };
    const submission: ExportDialogSubmission = {
      format,
      fileName: finalFileName,
      dxfOptions,
      selection,
      ack,
      pennDotAliases: { ...aliases },
      saveAliases,
    };
    setExporting(true);
    setError(null);
    try {
      const result = await onExport(submission);
      if (saveAliases && Object.keys(aliases).length > 0 && onSaveAliases) {
        onSaveAliases({ ...aliases });
      }
      if (result && typeof result === 'object') {
        setSummary(result);
      }
      setReviewAck(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const Checkbox = ({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) => (
    <label htmlFor={id} className="flex items-center gap-3 p-3 bg-gray-700/50 rounded-lg cursor-pointer hover:bg-gray-700 transition-colors">
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={onChange}
        className="h-5 w-5 rounded bg-gray-800 border-gray-600 text-cyan-500 focus:ring-cyan-500"
      />
      <span className="font-medium text-gray-200">{label}</span>
    </label>
  );

  return (
    <div
      className="fixed inset-0 bg-gray-900/80 backdrop-blur-sm z-[9990] flex items-center justify-center p-4 animate-fade-in"
      style={{ zIndex: 9990 }}
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        tabIndex={-1}
        className={`bg-gray-800 border border-gray-700 rounded-lg shadow-2xl ${dxfOnly ? 'max-w-md' : 'max-w-4xl'} w-full max-h-[92vh] flex flex-col animate-modal-panel-fade-in-down focus:outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 id="export-dialog-title" className="text-xl font-bold text-cyan-400 flex items-center gap-2">
            <DownloadIcon className="w-6 h-6" /> {heading}
          </h2>
          <button onClick={handleClose} className="p-2 rounded-full hover:bg-gray-700" aria-label="Close">
            <XMarkIcon className="w-6 h-6 text-gray-400" />
          </button>
        </header>
        <main className="p-6 space-y-5 overflow-y-auto">
          {summary ? (
            <ExportSummary summary={summary} onDone={onClose} />
          ) : (
            <>
              <ExportFormatTabs format={format} onChange={handleFormatChange} disabled={exporting} hidden={dxfOnly} />
              <div className={dxfOnly ? 'space-y-6' : 'grid grid-cols-1 md:grid-cols-2 gap-6'}>
                <div className="space-y-5">
                  <div>
                    <label htmlFor="fileName" className="block text-sm font-medium text-gray-400 mb-1">File Name</label>
                    <input
                      type="text"
                      id="fileName"
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      placeholder="Enter filename (e.g., 'my_survey')"
                    />
                    <p className="text-xs text-gray-500 mt-1">.{formatExt} extension will be added automatically</p>
                  </div>
                  {format === 'dxf' ? (
                    <>
                      <div>
                        <h4 className="text-sm font-medium text-gray-400 mb-2">Include in Export:</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Checkbox id="includePoints" label="Points" checked={includePoints} onChange={(e) => setIncludePoints(e.target.checked)} />
                          <Checkbox id="includeLines" label="Lines" checked={includeLines} onChange={(e) => setIncludeLines(e.target.checked)} />
                          <Checkbox id="includeCenterlines" label="Centerlines" checked={includeCenterlines} onChange={(e) => setIncludeCenterlines(e.target.checked)} />
                          <Checkbox id="includePointStyleNames" label="Point style names" checked={includePointStyleNames} onChange={(e) => setIncludePointStyleNames(e.target.checked)} />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="pointScale" className="block text-sm font-medium text-gray-400 mb-1">Point &amp; Label Scale</label>
                        <div className="flex items-center gap-4">
                          <input
                            type="range"
                            id="pointScale"
                            min="0.5"
                            max="5"
                            step="0.1"
                            value={pointScale}
                            onChange={(e) => setPointScale(parseFloat(e.target.value))}
                            className="w-full accent-cyan-500"
                          />
                          <span className="font-mono bg-gray-700 text-gray-200 px-3 py-1 rounded-md text-sm">{pointScale.toFixed(1)}x</span>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="steepSlopeFillStyle" className="block text-sm font-medium text-gray-400 mb-1">Steep Slope Fill Export</label>
                        <select
                          id="steepSlopeFillStyle"
                          value={steepSlopeFillStyle}
                          onChange={(e) => setSteepSlopeFillStyle(e.target.value as 'solid' | 'hatch' | 'native-hatch')}
                          className="w-full bg-gray-700 border border-gray-600 rounded-md p-2 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        >
                          <option value="solid">SOLID entities</option>
                          <option value="hatch">Hatch line pattern</option>
                          <option value="native-hatch">Native HATCH entity</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Applies to steep-slope filled triangles in DXF export.</p>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-300 bg-gray-700/40 rounded-md p-3">
                      LandXML 1.2 export always includes review acknowledgement, units, coordinate system and
                      disclaimer metadata. Export is blocked when the project projection is not set.
                    </p>
                  )}
                </div>
                {!dxfOnly && (
                  <div className="space-y-4">
                    <div className="rounded-md border border-gray-700 p-3 text-xs text-gray-300 space-y-1">
                      <div>
                        <span className="text-gray-400">Projection: </span>
                        {projection ? (
                          <span className="text-gray-100">{projection.label}{projection.epsg ? ` (EPSG:${projection.epsg})` : ''}</span>
                        ) : (
                          <span className="text-amber-300">No projection set</span>
                        )}
                      </div>
                      <div>
                        <span className="text-gray-400">Units: </span>
                        <span className="text-gray-100">{linearUnits ?? 'Not set'}</span>
                      </div>
                    </div>
                    {missingProjection && (
                      <div className="rounded-md border border-amber-600/60 bg-amber-900/30 p-3 text-xs text-amber-200 space-y-2" role="status">
                        <p>No projection is set. Export is disabled. Choose a coordinate system in Projection Settings.</p>
                        {onOpenProjectionSettings && (
                          <button
                            type="button"
                            onClick={onOpenProjectionSettings}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold"
                          >
                            Open Projection Settings
                          </button>
                        )}
                      </div>
                    )}
                    {content && (
                      <ExportContentTree
                        groups={content}
                        selection={selection}
                        onToggleItem={handleToggleItem}
                        onSelectVisible={() => setSelection(defaultSelection(content, undefined))}
                        onSelectAll={() => setSelection(allSelectableSelection(content))}
                        onSelectNone={() => setSelection(EMPTY_SELECTION)}
                      />
                    )}
                    {(pennDot || standardName) && (
                      <PennDotMappingSection
                        active={Boolean(pennDot)}
                        standardName={standardName ?? 'USACE A/E/C CADD Standard'}
                        report={pennDotReport}
                        codes={(pennDot?.standard.codes ?? []).map((code) => ({ code: code.code, description: code.description }))}
                        aliases={aliases}
                        onAliasChange={(rawCode, targetCode) =>
                          setAliases((prev) => {
                            const next = { ...prev };
                            if (targetCode) next[rawCode] = targetCode;
                            else delete next[rawCode];
                            return next;
                          })
                        }
                        saveAliases={saveAliases}
                        onSaveAliasesChange={setSaveAliases}
                      />
                    )}
                    {warnings && warnings.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium text-amber-300 mb-1">Warnings</h4>
                        <ul className="list-disc list-inside text-xs text-amber-200 space-y-0.5">
                          {warnings.map((w) => (
                            <li key={w.code}>{w.count > 0 ? `${w.count}: ` : ''}{w.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {error && (
                <div role="alert" className="rounded-md border border-red-600 bg-red-900/40 p-3 text-sm text-red-200">
                  {error}
                </div>
              )}
            </>
          )}
        </main>
        {!summary && (
          <footer className="p-4 bg-gray-700/50 flex flex-wrap items-center justify-between gap-3 rounded-b-lg">
            <div className="flex-1 min-w-[200px]">
              {requireReviewAck && (
                <ExportReviewGate checked={reviewAck} onChange={setReviewAck} disabled={exporting} />
              )}
            </div>
            <div className="flex flex-col items-end gap-1">
              {disabledReason && !exporting && (
                <span className="text-xs text-amber-300" data-testid="export-disabled-reason">{disabledReason}</span>
              )}
              <div className="flex gap-3">
                <button
                  onClick={handleClose}
                  disabled={exporting}
                  className="px-4 py-2 text-sm font-semibold bg-gray-600 hover:bg-gray-500 text-white rounded-md disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExportClick}
                  disabled={exportDisabled}
                  className="px-4 py-2 text-sm font-semibold bg-cyan-600 hover:bg-cyan-700 text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {exporting ? 'Exporting…' : dxfOnly ? 'Export' : `Export ${formatLabel}`}
                </button>
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};

export default OpenStandardsExportModal;
