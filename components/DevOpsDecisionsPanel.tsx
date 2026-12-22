/**
 * DevOps → Decision log.
 *
 * A read-only register of engineering decisions: what was chosen, why, and
 * what it costs to change later. Entries live in data/engineeringDecisions.ts
 * so a decision ships in the same review as the code it explains.
 */

import { useMemo, useState } from 'react';
import {
  ENGINEERING_DECISIONS,
  type EngineeringDecision,
  type EngineeringDecisionArea,
  type EngineeringDecisionStatus,
} from '../data/engineeringDecisions';

type AreaFilter = 'all' | EngineeringDecisionArea;
type StatusFilter = 'all' | EngineeringDecisionStatus;

const STATUS_STYLES: Record<EngineeringDecisionStatus, string> = {
  accepted: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  proposed: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  superseded: 'border-slate-500/40 bg-slate-500/10 text-slate-400',
};

const AREA_STYLES: Record<EngineeringDecisionArea, string> = {
  'Build & deploy': 'text-cyan-300',
  Repository: 'text-violet-300',
  Versioning: 'text-emerald-300',
  'Legal & entity': 'text-amber-300',
};

const formatDecisionDate = (date: string): string => {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const matchesQuery = (decision: EngineeringDecision, query: string): boolean => {
  if (!query) return true;
  return [
    decision.title,
    decision.area,
    decision.decision,
    decision.rationale,
    decision.impact,
    decision.status,
    ...decision.references,
  ]
    .join(' ')
    .toLowerCase()
    .includes(query);
};

export function DevOpsDecisionsPanel() {
  const [query, setQuery] = useState('');
  const [area, setArea] = useState<AreaFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const areas = useMemo(
    () => Array.from(new Set(ENGINEERING_DECISIONS.map(decision => decision.area))).sort(),
    [],
  );

  const counts = useMemo(
    () => ({
      total: ENGINEERING_DECISIONS.length,
      accepted: ENGINEERING_DECISIONS.filter(decision => decision.status === 'accepted').length,
      proposed: ENGINEERING_DECISIONS.filter(decision => decision.status === 'proposed').length,
      superseded: ENGINEERING_DECISIONS.filter(decision => decision.status === 'superseded').length,
    }),
    [],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return ENGINEERING_DECISIONS.filter(decision => {
      if (area !== 'all' && decision.area !== area) return false;
      if (status !== 'all' && decision.status !== status) return false;
      return matchesQuery(decision, normalized);
    });
  }, [area, query, status]);

  return (
    <div data-testid="devops-decisions" className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <h2 className="text-2xl font-bold text-white">Engineering decisions</h2>
        <p className="max-w-3xl text-sm text-slate-400">
          Why the build, repository, release and legal rules are what they are. Entries are
          append-only: a changed decision gets a new entry and the old one points at it, so the
          reasoning stays reviewable next to the code.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total', value: counts.total, tone: 'text-white' },
          { label: 'Accepted', value: counts.accepted, tone: 'text-emerald-300' },
          { label: 'Proposed', value: counts.proposed, tone: 'text-amber-300' },
          { label: 'Superseded', value: counts.superseded, tone: 'text-slate-400' },
        ].map(card => (
          <div key={card.label} className="rounded-lg border border-slate-700 bg-slate-800 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
            <p className={`mt-1 text-2xl font-bold ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-slate-700 bg-slate-800 p-4 sm:flex-row sm:items-end">
        <label className="flex-1 text-xs font-medium text-slate-400">
          Search decisions
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="build, Docker, legal, version…"
            className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none transition-colors placeholder:text-slate-600 focus:border-cyan-400/60"
          />
        </label>
        <label className="text-xs font-medium text-slate-400">
          Area
          <select
            value={area}
            onChange={event => setArea(event.target.value as AreaFilter)}
            className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none transition-colors focus:border-cyan-400/60 sm:w-44"
          >
            <option value="all">All areas</option>
            {areas.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-400">
          Status
          <select
            value={status}
            onChange={event => setStatus(event.target.value as StatusFilter)}
            className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none transition-colors focus:border-cyan-400/60 sm:w-40"
          >
            <option value="all">All statuses</option>
            <option value="accepted">Accepted</option>
            <option value="proposed">Proposed</option>
            <option value="superseded">Superseded</option>
          </select>
        </label>
      </div>

      <p className="text-xs text-slate-500" data-testid="decisions-count">
        Showing {filtered.length} of {counts.total} decisions
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-700 bg-slate-800 p-8 text-center text-sm text-slate-400">
          No decisions match this search.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(decision => (
            <article
              key={decision.id}
              data-testid={`decision-${decision.id}`}
              className="rounded-lg border border-slate-700 bg-slate-800 p-5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`rounded-full border px-2 py-0.5 font-semibold uppercase tracking-wide ${STATUS_STYLES[decision.status]}`}
                >
                  {decision.status}
                </span>
                <span className={`font-semibold ${AREA_STYLES[decision.area]}`}>{decision.area}</span>
                <span className="text-slate-500">{formatDecisionDate(decision.date)}</span>
              </div>

              <h3 className="mt-2 text-lg font-semibold text-white">{decision.title}</h3>

              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Decision
                  </dt>
                  <dd className="mt-0.5 text-slate-200">{decision.decision}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Why
                  </dt>
                  <dd className="mt-0.5 text-slate-300">{decision.rationale}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    What it costs
                  </dt>
                  <dd className="mt-0.5 text-slate-300">{decision.impact}</dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                {decision.references.map(reference => (
                  <code
                    key={reference}
                    className="rounded border border-slate-600/60 bg-slate-900 px-2 py-0.5 text-[11px] text-cyan-200"
                  >
                    {reference}
                  </code>
                ))}
              </div>

              {decision.supersededBy && (
                <p className="mt-3 text-xs text-amber-300">
                  Superseded by <code className="text-amber-200">{decision.supersededBy}</code>.
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
