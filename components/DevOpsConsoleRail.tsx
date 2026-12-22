import React from 'react';
import {
  DEVOPS_NAV_GROUPS,
  DEVOPS_TAB_BY_ID,
  getDevOpsNavSubItems,
  type DevOpsTabId,
} from './devopsConsoleNav';

interface DevOpsConsoleRailProps {
  activeTab: DevOpsTabId;
  /** In-panel section currently shown (Audience, SurveyBrain). */
  activeSection?: string;
  openGroups: Record<string, boolean>;
  onToggleGroup: (groupId: string) => void;
  onSelect: (tab: DevOpsTabId, section?: string) => void;
  fontScale: number;
  onAdjustFontScale: (delta: number) => void;
  onResetFontScale: () => void;
  showAudienceDeveloper: boolean;
  onToggleAudienceDeveloper: () => void;
  onOpenDiagnostics: () => void;
}

/**
 * Desktop menu for the DevOps console. Mirrors the in-app Settings rail:
 * grouped, scrollable, collapsible, with the selected panel called out in cyan.
 */
export function DevOpsConsoleRail({
  activeTab,
  activeSection,
  openGroups,
  onToggleGroup,
  onSelect,
  fontScale,
  onAdjustFontScale,
  onResetFontScale,
  showAudienceDeveloper,
  onToggleAudienceDeveloper,
  onOpenDiagnostics,
}: DevOpsConsoleRailProps) {
  return (
    <aside
      data-testid="devops-console-rail"
      aria-label="DevOps sections"
      className="hidden w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#070c13] lg:flex"
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-3 scrollbar-hide">
        {DEVOPS_NAV_GROUPS.map((group, groupIndex) => {
          const open = openGroups[group.id] !== false;
          return (
            <div key={group.id} className={groupIndex === 0 ? '' : 'mt-4'}>
              <button
                type="button"
                onClick={() => onToggleGroup(group.id)}
                aria-expanded={open}
                title={group.hint}
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500 transition-colors hover:text-slate-300"
              >
                <span
                  aria-hidden="true"
                  className={`text-[8px] transition-transform ${open ? 'rotate-90' : ''}`}
                >
                  ▸
                </span>
                <span className="min-w-0 flex-1 truncate">{group.label}</span>
              </button>

              {open && (
                <div className="mt-1 space-y-0.5">
                  {group.items.map((tabId) => {
                    const tab = DEVOPS_TAB_BY_ID[tabId];
                    const isActive = activeTab === tab.id;
                    const subItems = getDevOpsNavSubItems(tab);
                    return (
                      <div key={tab.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(tab.id)}
                          title={tab.hint}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            isActive
                              ? 'bg-cyan-400/[0.08] text-cyan-100 ring-1 ring-inset ring-cyan-400/20'
                              : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`grid w-3 shrink-0 place-items-center text-[11px] ${
                              isActive ? 'text-cyan-300' : 'text-slate-600'
                            }`}
                          >
                            {tab.icon}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold">
                            {tab.label}
                          </span>
                          {subItems.length > 0 && (
                            <span className="font-mono text-[9px] text-slate-600" aria-hidden="true">
                              {isActive ? '−' : '+'}
                            </span>
                          )}
                        </button>

                        {isActive && subItems.length > 0 && (
                          <div className="ml-4 mt-0.5 space-y-0.5 border-l border-white/[0.07] pl-2">
                            {subItems.map((item) => {
                              const sectionActive = activeSection === item.id;
                              return (
                                <button
                                  key={`${tab.id}:${item.id}`}
                                  type="button"
                                  onClick={() => onSelect(tab.id, item.id)}
                                  aria-current={sectionActive ? 'location' : undefined}
                                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition-colors ${
                                    sectionActive
                                      ? 'text-cyan-200'
                                      : 'text-slate-500 hover:bg-white/[0.03] hover:text-slate-300'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-1 w-1 shrink-0 rounded-full ${
                                      sectionActive ? 'bg-cyan-300' : 'bg-slate-700'
                                    }`}
                                  />
                                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-1.5 border-t border-white/[0.07] p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">Text size</span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onAdjustFontScale(-0.05)}
              aria-label="Decrease console font size"
              title="Decrease font size"
              className="grid h-6 w-6 place-items-center rounded-md text-[11px] font-semibold text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              A−
            </button>
            <button
              type="button"
              onClick={onResetFontScale}
              title="Reset font size to 100%"
              className="min-w-[2.5rem] rounded-md px-1 py-1 font-mono text-[10px] text-cyan-200/80 transition-colors hover:bg-cyan-400/10"
            >
              {Math.round(fontScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => onAdjustFontScale(0.05)}
              aria-label="Increase console font size"
              title="Increase font size"
              className="grid h-6 w-6 place-items-center rounded-md text-[11px] font-semibold text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              A+
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleAudienceDeveloper}
          aria-pressed={showAudienceDeveloper}
          title={
            showAudienceDeveloper
              ? 'Approved “it’s me” devices are included in audience and deed metrics. Click to exclude them.'
              : 'Approved “it’s me” devices are excluded so your own usage does not skew the numbers. Click to include them.'
          }
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
            showAudienceDeveloper
              ? 'text-emerald-200 hover:bg-emerald-400/10'
              : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${showAudienceDeveloper ? 'bg-emerald-300' : 'bg-slate-600'}`}
          />
          My devices {showAudienceDeveloper ? 'included' : 'excluded'}
        </button>

        <button
          type="button"
          onClick={onOpenDiagnostics}
          title="Open the Ultimate Debug Panel"
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-500 transition-colors hover:bg-white/[0.04] hover:text-slate-300"
        >
          <span aria-hidden="true" className="text-[10px]">◉</span>
          Diagnostics
        </button>

        <p className="px-1 pt-0.5 text-[9.5px] leading-relaxed text-slate-600">
          Signed in · Ctrl K searches everything
        </p>
      </div>
    </aside>
  );
}
