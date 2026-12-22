import React, { useMemo, useRef, useState } from 'react';
import type { StandardDefinition } from '../../contexts/types/CadManager.types.ts';
import {
  PENNDOT_IMPORT_FIELDS,
  buildPennDotRowsFromTable,
  guessPennDotColumnMapping,
  parsePennDotTable,
  pennDotStandardFromTable,
  type PennDotColumnMapping,
  type PennDotImportField,
  type PennDotTable,
} from '../../services/pennDotTableImport.ts';

export interface PennDotImportDialogProps {
  onClose: () => void;
  onSave: (standard: StandardDefinition) => void;
  /** Optional fetch failure shown above the upload step. */
  fetchError?: string | null;
  /** Injectable clock for tests. */
  now?: () => string;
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

/**
 * Manual PennDOT table upload dialog (T04): accepts CSV or markdown, maps
 * columns to Code / Description / Point Layer / Line Layer / Linetype / Cell /
 * Category, validates before save and shows a preview. Cancel changes nothing.
 */
const PennDotImportDialog: React.FC<PennDotImportDialogProps> = ({
  onClose,
  onSave,
  fetchError = null,
  now,
}) => {
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<PennDotTable | null>(null);
  const [mapping, setMapping] = useState<PennDotColumnMapping | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const validation = useMemo(() => {
    if (!table || !mapping) return { rows: [], errors: [] as string[] };
    return buildPennDotRowsFromTable(table, mapping);
  }, [table, mapping]);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileError(null);
    setTable(null);
    setMapping(null);
    setReading(true);
    setFileName(file.name);
    try {
      const text = await readFileText(file);
      const parsed = parsePennDotTable(text);
      setTable(parsed);
      setMapping(guessPennDotColumnMapping(parsed.headers));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Could not read the table.');
    } finally {
      setReading(false);
    }
  };

  const setFieldColumn = (field: PennDotImportField, value: string) => {
    setMapping((prev) => {
      const base: PennDotColumnMapping = prev ?? {
        code: null,
        description: null,
        pointLayer: null,
        lineLayer: null,
        linetype: null,
        cell: null,
        category: null,
      };
      return { ...base, [field]: value === '' ? null : Number(value) };
    });
  };

  const handleSave = () => {
    if (!table || !mapping || validation.errors.length > 0) return;
    const result = pennDotStandardFromTable(table, mapping, {
      sourceTitle: fileName || 'uploaded table',
      now: now ? now() : undefined,
    });
    if (result.standard) onSave(result.standard);
  };

