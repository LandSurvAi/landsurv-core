import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, CheckCircle2, Crosshair, ListChecks, Plus, Trash2 } from 'lucide-react';
import type { A2UIInputFormSpec } from '../types.ts';
import {
  buildA2UIInputInitialValues,
  buildA2UIInputSubmission,
  validateA2UIInputValues,
} from '../utils/a2uiInputForm.ts';
import { isSurfaceNameField, projectInputChoices } from '../services/projectInputChoices.ts';
import {
  applyA2UIPointPickResult,
  describeA2UIPointPickResult,
  findA2UIPointPickTargets,
  type A2UIPointPickResult,
} from '../utils/a2uiPointPick.ts';

interface A2UIInputFormProps {
  form: A2UIInputFormSpec;
  /** Send the completed values back to the agent that requested them. */
  onSubmit?: (message: string) => void;
  /** Pick a snapped point/coordinate from the canvas for this form. */
  onPickCanvasPoint?: () => Promise<A2UIPointPickResult | null>;
}

const inputClass =
  'w-full rounded-md border border-white/[0.1] bg-[#060d17] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-600 outline-none transition-colors focus:border-cyan-400/50 focus:ring-1 focus:ring-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-60';

export const A2UIInputForm: React.FC<A2UIInputFormProps> = ({ form, onSubmit, onPickCanvasPoint }) => {
  const formId = useId();
  const surfaceNames = useSyncExternalStore(
    projectInputChoices.subscribe,
    projectInputChoices.getSnapshot,
    projectInputChoices.getSnapshot,
  ).surfaceNames;
  const initialValues = useMemo(() => buildA2UIInputInitialValues(form), [form]);
  const pointPickTargets = useMemo(() => findA2UIPointPickTargets(form), [form]);

  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [isPickingPoint, setIsPickingPoint] = useState(false);
  const [pointPickNotice, setPointPickNotice] = useState<string | null>(null);
  const [additionalParameters, setAdditionalParameters] = useState<
    Array<{ id: string; name: string; value: string }>
  >([]);
  const nextParameterId = useRef(0);

  useEffect(() => {
    setValues(initialValues);
    setError(null);
    setSubmitted(false);
    setIsPickingPoint(false);
    setPointPickNotice(null);
    setAdditionalParameters([]);
  }, [initialValues]);

  const updateValue = (id: string, value: string) => {
    setValues(previous => ({ ...previous, [id]: value }));
    setError(null);
    setSubmitted(false);
  };

  const handlePickCanvasPoint = async () => {
    if (!onPickCanvasPoint || !pointPickTargets || isPickingPoint) return;
    setIsPickingPoint(true);
    setPointPickNotice(null);
    setError(null);
    try {
      const pick = await onPickCanvasPoint();
      if (!pick) {
        setPointPickNotice('No point picked — click the canvas on a point or snap location.');
        return;
      }
      setValues(previous => applyA2UIPointPickResult(pointPickTargets, previous, pick));
      setSubmitted(false);
      setPointPickNotice(`${describeA2UIPointPickResult(pick)} — adjust the values or pick again.`);
    } catch {
      setPointPickNotice('Could not read a point from the canvas.');
    } finally {
      setIsPickingPoint(false);
    }
  };

  const addParameter = () => {
    nextParameterId.current += 1;
    setAdditionalParameters(previous => [
      ...previous,
      { id: `parameter-${nextParameterId.current}`, name: '', value: '' },
    ]);
    setSubmitted(false);
  };

  const updateParameter = (id: string, patch: { name?: string; value?: string }) => {
    setAdditionalParameters(previous =>
      previous.map(parameter => (parameter.id === id ? { ...parameter, ...patch } : parameter)),
    );
    setError(null);
    setSubmitted(false);
  };

  const removeParameter = (id: string) => {
    setAdditionalParameters(previous => previous.filter(parameter => parameter.id !== id));
    setError(null);
    setSubmitted(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onSubmit) return;

    const validationError = validateA2UIInputValues(form, values);
    if (validationError) {
      setError(validationError);
      setSubmitted(false);
      return;
    }

    const incompleteParameter = additionalParameters.find(parameter => {
      const name = parameter.name.trim();
      const value = parameter.value.trim();
      return (name || value) && (!name || !value);
    });
    if (incompleteParameter) {
      setError('Each additional parameter needs both a name and a value.');
      setSubmitted(false);
      return;
    }

    onSubmit(buildA2UIInputSubmission(
      form,
      values,
      additionalParameters.map(({ name, value }) => ({ name, value })),
    ));
    setError(null);
    setSubmitted(true);
  };

  return (
    <div
      data-testid="a2ui-input-form"
      className="overflow-hidden rounded-lg border border-cyan-500/25 bg-[#08111c]"
    >
      <div className="border-b border-cyan-400/15 bg-cyan-400/[0.055] px-3 py-2.5">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
            <ListChecks className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h4 className="text-[12px] font-semibold text-slate-100">
              {form.title || 'Inputs needed'}
            </h4>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">
              {form.description || 'Fill in the values the agent asked for.'}
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 p-3 sm:grid-cols-2">
          {pointPickTargets && onPickCanvasPoint && (
            <div className="col-span-full flex flex-wrap items-center gap-2 rounded-md border border-dashed border-cyan-400/25 bg-cyan-400/[0.04] px-2.5 py-1.5">
              <button
                type="button"
                data-testid="a2ui-input-pick-canvas"
                onClick={() => void handlePickCanvasPoint()}
                disabled={isPickingPoint}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300/60 hover:bg-cyan-400/25 disabled:cursor-wait disabled:opacity-60"
              >
                <Crosshair className="h-3.5 w-3.5" />
                {isPickingPoint ? 'Click a point on the canvas…' : 'Pick point / snap on canvas'}
              </button>
              <p className="min-w-0 flex-1 text-[9.5px] leading-snug text-slate-400">
                {pointPickNotice ?? 'Uses the active object snaps and fills the point fields.'}
              </p>
            </div>
          )}
          {form.fields.map((field, index) => {
            const inputId = `${formId}-${field.id}`;
            const hintId = field.hint ? `${inputId}-hint` : undefined;
            const showGroup =
              Boolean(field.group) && field.group !== form.fields[index - 1]?.group;
            const fieldValue = values[field.id] ?? '';
            const surfaceSuggestions = isSurfaceNameField(field) ? surfaceNames : [];

            return (
              <React.Fragment key={field.id}>
                {showGroup && (
                  <div className="col-span-full mt-0.5 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.12em] text-cyan-300/75">
                    <span>{field.group}</span>
                    <span className="h-px flex-1 bg-white/[0.07]" />
                  </div>
                )}

                <div className={field.span === 2 ? 'sm:col-span-2' : undefined}>
                  {field.type === 'checkbox' ? (
                    <label
                      htmlFor={inputId}
                      className="flex cursor-pointer select-none items-center gap-2 rounded-md border border-white/[0.1] bg-[#060d17] px-2.5 py-1.5 text-[11.5px] text-slate-100 transition-colors hover:border-cyan-400/40"
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={fieldValue === 'true'}
                        onChange={event => updateValue(field.id, event.target.checked ? 'true' : 'false')}
                        aria-describedby={hintId}
                        className="h-3.5 w-3.5 rounded border-white/20 accent-cyan-400"
                      />
                      <span className="font-medium">{field.label}</span>
                    </label>
                  ) : (
                    <>
                      <label
                        htmlFor={inputId}
                        className="mb-1 flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400"
                      >
                        {field.label}
                        {field.required && (
                          <span aria-hidden="true" className="text-cyan-300">
                            *
                          </span>
                        )}
                      </label>

                      {field.type === 'textarea' ? (
                        <textarea
                          id={inputId}
                          value={fieldValue}
                          onChange={event => updateValue(field.id, event.target.value)}
                          placeholder={field.placeholder}
                          aria-describedby={hintId}
                          rows={2}
                          spellCheck={false}
                          className={`${inputClass} resize-y`}
                        />
                      ) : field.type === 'select' ? (
                        <select
                          id={inputId}
                          value={fieldValue}
                          onChange={event => updateValue(field.id, event.target.value)}
                          aria-describedby={hintId}
                          className={`${inputClass} appearance-none`}
                        >
                          {(field.options ?? []).map(option => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="relative">
                          <input
                            id={inputId}
                            type={field.type === 'number' ? 'number' : 'text'}
                            inputMode={field.type === 'number' ? 'decimal' : undefined}
                            step={field.type === 'number' ? 'any' : undefined}
                            list={surfaceSuggestions.length > 0 ? `${inputId}-surfaces` : undefined}
                            value={fieldValue}
                            onChange={event => updateValue(field.id, event.target.value)}
                            placeholder={field.placeholder ?? (surfaceSuggestions.length > 0 ? 'Select or type a surface…' : undefined)}
                            aria-describedby={hintId}
                            aria-required={field.required || undefined}
                            autoComplete="off"
                            spellCheck={false}
                            className={`${inputClass} ${field.unit ? 'pr-10' : ''}`}
                          />
                          {surfaceSuggestions.length > 0 && (
                            <datalist id={`${inputId}-surfaces`}>
                              {surfaceSuggestions.map(name => (
                                <option key={name} value={name} />
                              ))}
                            </datalist>
                          )}
                          {field.unit && (
                            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                              {field.unit}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {field.hint && (
                    <p id={hintId} className="mt-1 text-[9.5px] leading-snug text-slate-500">
                      {field.hint}
                    </p>
                  )}
                </div>
              </React.Fragment>
            );
          })}

          <div className="col-span-full rounded-md border border-white/[0.07] bg-black/10 p-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
                  Additional parameters
                </p>
                <p className="mt-0.5 text-[9.5px] leading-snug text-slate-500">
                  Name a parameter and the paired value the agent should receive with this form.
                </p>
              </div>
              <button
                type="button"
                onClick={addParameter}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.04] px-2 py-1 text-[10px] font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-100"
              >
                <Plus className="h-3 w-3" />
                Add parameter
              </button>
            </div>
            {additionalParameters.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {additionalParameters.map(parameter => (
                  <div
                    key={parameter.id}
                    className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <input
                      type="text"
                      aria-label="Parameter name"
                      placeholder="Parameter name"
                      value={parameter.name}
                      onChange={event => updateParameter(parameter.id, { name: event.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                      className={inputClass}
                    />
                    <input
                      type="text"
                      aria-label="Parameter value"
                      placeholder="Value"
                      value={parameter.value}
                      onChange={event => updateParameter(parameter.id, { value: event.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${parameter.name.trim() || 'parameter'}`}
                      onClick={() => removeParameter(parameter.id)}
                      className="inline-flex h-full items-center justify-center rounded-md border border-white/10 bg-white/[0.03] px-2 text-slate-400 transition-colors hover:border-rose-400/40 hover:text-rose-200"
                      title="Remove parameter"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="col-span-full rounded-md border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[10px] text-rose-200"
            >
              {error}
            </div>
          )}

          {submitted && (
            <div
              role="status"
              className="col-span-full flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] text-emerald-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Values sent. The agent will continue in the conversation.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-black/10 px-3 py-2">
          <p className="text-[9.5px] leading-snug text-slate-500">
            These values go straight back to the agent — no retyping in chat.
          </p>
          <button
            type="submit"
            disabled={!onSubmit}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-100 transition-colors hover:border-cyan-300/60 hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitted ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            {submitted ? 'Send updated values' : form.submitLabel || 'Send values'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default A2UIInputForm;