  const canSave = Boolean(table && mapping && validation.errors.length === 0 && validation.rows.length > 0);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload PennDOT table"
      data-testid="penn-dot-import-dialog"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0a111c] text-slate-200 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div>
            <h2 className="text-[13px] font-semibold text-white">Upload PennDOT table</h2>
            <p className="text-[10.5px] text-slate-500">
              CSV or markdown table with PennDOT feature codes. Uploaded data is the user&apos;s responsibility
              and stays in this session with its source and retrieval date.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/[0.1] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/[0.06]"
          >
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-[11px]">
          {fetchError && (
            <p role="alert" className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[10.5px] text-amber-200">
              PennDOT fetch failed: {fetchError}
            </p>
          )}

          <div>
            <label htmlFor="penn-dot-table-file" className="mb-1 block text-[10px] font-semibold text-slate-300">
              PennDOT table file (.csv or .md)
            </label>
            <input
              ref={inputRef}
              id="penn-dot-table-file"
              type="file"
              accept=".csv,.md,.markdown,text/csv,text/markdown"
              onChange={handleFile}
              className="block w-full cursor-pointer rounded border border-white/[0.1] bg-[#070d16] px-2 py-1.5 text-[10.5px] text-slate-300"
            />
            {fileName && (
              <p className="mt-1 text-[10px] text-slate-500">
                {fileName}
                {table ? ` · ${table.format === 'csv' ? 'CSV' : 'Markdown table'} · ${table.rows.length} rows` : ''}
              </p>
            )}
            {reading && <p className="mt-1 text-[10px] text-slate-400">Reading file…</p>}
            {fileError && (
              <p role="alert" className="mt-1 text-[10.5px] text-rose-300">
                {fileError}
              </p>
            )}
          </div>

          {table && mapping && (
            <>
              <section aria-label="Column mapping" className="space-y-2">
                <h3 className="text-[10.5px] font-semibold text-cyan-300">Column mapping</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PENNDOT_IMPORT_FIELDS.map(({ field, label, required }) => (
                    <label key={field} className="flex flex-col gap-1 text-[10px] text-slate-400">
                      <span>
                        {label}
                        {required ? ' (required)' : ''}
                      </span>
                      <select
                        aria-label={`${label} column`}
                        value={mapping[field] === null ? '' : String(mapping[field])}
                        onChange={(e) => setFieldColumn(field, e.target.value)}
                        className="rounded border border-white/[0.1] bg-[#070d16] px-2 py-1 text-[10.5px] text-slate-200"
                      >
                        <option value="">{required ? 'Select column…' : 'Not mapped'}</option>
                        {table.headers.map((header, index) => (
                          <option key={`${header}-${index}`} value={String(index)}>
                            {header || `Column ${index + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </section>

              {validation.errors.length > 0 && (
                <section
                  aria-label="Validation errors"
                  role="alert"
                  className="rounded border border-rose-500/30 bg-rose-500/[0.08] px-2.5 py-2"
                >
                  <h3 className="mb-1 text-[10.5px] font-semibold text-rose-200">Fix before saving</h3>
                  <ul className="max-h-28 list-disc space-y-0.5 overflow-y-auto pl-4 text-[10px] text-rose-200">
                    {validation.errors.slice(0, 20).map((message, index) => (
                      <li key={`${message}-${index}`}>{message}</li>
                    ))}
                  </ul>
                  {validation.errors.length > 20 && (
                    <p className="mt-1 text-[10px] text-rose-300">…and {validation.errors.length - 20} more.</p>
                  )}
                </section>
              )}

              {validation.rows.length > 0 && (
                <section aria-label="Preview" className="overflow-hidden rounded border border-white/[0.08]">
                  <div className="border-b border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-[10px] text-slate-400">
                    Preview · {validation.rows.length} valid codes
                    {mapping.linetype === null ? ' · linetype defaults to CONTINUOUS' : ''}
                  </div>
                  <div className="max-h-40 overflow-auto">
                    <table className="w-full border-collapse text-left text-[10px]">
                      <thead className="sticky top-0 bg-[#0c1320] text-[9px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-2 py-1">Code</th>
                          <th className="px-2 py-1">Description</th>
                          <th className="px-2 py-1">Point layer</th>
                          <th className="px-2 py-1">Line layer</th>
                          <th className="px-2 py-1">Linetype</th>
                          <th className="px-2 py-1">Cell</th>
                        </tr>
                      </thead>
                      <tbody>
                        {validation.rows.slice(0, 8).map((row) => (
                          <tr key={row.code} className="border-t border-white/[0.05] text-slate-300">
                            <td className="px-2 py-1 font-mono text-cyan-200">{row.code}</td>
                            <td className="px-2 py-1">{row.description}</td>
                            <td className="px-2 py-1 font-mono">{row.pointLayer}</td>
                            <td className="px-2 py-1 font-mono">{row.lineLayer}</td>
                            <td className="px-2 py-1 font-mono">{row.linetype}</td>
                            <td className="px-2 py-1 font-mono">{row.cell}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {validation.rows.length > 8 && (
                    <p className="border-t border-white/[0.06] px-2.5 py-1 text-[10px] text-slate-500">
                      Showing 8 of {validation.rows.length} rows.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[10.5px] font-semibold text-slate-300 hover:bg-white/[0.07]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            data-testid="penn-dot-import-save"
            className="rounded border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-[10.5px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save PennDOT standard
          </button>
        </div>
      </div>
    </div>
  );
};

export default PennDotImportDialog;
