import React, { useState, useEffect, useRef } from 'react';
import { XMarkIcon, AdjustmentsHorizontalIcon, CogIcon } from './icons.tsx';
import { AgentType, type Settings, type NtripSettings, type JobInfo, type PointLabelingSettings } from '../types.ts';
import { agentConfig, agentThemeColors } from '../constants/agents.ts';
import { projectionDisplayCode, projectionStates, projectionZones } from '../utils/projections.ts';
import { LINEAR_UNIT_OPTIONS, getLinearUnitAbbreviation, type LinearUnit } from '../utils/linearUnits.ts';
import { setHolidayThemeOverride } from './InitialAgentSelection.tsx';
import { useErrorReporter } from '../contexts/AppStateContext';
import { PROVIDER_KEY_URLS, type ByokProvider } from '../services/providerKeys.ts';
import { WebGpuBasemap, isWebGpuEnabled, getGpuPowerPreference, probeWebGpuAdapter, WEBGPU_ENABLED_KEY, WEBGPU_POWER_KEY, WEBGPU_PREF_EVENT, type GpuPowerPreference, type WebGpuProbeResult } from '../utils/webgpuBasemap.ts';
import GlobalCrsPicker from './GlobalCrsPicker.tsx';
import { useExperimentalAgentEnabled } from '../hooks/useExperimentalAgentEnabled.ts';
import { A2UIExperimentalAgentDialog } from './A2UIExperimentalAgentDialog.tsx';
import { EXPERIMENTAL_AR_WARNING, EXPERIMENTAL_DRONE_WARNING, EXPERIMENTAL_REDLINE_WARNING, EXPERIMENTAL_RINEX_WARNING, EXPERIMENTAL_ROADING_WARNING, EXPERIMENTAL_STORMWATER_WARNING, setExperimentalAgentEnabled } from '../utils/experimentalAgents.ts';
import { isScoutAnimationEnabled, setScoutAnimationEnabled } from '../utils/scoutSettings.ts';
import { useTimelineVisibility } from './timeline/timelineVisibility.ts';
import { detectProjectionFromBrowser } from '../utils/autoProjection.ts';
import { DEFAULT_PASDA_SOURCE } from '../utils/pasdaImagery.ts';
import { MapBasemapProviderSelect } from './MapBasemapProviderSelect.tsx';
import AgentTuningPanel from './AgentTuningPanel.tsx';
import { LsaiAwarenessSettings } from './LsaiAwarenessSettings.tsx';
import { SettingsPlanSection } from './SettingsPlanSection.tsx';

const FORCE_AGENT_OPTIONS: AgentType[] = [
    AgentType.CIVIL_DRAFTER,
    AgentType.ROADING_AGENT,
    AgentType.POINT_EDITOR,
    AgentType.DEED_READER,
    AgentType.CENTERLINE_STATIONING,
    AgentType.CONTOURING_AGENT,
    AgentType.STEEP_SLOPE_AGENT,
    AgentType.PROFILE_AGENT,
    AgentType.COGO_AGENT,
    AgentType.RAW_CRAWLER,
    AgentType.CIVIL_PLAN_EXPERT,
    AgentType.DXF_ANALYZER,
    AgentType.IMAGE_ANALYZER,
    AgentType.GIS_AGENT,
    AgentType.GPS_STAKEOUT,
    AgentType.GNSS_AGENT,
    AgentType.DRONE_AGENT,
    AgentType.ZONING_AGENT,
    AgentType.TITLE_SEARCH,
    AgentType.CAD_MANAGER,
    AgentType.STANDARDS_COMPLIANCE,
    AgentType.STRUCTURES_AGENT,
    AgentType.SOILS_AGENT,
    AgentType.LSVZ_AGENT,
    AgentType.VOICE_AGENT,
    AgentType.AR_AGENT,
    AgentType.FLOOD_AGENT,
    AgentType.STORMWATER_AGENT,
    AgentType.DIRT_VOLUME_AGENT,
].sort((a, b) => (agentConfig[a]?.label ?? a).localeCompare(agentConfig[b]?.label ?? b));

const SETTINGS_SECTIONS: ReadonlyArray<{
    label: string;
    items: ReadonlyArray<{ id: string; label: string }>;
}> = [
    {
        label: 'Account',
        items: [
            { id: 'settings-plan', label: 'Plan & Billing' },
        ],
    },
    {
        label: 'Intelligence',
        items: [
            { id: 'settings-ai-behavior', label: 'AI Behavior' },
            { id: 'settings-experimental-agents', label: 'Experimental Agents' },
            { id: 'settings-developer-testing', label: 'Developer & Testing' },
        ],
    },
    {
        label: 'Canvas & interface',
        items: [
            { id: 'settings-canvas-display', label: 'Canvas & Display' },
            { id: 'settings-command-bar', label: 'Command Bar' },
            { id: 'settings-timeline', label: 'Feature Timeline' },
            { id: 'settings-graphics', label: 'Graphics & WebGPU' },
            { id: 'settings-point-labeling', label: 'Point Labeling' },
        ],
    },
    {
        label: 'Location & data',
        items: [
            { id: 'settings-coordinate-system', label: 'Coordinate System' },
            { id: 'settings-imagery', label: 'Map Imagery' },
            { id: 'settings-geo-ai', label: 'Geo-AI Engine' },
            { id: 'settings-ntrip', label: 'NTRIP RTK' },
        ],
    },
    {
        label: 'Integrations',
        items: [
            { id: 'settings-cutsheet', label: 'Cut Sheet' },
            { id: 'settings-notion', label: 'Notion' },
        ],
    },
    {
        label: 'Advanced',
        items: [
            { id: 'settings-surfaces', label: 'Agent Surfaces' },
            { id: 'settings-danger', label: 'Danger Zone' },
        ],
    },
];
const SETTINGS_SECTION_ITEMS = SETTINGS_SECTIONS.flatMap(group => group.items);

const VISIBLE_SETTINGS_SECTIONS = SETTINGS_SECTIONS;

const AUTO_SELECTOR_OPTION = 'auto';
const getSelectorModelValue = (modelName: string): string => modelName;
const getSelectorModelLabel = (modelName: string): string => (
    modelName === AUTO_SELECTOR_OPTION ? 'Auto (smart routing)'
    : modelName === 'claude-sonnet-5' ? 'Claude Sonnet 5'
    : modelName === 'claude-opus-5' ? 'Claude Opus 5'
    : modelName === 'claude-fable-5' ? 'Claude Fable 5'
    : modelName === 'gemini-3.7-flash' ? 'Gemini 3.7 Flash'
    : modelName === 'gemini-3.8-flash' ? 'Gemini 3.8 Flash'
    : modelName === 'gemini-4-neon' ? 'Gemini 4 Neon'
    : modelName === 'gemini-helium' ? 'Gemini Helium'
    : modelName === 'gemini-4-carbon' ? 'Gemini 4 Carbon'
    : modelName === 'gemini-4-argon' ? 'Gemini 4 Argon'
    : modelName === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash Lite'
    : modelName === 'gpt-5.6-terra' ? 'GPT-5.6 Terra (your OpenAI key)'
    : modelName === 'gpt-5.4-mini' ? 'GPT-5.4 Mini (your OpenAI key)'
    : modelName === 'grok-4.3' ? 'Grok 4.3 (your xAI key)'
    : modelName === 'grok-4.1-fast' ? 'Grok 4.1 Fast (your xAI key)'
    : modelName
);

interface SettingsPageProps {
  settings: Settings;
  onSettingsChange: React.Dispatch<React.SetStateAction<Settings>>;
  onClose: () => void;
  onReset: () => void;
    onApiKeySubmit?: (apiKey: string) => boolean | Promise<boolean>;
        onProviderKeySubmit?: (provider: ByokProvider, apiKey: string) => boolean;
        isSuperUser?: boolean;
        hasApiKey?: boolean;
  activeAgent: AgentType;
  activeModel: string;
  availableModels: string[];
  onModelChange: (model: string) => void;
  jobInfo: JobInfo;
  onJobInfoChange: React.Dispatch<React.SetStateAction<JobInfo>>;
  pulseProjection?: boolean;
  pulseApiKey?: boolean;
    autoHighThinkingModel?: string;
    autoHighThinkingOptions?: string[];
    onAutoHighThinkingModelChange?: (model: string) => void;
    /** Opens the plans dialog from the Plan & Billing section. */
    onOpenPlans?: () => void;
    /** WGS84 [west, south, east, north] of the active project boundary, for CRS auto-suggest. */
    projectBboxWgs84?: [number, number, number, number] | null;
    /** Latest GPS fix, for CRS auto-suggest. */
    gpsPosition?: { latitude: number; longitude: number } | null;
    /** Record the fix used to detect the CRS so project location can reuse it. */
    onGpsFixDetected?: (fix: { latitude: number; longitude: number }) => void;
    /** Launch the A2UI Point Studio from the legacy point controls. */
    onOpenPointStudio?: () => void;
}

const SettingsPage: React.FC<SettingsPageProps> = ({
    settings, onSettingsChange, onClose, onReset, activeAgent, activeModel, availableModels,
    onModelChange, jobInfo, onJobInfoChange, pulseProjection, pulseApiKey, onApiKeySubmit
    , onProviderKeySubmit
    , isSuperUser, hasApiKey
    , autoHighThinkingModel, autoHighThinkingOptions, onAutoHighThinkingModelChange
    , onOpenPlans
    , projectBboxWgs84, gpsPosition, onGpsFixDetected, onOpenPointStudio
}) => {
    const experimentalRoadingEnabled = useExperimentalAgentEnabled(AgentType.ROADING_AGENT);
    const experimentalStormwaterEnabled = useExperimentalAgentEnabled(AgentType.STORMWATER_AGENT);
    const experimentalRedlineEnabled = useExperimentalAgentEnabled(AgentType.REDLINE_AGENT);
    const experimentalRinexEnabled = useExperimentalAgentEnabled(AgentType.GNSS_AGENT);
    const experimentalDroneEnabled = useExperimentalAgentEnabled(AgentType.DRONE_AGENT);
    const experimentalArEnabled = useExperimentalAgentEnabled(AgentType.AR_AGENT);
    const {
        enabled: timelineEnabled,
        enable: enableTimeline,
        disable: disableTimeline,
    } = useTimelineVisibility();
    const [isConfirmingReset, setIsConfirmingReset] = useState(false);
    const [activeSection, setActiveSection] = useState(SETTINGS_SECTION_ITEMS[0]?.id ?? 'settings-ai-behavior');
    const [inputApiKey, setInputApiKey] = useState(settings.userApiKey || '');
    const [providerKeyInputs, setProviderKeyInputs] = useState<Record<Exclude<ByokProvider, 'google'>, string>>({
        openai: settings.openaiApiKey || '',
        xai: settings.xaiApiKey || '',
        anthropic: settings.anthropicApiKey || '',
    });
    const [isProbingGeoAi, setIsProbingGeoAi] = useState(false);
    const [geoAiProbeResult, setGeoAiProbeResult] = useState<{ status: 'ok' | 'error'; message: string } | null>(null);
    const googleMapsSectionRef = useRef<HTMLDivElement | null>(null);
    const settingsScrollRef = useRef<HTMLElement | null>(null);
    const [webgpuEnabled, setWebgpuEnabled] = useState(() => isWebGpuEnabled());
    const [gpuPower, setGpuPower] = useState<GpuPowerPreference>(() => getGpuPowerPreference());
    const webgpuSupported = WebGpuBasemap.isSupported();
    const [gpuProbe, setGpuProbe] = useState<WebGpuProbeResult | null>(null);
    const [expandedExperimentalAgent, setExpandedExperimentalAgent] = useState<AgentType | null>(null);

    // Settings exposes the same A2UI opt-in card as the agent cards and Quick
    // Thought, so the experimental warning stays readable in one place.
    const renderExperimentalAgentChip = (agent: AgentType, enabled: boolean) => {
        const isOpen = expandedExperimentalAgent === agent;
        const accent = agentThemeColors[agent] ?? '#94a3b8';
        return (
            <>
                <button
                    type="button"
                    data-testid={`experimental-agent-chip-${agent}`}
                    onClick={() => setExpandedExperimentalAgent(current => (current === agent ? null : agent))}
                    aria-expanded={isOpen}
                    className="mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition hover:brightness-110"
                    style={{ borderColor: `${accent}73`, backgroundColor: `${accent}1a`, color: accent }}
                >
                    {enabled ? 'Review experimental terms' : 'Review before enabling'}
                    <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                </button>
                {isOpen && (
                    <div className="mt-2">
                        <A2UIExperimentalAgentDialog
                            agent={agent}
                            enabled={enabled}
                            presentation="inline"
                            onEnable={() => setExperimentalAgentEnabled(agent, true)}
                        />
                    </div>
                )}
            </>
        );
    };

    useEffect(() => {
        if (!webgpuEnabled || !webgpuSupported) {
            setGpuProbe(null);
            return;
        }
        let cancelled = false;
        setGpuProbe(null);
        probeWebGpuAdapter().then(result => {
            if (!cancelled) setGpuProbe(result);
        });
        return () => { cancelled = true; };
    }, [webgpuEnabled, webgpuSupported, gpuPower]);

    const gpuReady = webgpuEnabled && gpuProbe?.adapterAvailable === true;
    const gpuProbeFailed = webgpuEnabled && gpuProbe !== null && !gpuProbe.adapterAvailable;
    const [isDetectingProjection, setIsDetectingProjection] = useState(false);
    const [projectionGpsError, setProjectionGpsError] = useState<string | null>(null);

    const handleWebgpuEnabledChange = (enabled: boolean) => {
        setWebgpuEnabled(enabled);
        try {
            if (enabled) localStorage.removeItem(WEBGPU_ENABLED_KEY);
            else localStorage.setItem(WEBGPU_ENABLED_KEY, 'off');
        } catch { /* storage unavailable */ }
        window.dispatchEvent(new Event(WEBGPU_PREF_EVENT));
    };

    const handleGpuPowerChange = (preference: GpuPowerPreference) => {
        setGpuPower(preference);
        try {
            localStorage.setItem(WEBGPU_POWER_KEY, preference);
        } catch { /* storage unavailable */ }
        window.dispatchEvent(new Event(WEBGPU_PREF_EVENT));
    };
    const { reportError, notify } = useErrorReporter();

    const handleProbeGeoAi = async () => {
        setIsProbingGeoAi(true);
        setGeoAiProbeResult(null);
        const endpoint = (settings.localGeoAiEndpoint || 'http://127.0.0.1:8765').trim().replace(/\/+$/, '');
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(`${endpoint}/readyz`, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (res.ok) {
                const data = await res.json().catch(() => ({}));
                setGeoAiProbeResult({
                    status: 'ok',
                    message: `Connected: Local worker online at ${endpoint} (${data.engine || 'SamGeo & SAM-Road ready'}).`,
                });
            } else {
                setGeoAiProbeResult({
                    status: 'error',
                    message: `Endpoint responded with HTTP ${res.status}. Check worker logs.`,
                });
            }
        } catch (err: any) {
            setGeoAiProbeResult({
                status: 'error',
                message: `Could not reach ${endpoint}. Start local daemon (python -m cli_anything.samgeo) or switch to Cloud mode.`,
            });
        } finally {
            setIsProbingGeoAi(false);
        }
    };

    const handleGeoAiModeChange = (mode: 'local' | 'cloud') => {
        onSettingsChange(prev => ({ ...prev, geoAiMode: mode }));
        if (typeof window !== 'undefined') {
            try { localStorage.setItem('landsurv_geo_ai_mode', mode); } catch {}
        }
    };

    const handleLocalGeoAiEndpointChange = (val: string) => {
        onSettingsChange(prev => ({ ...prev, localGeoAiEndpoint: val }));
        if (typeof window !== 'undefined') {
            try { localStorage.setItem('landsurv_local_geo_ai_endpoint', val); } catch {}
        }
    };

    useEffect(() => {
        setInputApiKey(settings.userApiKey || '');
    }, [settings.userApiKey]);

    useEffect(() => {
        setProviderKeyInputs({
            openai: settings.openaiApiKey || '',
            xai: settings.xaiApiKey || '',
            anthropic: settings.anthropicApiKey || '',
        });
    }, [settings.openaiApiKey, settings.xaiApiKey, settings.anthropicApiKey]);

    useEffect(() => {
        const handleFocusGoogleMaps = () => {
            googleMapsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        window.addEventListener('landsurv-open-settings-google-maps', handleFocusGoogleMaps as EventListener);
        return () => {
            window.removeEventListener('landsurv-open-settings-google-maps', handleFocusGoogleMaps as EventListener);
        };
    }, []);

    // Track the section nearest the top of the scroll area so the desktop rail
    // and the phone selector stay in sync while the user scrolls.
    useEffect(() => {
        const root = settingsScrollRef.current;
        if (!root) return;
        let frame = 0;
        const updateActiveSection = () => {
            frame = 0;
            const rootTop = root.getBoundingClientRect().top;
            let next = SETTINGS_SECTION_ITEMS[0]?.id ?? 'settings-ai-behavior';
            for (const item of SETTINGS_SECTION_ITEMS) {
                const section = document.getElementById(item.id);
                if (!section) continue;
                if (section.getBoundingClientRect().top - rootTop <= 72) next = item.id;
            }
            setActiveSection(current => (current === next ? current : next));
        };
        const scheduleUpdate = () => {
            if (frame) return;
            frame = window.requestAnimationFrame(updateActiveSection);
        };
        root.addEventListener('scroll', scheduleUpdate, { passive: true });
        updateActiveSection();
        return () => {
            root.removeEventListener('scroll', scheduleUpdate);
            if (frame) window.cancelAnimationFrame(frame);
        };
    }, []);

    const jumpToSection = (id: string) => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveSection(id);
    };
    
    const selectedModelValue = getSelectorModelValue(activeModel);
    
  const handleSettingChange = (key: keyof Settings, value: any) => {
    onSettingsChange(prev => ({ ...prev, [key]: value }));
  };

  const handleCommandBarChange = (patch: Partial<NonNullable<Settings['commandBar']>>) => {
    onSettingsChange(prev => ({
      ...prev,
      commandBar: {
        textScale: 1.15,
        showShortcutHints: true,
        showStatusBadges: true,
        ...prev.commandBar,
        ...patch,
      },
    }));
  };
  
  const handleDefaultInfoChange = (key: keyof Settings['defaultCutSheetInfo'], value: string) => {
    onSettingsChange(prev => ({
      ...prev,
      defaultCutSheetInfo: {
        ...prev.defaultCutSheetInfo,
        [key]: value
      }
    }));
  };

  const handlePointLabelingChange = (key: keyof PointLabelingSettings, value: any) => {
    onSettingsChange(prev => ({
        ...prev,
        pointLabelingSettings: {
            ...prev.pointLabelingSettings,
            [key]: value
        }
    }));
  };

  const handleNtripChange = (key: keyof NtripSettings, value: any) => {
    onSettingsChange(prev => ({
        ...prev,
        ntrip: {
            ...prev.ntrip,
            [key]: value,
        },
    }));
  };

  const gmDefaults = {
    enabled: false,
    apiKey: '',
    mapType: 'naip' as const,
    pasdaSource: DEFAULT_PASDA_SOURCE,
    opacity: 1.0,
    scale: 2 as 1 | 2,
    showLabels: true,
    tileRadiusFt: 250,
  };
  const handleGoogleMapsChange = (key: keyof NonNullable<Settings['googleMaps']>, value: any) => {
    onSettingsChange(prev => ({
        ...prev,
        googleMaps: {
            ...gmDefaults,
            ...(prev.googleMaps ?? {}),
            [key]: value,
        },
    }));
  };
  
  const availableZones = settings.projection.state
    ? projectionZones[projectionStates.find(s => s.name === settings.projection.state)?.code || ''] || []
    : [];

  const handleStateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedStateName = e.target.value;
    const selectedState = projectionStates.find(s => s.name === selectedStateName);
    onSettingsChange(prev => ({
        ...prev,
        projection: {
            state: selectedState ? selectedState.name : null,
            zoneName: null,
            epsg: null,
        }
    }));
  };

  const handleZoneChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedEpsg = parseInt(e.target.value, 10);
    const selectedZone = availableZones.find(z => z.epsg === selectedEpsg);
    
    onSettingsChange(prev => ({
        ...prev,
        projection: {
            ...prev.projection,
            zoneName: selectedZone ? selectedZone.name : null,
            epsg: selectedZone ? selectedZone.epsg : null,
        }
    }));
  };

  const handleDetectProjectionFromGps = async () => {
    setIsDetectingProjection(true);
    setProjectionGpsError(null);
    try {
      const detected = await detectProjectionFromBrowser();
      onSettingsChange(prev => ({
        ...prev,
        projection: detected.projection,
      }));
      onGpsFixDetected?.({ latitude: detected.latitude, longitude: detected.longitude });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/denied|permission/i.test(message)) {
        setProjectionGpsError('Location permission denied. Allow location access or choose a zone manually.');
      } else if (/timed?\s*out/i.test(message)) {
        setProjectionGpsError('Location lookup timed out. Try again or choose a zone manually.');
      } else {
        setProjectionGpsError(`Could not detect a projection: ${message}`);
      }
    } finally {
      setIsDetectingProjection(false);
    }
  };


  const themeFocusRing = 'focus:ring-gray-500';
  const themeAccent = 'accent-gray-500';

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-stretch justify-center bg-slate-950/80 p-0 backdrop-blur-md animate-fade-in light-theme:bg-gray-500/80 sm:items-center sm:p-3 lg:p-5"
      style={{ zIndex: 9990 }}
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#080d14] shadow-2xl animate-modal-panel-fade-in-down light-theme:bg-white sm:h-[calc(100dvh_-_1.5rem)] sm:max-w-[1500px] sm:rounded-2xl sm:border sm:border-white/10 light-theme:border-gray-300 lg:h-[calc(100dvh_-_2.5rem)]"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0a1018] px-4 pb-3 pt-[calc(0.75rem_+_env(safe-area-inset-top))] light-theme:border-gray-300 light-theme:bg-white sm:px-6 sm:pt-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/10 text-cyan-300 light-theme:border-cyan-200 light-theme:bg-cyan-50 light-theme:text-cyan-600">
              <AdjustmentsHorizontalIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-cyan-300 light-theme:text-cyan-600">Workspace control panel</p>
              <h2 className="truncate text-lg font-semibold text-slate-100 light-theme:text-gray-900 sm:text-xl">Settings</h2>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2 py-1 text-[9px] font-semibold text-emerald-300 light-theme:border-emerald-200 light-theme:bg-emerald-50 light-theme:text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Auto-applied
            </span>
            <button
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white light-theme:border-gray-200 light-theme:text-gray-500 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-800"
              aria-label="Close settings"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside data-testid="settings-section-rail" aria-label="Settings sections" className="hidden w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#070c13] light-theme:border-gray-300 light-theme:bg-gray-50 lg:flex">
            <div className="min-h-0 flex-1 overflow-y-auto p-3 scrollbar-hide">
              {VISIBLE_SETTINGS_SECTIONS.map((group, groupIndex) => (
                <div key={group.label} className={groupIndex === 0 ? '' : 'mt-4'}>
                  <p className="px-2 pb-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500 light-theme:text-gray-500">{group.label}</p>
                  <div className="space-y-0.5">
                    {group.items.map(item => {
                      const active = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => jumpToSection(item.id)}
                          aria-current={active ? 'location' : undefined}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'bg-cyan-400/[0.08] text-cyan-100 ring-1 ring-inset ring-cyan-400/20 light-theme:bg-cyan-50 light-theme:text-cyan-800 light-theme:ring-cyan-200'
                              : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 light-theme:text-gray-600 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-cyan-300 light-theme:bg-cyan-500' : 'bg-slate-700 light-theme:bg-gray-300'}`} />
                          <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-white/[0.07] px-3 py-2.5 text-[9.5px] leading-relaxed text-slate-500 light-theme:border-gray-300 light-theme:text-gray-500">
              Changes save automatically.
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[#070c13] px-3 py-2 light-theme:border-gray-300 light-theme:bg-gray-50 lg:hidden">
              <label htmlFor="settings-section-nav" className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">Section</label>
              <select
                id="settings-section-nav"
                data-testid="settings-section-nav"
                value={activeSection}
                onChange={event => jumpToSection(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0a1018] px-2.5 py-1.5 text-[12px] font-medium text-slate-200 outline-none transition-colors focus:border-cyan-400/50 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-800"
              >
                {VISIBLE_SETTINGS_SECTIONS.map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>

            <main ref={settingsScrollRef} className="relative min-h-0 flex-1 overflow-y-auto text-gray-300 scrollbar-hide light-theme:text-gray-700">
              <div className="mx-auto w-full max-w-5xl space-y-6 p-4 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] sm:p-6 lg:p-8">
                <SettingsPlanSection onOpenPlans={onOpenPlans} />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Model', value: getSelectorModelLabel(activeModel) },
                    { label: 'Units', value: `${getLinearUnitAbbreviation(settings.linearUnits)} · ${settings.coordinatePrecision ?? 2} dp` },
                    { label: 'Projection', value: projectionDisplayCode(settings.projection.epsg) },
                    { label: 'Theme', value: settings.theme === 'light' ? 'Light' : 'Dark' },
                  ].map(item => (
                    <div key={item.label} className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 light-theme:border-gray-200 light-theme:bg-gray-50">
                      <p className="text-[8px] font-bold uppercase tracking-[0.16em] text-slate-500 light-theme:text-gray-500">{item.label}</p>
                      <p className="mt-1 truncate text-[12px] font-semibold text-slate-200 light-theme:text-gray-800">{item.value}</p>
                    </div>
                  ))}
                </div>

            {/* AI Settings Section */}
            <div>
                <h3 id="settings-ai-behavior" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">AI Behavior</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div>
                        <label htmlFor="modelSelector" className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                            AI Model
                            <CogIcon className="w-4 h-4 text-gray-500" />
                        </label>
                        <select 
                            id="modelSelector" 
                            value={selectedModelValue} 
                            onChange={e => onModelChange(e.target.value)} 
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            {availableModels.map(model => (
                                <option key={model} value={model}>{getSelectorModelLabel(model)}</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            {activeModel === AUTO_SELECTOR_OPTION && `Normal mode uses Gemini 3.5 Flash Lite for quick tasks, Gemini Helium at medium reasoning for LSAI, and Gemini 4 Neon for the other complex agents. High Thinking uses ${getSelectorModelLabel(autoHighThinkingModel || 'gemini-4-neon')}.`}
                            {activeModel === 'gemini-3.7-flash' && 'Gemini 3.7 Flash via Vertex AI backend'}
                            {activeModel === 'gemini-3.8-flash' && 'Gemini 3.8 Flash via Vertex AI backend'}
                            {activeModel === 'gemini-4-neon' && 'Gemini 4 Neon (main runner) via Vertex AI backend'}
                            {activeModel === 'gemini-helium' && 'Gemini Helium (fast standard — LSAI runs it at medium reasoning) via Vertex AI backend'}
                            {activeModel === 'gemini-4-carbon' && 'Gemini 4 Carbon (most capable) via Vertex AI backend — set its reasoning below'}
                            {activeModel === 'gemini-4-argon' && 'Gemini 4 Argon via Vertex AI backend — set its reasoning below'}
                            {activeModel.startsWith('claude-') && (settings.anthropicApiKey?.trim() ? 'Anthropic Claude via your own Anthropic key (browser-direct)' : 'Anthropic Claude via Vertex AI backend')}
                            {/^(gpt-|o\d|chatgpt-)/i.test(activeModel) && 'OpenAI via your own OpenAI key (browser-direct)'}
                            {/^grok-/i.test(activeModel) && 'xAI Grok via your own xAI key (browser-direct)'}
                        </p>
                    </div>
                    <div>
                        <label htmlFor="autoThinkingSelector" className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                            High Thinking Model
                            <CogIcon className="w-4 h-4 text-gray-500" />
                        </label>
                        <select
                            id="autoThinkingSelector"
                            value={autoHighThinkingModel || 'gemini-4-neon'}
                            onChange={e => onAutoHighThinkingModelChange?.(e.target.value)}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            {(autoHighThinkingOptions || ['gemini-4-neon', 'gemini-helium', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.7-flash', 'claude-sonnet-5', 'claude-opus-5', 'claude-fable-5']).map(model => (
                                <option key={model} value={model}>{getSelectorModelLabel(model)}</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Used when High Thinking is selected in the command bar. Gemini 4 Neon is the default; Carbon and Argon remain selectable.</p>
                    </div>
                    <div>
                        <label htmlFor="argonReasoningSelector" className="flex items-center gap-2 text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                            High-Thinking Reasoning
                            <CogIcon className="w-4 h-4 text-gray-500" />
                        </label>
                        <select
                            id="argonReasoningSelector"
                            value={settings.argonReasoning ?? 'fast'}
                            onChange={e => handleSettingChange('argonReasoning', e.target.value)}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="fast">Fast (default) — light reasoning</option>
                            <option value="high">High Thinking — deeper reasoning</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Gemini 4 Carbon and Argon run Fast by default to keep latency and thinking-token use low; Neon runs High by default. Helium runs High too, except for LSAI, which runs Medium so chat turns come back faster. Choose High Thinking only when the task needs deeper reasoning.</p>
                    </div>
                    <div>
                        <label htmlFor="aiOutputLanguage" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">AI Output Language</label>
                        <select
                            id="aiOutputLanguage"
                            value={settings.aiOutputLanguage ?? 'en'}
                            onChange={e => handleSettingChange('aiOutputLanguage', e.target.value as Settings['aiOutputLanguage'])}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="en">English (default)</option>
                            <option value="ar">العربية — Modern Standard Arabic</option>
                            <option value="auto">Match my input</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Applies to AI explanations, questions, and chat replies in this session. Coordinates, point IDs, layer names, EPSG codes, JSON keys, and tool names stay in Latin script.</p>
                    </div>
                    <div>
                        <label htmlFor="uncertaintySensitivity" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Uncertainty Sensitivity</label>
                        <select 
                            id="uncertaintySensitivity" 
                            value={settings.uncertaintySensitivity} 
                            onChange={e => handleSettingChange('uncertaintySensitivity', e.target.value)} 
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="low">Low (Fewer flags, higher confidence required)</option>
                            <option value="medium">Medium (Balanced)</option>
                            <option value="high">High (More flags, lower confidence required)</option>
                            <option value="strict">Strict (Flag any potential ambiguity)</option>
                        </select>
                         <p className="text-xs text-gray-500 mt-1">Controls how aggressively the AI flags potential errors or illegible content in PDFs.</p>
                    </div>
                </div>
            </div>
            {/* Experimental Agents */}
            <div>
                <h3 id="settings-experimental-agents" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Experimental Agents</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <label className="flex items-center gap-3 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={experimentalRoadingEnabled}
                            onChange={e => setExperimentalAgentEnabled(AgentType.ROADING_AGENT, e.target.checked)}
                            className={`w-4 h-4 ${themeAccent}`}
                        />
                        <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable Roading Agent (Experimental)</span>
                    </label>
                    <p className="text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_ROADING_WARNING}</p>
                    <p className="text-xs text-gray-400 light-theme:text-gray-600">Off by default. While off, Roading is listed as Experimental / Off, CACP ignores it, and road requests stay with Civil Drafter.</p>
                    {renderExperimentalAgentChip(AgentType.ROADING_AGENT, experimentalRoadingEnabled)}
                    <div className="border-t border-gray-600/60 pt-3 light-theme:border-gray-300">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={experimentalStormwaterEnabled}
                                onChange={e => setExperimentalAgentEnabled(AgentType.STORMWATER_AGENT, e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable Stormwater Agent (Experimental)</span>
                        </label>
                        <p className="mt-2 text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_STORMWATER_WARNING}</p>
                        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">Off by default. While off, Stormwater is listed as Experimental / Off and CACP ignores its skills.</p>
                        {renderExperimentalAgentChip(AgentType.STORMWATER_AGENT, experimentalStormwaterEnabled)}
                    </div>
                    <div className="border-t border-gray-600/60 pt-3 light-theme:border-gray-300">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={experimentalRedlineEnabled}
                                onChange={e => setExperimentalAgentEnabled(AgentType.REDLINE_AGENT, e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable Redline Agent (Experimental)</span>
                        </label>
                        <p className="mt-2 text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_REDLINE_WARNING}</p>
                        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">On by default. While off, Redline is listed as Experimental / Off, its card raises the opt-in chip, and CACP ignores its skills.</p>
                        {renderExperimentalAgentChip(AgentType.REDLINE_AGENT, experimentalRedlineEnabled)}
                    </div>
                    <div className="border-t border-gray-600/60 pt-3 light-theme:border-gray-300">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={experimentalRinexEnabled}
                                onChange={e => setExperimentalAgentEnabled(AgentType.GNSS_AGENT, e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable RINEX Agent (Experimental)</span>
                        </label>
                        <p className="mt-2 text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_RINEX_WARNING}</p>
                        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">On by default. While off, RINEX is listed as Experimental / Off, its card raises the opt-in chip, and CACP ignores its skills.</p>
                        {renderExperimentalAgentChip(AgentType.GNSS_AGENT, experimentalRinexEnabled)}
                    </div>
                    <div className="border-t border-gray-600/60 pt-3 light-theme:border-gray-300">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={experimentalDroneEnabled}
                                onChange={e => setExperimentalAgentEnabled(AgentType.DRONE_AGENT, e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable Drone Agent (Experimental)</span>
                        </label>
                        <p className="mt-2 text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_DRONE_WARNING}</p>
                        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">On by default. While off, Drone is listed as Experimental / Off, its card raises the opt-in chip, and CACP ignores its skills.</p>
                        {renderExperimentalAgentChip(AgentType.DRONE_AGENT, experimentalDroneEnabled)}
                    </div>
                    <div className="border-t border-gray-600/60 pt-3 light-theme:border-gray-300">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={experimentalArEnabled}
                                onChange={e => setExperimentalAgentEnabled(AgentType.AR_AGENT, e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable AR View Agent (Experimental)</span>
                        </label>
                        <p className="mt-2 text-xs text-gray-300/80 light-theme:text-gray-600">{EXPERIMENTAL_AR_WARNING}</p>
                        <p className="mt-1 text-xs text-gray-400 light-theme:text-gray-600">On by default. While off, AR View is listed as Experimental / Off, its card raises the opt-in chip, and CACP ignores its skills.</p>
                        {renderExperimentalAgentChip(AgentType.AR_AGENT, experimentalArEnabled)}
                    </div>
                </div>
            </div>

            <LsaiAwarenessSettings settings={settings} onSettingChange={handleSettingChange} />

            {/* Developer & Testing Section */}
            <div>
                <h3 id="settings-developer-testing" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Developer / Testing</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <AgentTuningPanel mode="local" />
                    <LsaiAwarenessSettings settings={settings} onSettingChange={handleSettingChange} developer />
                    <div>
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={!!settings.debugPreflightEstimate}
                                onChange={e => handleSettingChange('debugPreflightEstimate', e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Show preflight token/cost estimate before AI runs</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1 ml-7">Debug only. Adds an in-chat estimate for input tokens and estimated input-side cost before each request is sent.</p>
                    </div>

                    <div>
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={!!settings.debugGimbalHud}
                                onChange={e => handleSettingChange('debugGimbalHud', e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Show Civil Drafter Visual QA HUD</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1 ml-7">Debug only. Keeps the Visual QA quick thought — including the consolidated Refine action — in chat even after it was dismissed or the HUD was closed.</p>
                    </div>

                    <div>
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={!!settings.debugA2UIDecisionInspector}
                                onChange={e => handleSettingChange('debugA2UIDecisionInspector', e.target.checked)}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Show A2UI Decision 1 shadow inspector</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1 ml-7">Developer only. A docked panel reports what Decision 1 would choose, its confidence, and whether it would differ from the regex router; move it to Floating or Chat from its header. Decision 1 never opens or changes a surface. For every-turn detail, set A2UI_DECISION_DEBUG_ENABLED=true on the backend.</p>
                    </div>

                    <div>
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={!!settings.enableGeoAiDrafting}
                                onChange={e => {
                                    const val = e.target.checked;
                                    handleSettingChange('enableGeoAiDrafting', val);
                                    try { localStorage.setItem('landsurv_enable_geo_ai_drafting', String(val)); } catch {}
                                }}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">Google Maps Aerial Sanity Check (Aerial Synthesis Disabled)</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1 ml-7">Aerial feature synthesis is currently disabled. Civil Drafter drafts strictly from field survey points and uses fast Google Maps imagery only as a visual sanity check in Visual QA.</p>
                    </div>

                    <div>
                        <label htmlFor="forceAgent" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">🔒 Force Agent (testing)</label>
                        <select
                            id="forceAgent"
                            value={settings.forceAgent ?? ''}
                            onChange={e => handleSettingChange('forceAgent', (e.target.value || undefined) as AgentType | undefined)}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="">Off — normal CACP routing</option>
                            {FORCE_AGENT_OPTIONS.filter(agent =>
                                (agent !== AgentType.ROADING_AGENT || experimentalRoadingEnabled) &&
                                (agent !== AgentType.GNSS_AGENT || experimentalRinexEnabled) &&
                                (agent !== AgentType.DRONE_AGENT || experimentalDroneEnabled) &&
                                (agent !== AgentType.AR_AGENT || experimentalArEnabled)
                            ).map(agent => (
                                <option key={agent} value={agent}>{agentConfig[agent]?.label ?? agent}</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Pins interactive chat requests to this agent, bypasses the CACP intent handoff, and disables peer delegation for the turn. Use Civil Drafter to test road or drafting prompts without the Roading Agent taking over. Explicit CACP/internal targets are unaffected. The Force Agent checkbox in each CACP agent&apos;s chat header controls this same switch.</p>
                    </div>

                    <div>
                        <label htmlFor="holidayTheme" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Holiday Theme Override 🎃</label>
                        <select
                            id="holidayTheme"
                            defaultValue={typeof window !== 'undefined' ? localStorage.getItem('landsurv-holiday-theme') || 'auto' : 'auto'}
                            onChange={e => {
                                setHolidayThemeOverride(e.target.value as 'auto' | 'halloween' | 'thanksgiving' | 'christmas' | 'nye' | 'none');
                                // Force page refresh to apply theme immediately
                                window.location.reload();
                            }}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="auto">Auto (based on date)</option>
                            <option value="halloween">🦇 Halloween (flying bats)</option>
                            <option value="thanksgiving">🦃 Thanksgiving (wheat, corn, hay bale + full moon)</option>
                            <option value="christmas">🎄 Christmas (snowflakes + gold stars)</option>
                            <option value="nye">🎆 New Year's Eve (starfield + fireworks)</option>
                            <option value="none">Off (no holiday decorations)</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Override the holiday theme for testing. Auto mode follows the DevOps → Holiday calendar (defaults: Halloween Oct 25-Nov 1, Thanksgiving Nov 2-30, Christmas Dec 1-25, NYE Dec 26-Jan 1).</p>
                    </div>

                    <div>
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                defaultChecked={typeof window !== 'undefined' && localStorage.getItem('landsurv_reduced_motion') === 'true'}
                                onChange={e => {
                                    const on = e.target.checked;
                                    if (on) {
                                        localStorage.setItem('landsurv_reduced_motion', 'true');
                                        document.documentElement.setAttribute('data-reduced-motion', 'true');
                                    } else {
                                        localStorage.removeItem('landsurv_reduced_motion');
                                        document.documentElement.removeAttribute('data-reduced-motion');
                                    }
                                }}
                                className={`w-4 h-4 ${themeAccent}`}
                            />
                            <span className="text-sm font-medium text-gray-300 light-theme:text-gray-700">🛑 Reduce motion (disable pulsing / shimmering animations)</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1 ml-7">Turns off the looping pulse, shimmer, and ping animations on agent cards and status badges. Off by default — animations stay on even if your OS has "Reduce motion" enabled. Applies immediately and persists across reloads.</p>
                    </div>

                </div>
            </div>
            {/* Canvas & Display Section */}
            <div>
                <h3 id="settings-canvas-display" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Canvas & Display</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 grid grid-cols-1 sm:grid-cols-2 gap-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div>
                        <label htmlFor="linearUnits" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Linear Units</label>
                        <select
                            id="linearUnits"
                            value={settings.linearUnits || 'usSurveyFoot'}
                            onChange={e => handleSettingChange('linearUnits', e.target.value as LinearUnit)}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            {LINEAR_UNIT_OPTIONS.map(option => (
                                <option key={option.value} value={option.value}>{option.label} ({option.abbreviation})</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1 light-theme:text-gray-600">
                            Used for typed line lengths and drafting display. Current abbreviation: {getLinearUnitAbbreviation(settings.linearUnits)}
                        </p>
                    </div>
                    <div>
                        <label htmlFor="northArrowStyle" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">North Arrow Style</label>
                        <select 
                            id="northArrowStyle" 
                            value={settings.northArrowStyle} 
                            onChange={e => handleSettingChange('northArrowStyle', e.target.value)} 
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="classic">Classic</option>
                            <option value="modern">Modern</option>
                            <option value="elegant">Elegant</option>
                        </select>
                    </div>
                    <div>
                        <label htmlFor="northArrowPosition" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">North Arrow Position</label>
                        <select 
                            id="northArrowPosition" 
                            value={settings.northArrowPosition} 
                            onChange={e => handleSettingChange('northArrowPosition', e.target.value)} 
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="left">Top Left</option>
                            <option value="right">Top Right</option>
                        </select>
                    </div>
                    <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3 light-theme:border-cyan-300 light-theme:bg-cyan-50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div className="text-sm font-semibold text-cyan-300 light-theme:text-cyan-700">Point Studio</div>
                                <p className="text-xs text-gray-400 light-theme:text-gray-600">
                                    Named point styles now own symbols, labels, and efficiency behavior. Open the studio to edit styles and assignments.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={onOpenPointStudio}
                                disabled={!onOpenPointStudio}
                                className="rounded-md border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50 light-theme:text-cyan-800"
                            >
                                Open Point Studio
                            </button>
                        </div>
                    </div>
                    <div>
                        <label htmlFor="pointAttributeScaling" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Point Attribute Scaling</label>
                        <select 
                            id="pointAttributeScaling" 
                            value={settings.pointAttributeScaling} 
                            onChange={e => handleSettingChange('pointAttributeScaling', e.target.value)} 
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="screen">Locked Screen Size (Recommended for speed)</option>
                            <option value="world">Scale with Zoom (World-Relative)</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1 light-theme:text-gray-600">
                            Controls whether survey point attributes (Point Number, Elevation, Description) stay locked to a constant screen size or scale with zoom. Keeping point attributes locked prevents performance lag with large point sets.
                        </p>
                    </div>
                    <div>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.showPointSymbols === true}
                                onChange={e => handleSettingChange('showPointSymbols', e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Enable Point Symbols</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Off by default while symbol rendering is being stabilized. Turn this on to show matching custom, CAD Manager, and built-in symbols normally.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.pointEfficiencyMode === true}
                                onChange={e => handleSettingChange('pointEfficiencyMode', e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Point Efficiency Mode</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Draws points as a compressed dot cloud and skips their labels, symbols, and callouts when zoomed out or when the view holds a lot of points. Full detail returns as you zoom in. Off by default; a large point import will offer to turn it on.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.pointCurveFitting === true}
                                onChange={e => handleSettingChange('pointCurveFitting', e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Fit Curves from PC / POC / PT Shots</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Draws a run of PC, POC, and PT shots as one native arc instead of short chords. Off by default: curved edges draft as polylines through every shot.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={!!settings.showCacpNotifications}
                                onChange={e => handleSettingChange('showCacpNotifications', e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Show CACP Activity Notifications</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Display ephemeral pill notifications in the bottom-left when agents talk to each other via the Cross-Agent Communications Protocol. Off by default.
                                </span>
                            </span>
                        </label>
                        <label className={`mt-2 ml-7 flex items-start gap-3 ${settings.showCacpNotifications ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                            <input
                                type="checkbox"
                                checked={!!settings.showCacpHandlerNotifications}
                                disabled={!settings.showCacpNotifications}
                                onChange={e => handleSettingChange('showCacpHandlerNotifications', e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-xs font-medium text-gray-300 light-theme:text-gray-700">Include Internal Handler Phase</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Shows deeper CACP dispatch steps in notifications for debugging. Keep off for quieter day-to-day use.
                                </span>
                            </span>
                        </label>
                    </div>
                </div>
            </div>
            {/* Command Bar Section */}
            <div>
                <h3 id="settings-command-bar" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Command Bar</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 grid grid-cols-1 sm:grid-cols-2 gap-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div className="sm:col-span-2">
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                defaultChecked={isScoutAnimationEnabled()}
                                onChange={e => setScoutAnimationEnabled(e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Scout animation</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Shows the walking Scout surveyor above the command bar while a run is active. Off by default; this only controls the mascot and its trail.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div>
                        <label htmlFor="command-bar-scale" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Text Scale</label>
                        <select
                            id="command-bar-scale"
                            value={settings.commandBar?.textScale ?? 1.15}
                            onChange={e => handleCommandBarChange({ textScale: Number(e.target.value) })}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value={0.9}>Compact (90%)</option>
                            <option value={1}>Standard (100%)</option>
                            <option value={1.15}>Comfortable (115%)</option>
                            <option value={1.3}>Large (130%)</option>
                            <option value={1.45}>Extra large (145%)</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1 light-theme:text-gray-600">
                            Scales text in the docked command bar. The default is 15% larger than standard.
                        </p>
                    </div>
                    <div className="space-y-3">
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.commandBar?.showShortcutHints ?? true}
                                onChange={e => handleCommandBarChange({ showShortcutHints: e.target.checked })}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Show Shortcut Hints</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Keeps the Space / Shift+Space prompts visible on the resting command rows.
                                </span>
                            </span>
                        </label>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.commandBar?.showStatusBadges ?? true}
                                onChange={e => handleCommandBarChange({ showStatusBadges: e.target.checked })}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Show SNAP / ORTHO Status</span>
                                <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                    Shows the running-snap and ortho badges at the right of the command history row.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div className="sm:col-span-2">
                        <span className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-1 light-theme:text-gray-600">Preview</span>
                        <div
                            className="rounded-md border border-gray-600 bg-gray-800/70 px-3 py-2 font-mono text-gray-300 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-800"
                            style={{ fontSize: `${12 * (settings.commandBar?.textScale ?? 1.15)}px` }}
                        >
                            <span className="text-cyan-400">CAD</span> &gt; Press Space
                            <span className="ml-3 text-emerald-400">AI</span> &gt; Shift+Space
                        </div>
                    </div>
                </div>
            </div>
            {/* Feature Timeline Section */}
            <div>
                <h3 id="settings-timeline" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Feature Timeline</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <label className="flex items-start gap-3 cursor-pointer">
                        <input
                            type="checkbox"
                            data-testid="timeline-setting-toggle"
                            checked={timelineEnabled}
                            onChange={event => {
                                if (event.target.checked) enableTimeline();
                                else disableTimeline();
                            }}
                            className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                        />
                        <span>
                            <span className="block text-sm font-medium text-gray-300 light-theme:text-gray-700">Enable Feature Timeline</span>
                            <span className="block text-xs text-gray-500 mt-0.5 light-theme:text-gray-600">
                                Off by default for rollout. Adds the timeline above the command bar and groups point imports under their sketch. Turn this off to hide the timeline without deleting its history.
                            </span>
                        </span>
                    </label>
                    <p className="text-xs text-gray-500 light-theme:text-gray-600">
                        Once enabled, the Timeline button in the command bar shows or hides the dock. Its options menu contains the disable switch.
                    </p>
                </div>
            </div>
            {/* Graphics & WebGPU Acceleration Section */}
            <div>
                <h3 id="settings-graphics" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800 flex items-center gap-2">
                    <span className="text-emerald-400 font-mono text-base font-bold">GPU</span>
                    <span>Graphics &amp; WebGPU Acceleration</span>
                </h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div>
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={webgpuEnabled}
                                onChange={e => handleWebgpuEnabledChange(e.target.checked)}
                                className={`mt-0.5 h-4 w-4 rounded border-gray-500 bg-gray-700 ${themeAccent} focus:ring-2 ${themeFocusRing}`}
                            />
                            <span>
                                <span className="block text-sm font-medium text-gray-200 light-theme:text-gray-800">Enable WebGPU Hardware Acceleration</span>
                                <span className="block text-xs text-gray-400 mt-0.5 light-theme:text-gray-600">
                                    Renders basemap imagery, anti-aliased linework, and compressed point clouds on the GPU. Turn it off to force the Canvas2D fallback, which helps on machines with unstable graphics drivers.
                                </span>
                            </span>
                        </label>
                    </div>
                    <div>
                        <label htmlFor="webgpu-power" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">GPU Power Preference</label>
                        <select
                            id="webgpu-power"
                            value={gpuPower}
                            onChange={e => handleGpuPowerChange(e.target.value as GpuPowerPreference)}
                            className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                        >
                            <option value="high-performance">High Performance (Discrete GPU)</option>
                            <option value="low-power">Low Power (Integrated GPU / Battery Saver)</option>
                            <option value="default">Default (System Decision)</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1 light-theme:text-gray-600">
                            Asks the browser for a discrete or integrated GPU. The viewport re-initialises its renderer immediately when this changes.
                        </p>
                    </div>
                    <div className="flex items-start gap-2 pt-1 border-t border-gray-600/50">
                        <span className={`mt-1 h-2 w-2 rounded-full shrink-0 ${!webgpuSupported || gpuProbeFailed ? 'bg-red-500' : gpuReady ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        <span className="text-xs text-gray-400 light-theme:text-gray-600">
                            {!webgpuSupported
                                ? 'This browser does not expose WebGPU, so the Canvas2D fallback is always used.'
                                : !webgpuEnabled
                                    ? 'WebGPU is available but turned off — the Canvas2D fallback is in use.'
                                    : !gpuProbe
                                        ? 'Checking for a compatible GPU adapter…'
                                        : !gpuProbe.adapterAvailable
                                            ? `WebGPU is enabled but no GPU adapter initialized${gpuProbe.error ? ` (${gpuProbe.error})` : ''}. Using Canvas2D.`
                                            : `WebGPU adapter ready${gpuProbe.adapterLabel ? ` — ${gpuProbe.adapterLabel}` : ''}. Basemap, linework, and compressed points use the GPU.`}
                        </span>
                    </div>
                </div>
            </div>
            {/* Point Labeling Section */}
            <div>
                <h3 id="settings-point-labeling" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Point Labeling</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div>
                        <label htmlFor="point-label-style" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Numbering Style</label>
                        <select id="point-label-style" value={settings.pointLabelingSettings.style} onChange={e => handlePointLabelingChange('style', e.target.value)} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}>
                            <option value="numeric">Numeric (1, 2, 3...)</option>
                            <option value="alphabetic">Alphabetic (A, B, C...)</option>
                        </select>
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label htmlFor="point-label-prefix" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Prefix</label>
                            <input type="text" id="point-label-prefix" value={settings.pointLabelingSettings.prefix} onChange={e => handlePointLabelingChange('prefix', e.target.value)} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`} />
                        </div>
                        <div className="flex-1">
                            <label htmlFor="point-label-next" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Next Number</label>
                            <input type="number" id="point-label-next" min="1" value={settings.pointLabelingSettings.nextNumber} onChange={e => handlePointLabelingChange('nextNumber', parseInt(e.target.value, 10) || 1)} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`} />
                        </div>
                    </div>
                </div>
            </div>
             {/* Coordinate Systems Section */}
            <div className={pulseProjection ? 'animate-pulse' : ''}>
                <h3 id="settings-coordinate-system" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Coordinate System</h3>
                <div className={`bg-gray-700/50 p-4 rounded-lg border space-y-3 light-theme:bg-gray-100 ${pulseProjection ? 'border-cyan-500 shadow-lg shadow-cyan-500/50' : 'border-gray-600 light-theme:border-gray-300'}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-xs text-gray-400">Select a State Plane zone to enable GPS functionality and GIS data plotting.</p>
                            <p className="mt-0.5 text-[11px] text-gray-500">Or auto-pick the local zone and projection from your GPS fix.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => void handleDetectProjectionFromGps()}
                            disabled={isDetectingProjection}
                            className="shrink-0 rounded-md border border-teal-500/40 bg-teal-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-teal-300 transition-colors hover:bg-teal-600/25 disabled:cursor-not-allowed disabled:opacity-50 light-theme:border-teal-600 light-theme:text-teal-700"
                        >
                            {isDetectingProjection ? 'Locating…' : 'Use my GPS location'}
                        </button>
                    </div>
                    {projectionGpsError && (
                        <p role="alert" className="text-[11px] text-red-400">{projectionGpsError}</p>
                    )}
                     <div className="flex items-center gap-4">
                        <div className="flex-1">
                        <label htmlFor="state-select" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">State</label>
                        <select id="state-select" value={settings.projection.state || ''} onChange={handleStateChange} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}>
                            <option value="">Select State...</option>
                            {projectionStates.map(s => <option key={s.code} value={s.name}>{s.name}</option>)}
                        </select>
                        </div>
                        <div className="flex-1">
                        <label htmlFor="zone-select" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Zone</label>
                        <select id="zone-select" value={settings.projection.epsg || ''} onChange={handleZoneChange} disabled={!settings.projection.state} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} disabled:opacity-50 light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}>
                            <option value="">Select Zone...</option>
                            {availableZones.map(z => <option key={z.epsg} value={z.epsg}>{z.name} ({projectionDisplayCode(z.epsg)})</option>)}
                        </select>
                        </div>
                    </div>
                    <div className="pt-3 border-t border-gray-600/60 light-theme:border-gray-300">
                        <GlobalCrsPicker
                            currentEpsg={settings.projection.epsg}
                            bbox={projectBboxWgs84 ?? null}
                            gpsPosition={gpsPosition ?? null}
                            onSelect={(projection) => onSettingsChange(prev => ({
                                ...prev,
                                projection,
                            }))}
                        />
                    </div>
                </div>
            </div>
            {/* Map Imagery Overlay Section */}
            <div id="google-maps-overlay-section" ref={googleMapsSectionRef}>
                <h3 id="settings-imagery" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Map Imagery Overlay</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <label htmlFor="gmEnabled" className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" id="gmEnabled"
                            checked={settings.googleMaps?.enabled ?? false}
                            onChange={e => handleGoogleMapsChange('enabled', e.target.checked)}
                            className="h-5 w-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500"
                        />
                        <span className="font-medium text-gray-200 light-theme:text-gray-800">Enable map imagery overlay on canvas</span>
                    </label>
                    <label htmlFor="gmTileDownloadsEnabled" className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" id="gmTileDownloadsEnabled"
                            checked={settings.googleMaps?.tileDownloadsEnabled ?? true}
                            onChange={e => handleGoogleMapsChange('tileDownloadsEnabled', e.target.checked)}
                            className="h-5 w-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500"
                        />
                        <span className="text-sm text-gray-200 light-theme:text-gray-800">Fetch new map tiles on pan/zoom (drawn tiles stay visible when off)</span>
                    </label>
                    <label htmlFor="gmShowDownloadOverlay" className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" id="gmShowDownloadOverlay"
                            checked={settings.googleMaps?.showDownloadOverlay ?? true}
                            onChange={e => handleGoogleMapsChange('showDownloadOverlay', e.target.checked)}
                            className="h-5 w-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500"
                        />
                        <span className="text-sm text-gray-200 light-theme:text-gray-800">Show map progress halos &amp; percentage overlay on canvas</span>
                    </label>
                    <p className="text-xs text-gray-500 light-theme:text-gray-500">
                        Renders NAIP aerial imagery by default, reprojected to match the project CRS. Google satellite, hybrid, roadmap, and terrain are also available, plus public orthoimagery, topo, and LiDAR hillshade providers from PASDA and all 50 US State + DC GIS clearinghouses. Requires a project projection to be set.
                    </p>

                    <div className="space-y-2 rounded-md border border-cyan-500/20 bg-cyan-500/5 p-3 light-theme:border-cyan-300 light-theme:bg-cyan-50">
                        <p className="text-xs text-cyan-100/85 light-theme:text-cyan-900">
                            Map imagery is included with Business CAD. A Free CAD trial device may download imagery while its 20 trial inferences remain; after that, LandSurv-funded map downloads pause and drawing, editing, and exports stay free.
                        </p>
                        <p className="text-[11px] text-cyan-100/55 light-theme:text-cyan-800/75">
                            Google Static Maps normally uses LandSurv's shared server-side key from Google Cloud Secret Manager, so no personal key is needed. You can use your own Google Static Maps API key instead to keep Google satellite, hybrid, road, and terrain imagery after the trial inferences are used.
                        </p>
                        <div>
                            <label htmlFor="gmApiKey" className="block text-[11px] font-semibold uppercase tracking-wide text-cyan-100/70 light-theme:text-cyan-900/80">
                                My Google Static Maps API key (optional)
                            </label>
                            <input
                                id="gmApiKey"
                                type="password"
                                autoComplete="off"
                                spellCheck={false}
                                value={settings.googleMaps?.apiKey ?? ''}
                                onChange={e => handleGoogleMapsChange('apiKey', e.target.value || undefined)}
                                placeholder="AIza…"
                                className={`mt-1 w-full rounded-md border border-cyan-500/25 bg-gray-800 p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:border-cyan-300 light-theme:bg-white light-theme:text-gray-900`}
                            />
                            <p className="mt-1 text-[10.5px] text-cyan-100/50 light-theme:text-cyan-800/70">
                                Stored on this device only. NAIP, USGS, PASDA, and State GIS clearinghouse imagery use the LandSurv proxy and remain part of Business CAD.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                            <label htmlFor="gmMapType" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Map Provider &amp; State Clearinghouse</label>
                            <MapBasemapProviderSelect
                                variant="settings-page"
                                selectId="gmMapType"
                                collectionSelectId="gmPasdaSource"
                                googleMaps={settings.googleMaps}
                                onChange={patch => {
                                    onSettingsChange(prev => ({
                                        ...prev,
                                        googleMaps: {
                                            ...gmDefaults,
                                            ...(prev.googleMaps ?? {}),
                                            ...patch,
                                        },
                                    }));
                                }}
                            />
                        </div>
                        <div>
                            <label htmlFor="gmScale" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Resolution (scale)</label>
                            <select id="gmScale"
                                value={String(settings.googleMaps?.scale ?? 2)}
                                onChange={e => handleGoogleMapsChange('scale', parseInt(e.target.value, 10) === 2 ? 2 : 1)}
                                className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                            >
                                <option value="1">1× (standard)</option>
                                <option value="2">2× (Retina)</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label htmlFor="gmTileRadius" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                            Map tile download radius around points
                        </label>
                        <div className="flex items-center gap-2">
                            <input type="number" id="gmTileRadius" min="0" step="25"
                                value={settings.googleMaps?.tileRadiusFt ?? 250}
                                onChange={e => handleGoogleMapsChange('tileRadiusFt', Math.max(0, Number(e.target.value) || 0))}
                                className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                            />
                            <span className="shrink-0 text-sm text-gray-400 light-theme:text-gray-500">ft</span>
                        </div>
                        <p className="mt-1 text-xs text-gray-500 light-theme:text-gray-500">
                            Only tiles within this distance of the project points are downloaded. Default 250 ft; 0 keeps tiles tight to the point extent. Projects with no points keep the full visible area.
                        </p>
                    </div>

                    <div>
                        <label htmlFor="gmOpacity" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                            Opacity: {Math.round((settings.googleMaps?.opacity ?? 1.0) * 100)}%
                        </label>
                        <input type="range" id="gmOpacity" min="0" max="1" step="0.05"
                            value={settings.googleMaps?.opacity ?? 1.0}
                            onChange={e => handleGoogleMapsChange('opacity', parseFloat(e.target.value))}
                            className="w-full"
                        />
                    </div>

                    {settings.googleMaps?.mapType === 'hybrid' && (
                        <label htmlFor="gmLabels" className="flex items-center gap-3 cursor-pointer">
                            <input type="checkbox" id="gmLabels"
                                checked={settings.googleMaps?.showLabels ?? true}
                                onChange={e => handleGoogleMapsChange('showLabels', e.target.checked)}
                                className="h-5 w-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500"
                            />
                            <span className="text-sm text-gray-300 light-theme:text-gray-700">Show road / place labels on hybrid (off = plain satellite)</span>
                        </label>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="gmLang" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Language (optional)</label>
                            <input type="text" id="gmLang"
                                value={settings.googleMaps?.language ?? ''}
                                onChange={e => handleGoogleMapsChange('language', e.target.value || undefined)}
                                placeholder="en"
                                className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                            />
                        </div>
                        <div>
                            <label htmlFor="gmRegion" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Region bias (optional)</label>
                            <input type="text" id="gmRegion"
                                value={settings.googleMaps?.region ?? ''}
                                onChange={e => handleGoogleMapsChange('region', e.target.value || undefined)}
                                placeholder="US"
                                className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                            />
                        </div>
                    </div>

                    {(settings.googleMaps?.mapType === 'roadmap' || settings.googleMaps?.mapType === 'terrain') && (
                        <div>
                            <label htmlFor="gmStyle" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Styled Maps JSON (optional)</label>
                            <textarea id="gmStyle"
                                value={settings.googleMaps?.styleJson ?? ''}
                                onChange={e => handleGoogleMapsChange('styleJson', e.target.value || undefined)}
                                rows={4}
                                placeholder='[{"featureType":"poi","stylers":[{"visibility":"off"}]}]'
                                className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-xs font-mono text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                            />
                            <p className="text-xs text-gray-500 mt-1">
                                Paste a Styled Maps JSON array (e.g. from <a href="https://mapstyle.withgoogle.com/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline">mapstyle.withgoogle.com</a>). Ignored for satellite/hybrid.
                            </p>
                        </div>
                    )}
                </div>
            </div>
            {/* Geospatial AI Engine (SamGeo & SAM-Road) Section */}
            <div>
                <div className="flex items-center justify-between mb-2">
                    <h3 id="settings-geo-ai" className="scroll-mt-4 text-lg font-semibold text-gray-100 light-theme:text-gray-800">Geospatial AI Engine (SamGeo &amp; SAM-Road)</h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Dual-Mode
                    </span>
                </div>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <p className="text-xs text-gray-400 light-theme:text-gray-600">
                        Powers automated site vectorization (e.g. asking Civil Drafter <span className="font-mono text-cyan-300">&ldquo;Draw the driveways&rdquo;</span>, tracing parking, or extracting road centerlines) using Segment-Geospatial and SAM-Road.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label
                            className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-colors ${
                                (settings.geoAiMode ?? 'local') === 'local'
                                    ? 'bg-emerald-950/30 border-emerald-500/50 text-emerald-200'
                                    : 'bg-gray-800/60 border-gray-700 text-gray-300 hover:border-gray-500'
                            }`}
                        >
                            <div className="flex items-center gap-2 mb-1">
                                <input
                                    type="radio"
                                    name="geoAiMode"
                                    value="local"
                                    checked={(settings.geoAiMode ?? 'local') === 'local'}
                                    onChange={() => handleGeoAiModeChange('local')}
                                    className="h-4 w-4 text-emerald-500 focus:ring-emerald-500"
                                />
                                <span className="font-semibold text-sm">Local / Desktop Worker</span>
                            </div>
                            <span className="text-xs text-gray-400 pl-6">
                                Runs on your workstation GPU (NVIDIA CUDA / Apple Silicon) at <strong>$0 cloud cost</strong>. Ideal for local privacy &amp; large drone flights.
                            </span>
                        </label>

                        <label
                            className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-colors ${
                                settings.geoAiMode === 'cloud'
                                    ? 'bg-cyan-950/30 border-cyan-500/50 text-cyan-200'
                                    : 'bg-gray-800/60 border-gray-700 text-gray-300 hover:border-gray-500'
                            }`}
                        >
                            <div className="flex items-center gap-2 mb-1">
                                <input
                                    type="radio"
                                    name="geoAiMode"
                                    value="cloud"
                                    checked={settings.geoAiMode === 'cloud'}
                                    onChange={() => handleGeoAiModeChange('cloud')}
                                    className="h-4 w-4 text-cyan-500 focus:ring-cyan-500"
                                />
                                <span className="font-semibold text-sm">Cloud Run (Scale-to-Zero)</span>
                            </div>
                            <span className="text-xs text-gray-400 pl-6">
                                On-demand hosted inference container. Scales to 0 when idle (<strong>$0.00 idle cost</strong>, ~cents per active job).
                            </span>
                        </label>
                    </div>

                    {(settings.geoAiMode ?? 'local') === 'local' && (
                        <div className="pt-2 border-t border-gray-600/60 space-y-2">
                            <label htmlFor="localGeoAiEndpoint" className="block text-xs font-medium text-gray-400 light-theme:text-gray-500">
                                Local Daemon Endpoint URL
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    id="localGeoAiEndpoint"
                                    value={settings.localGeoAiEndpoint ?? 'http://127.0.0.1:8765'}
                                    onChange={e => handleLocalGeoAiEndpointChange(e.target.value)}
                                    placeholder="http://127.0.0.1:8765"
                                    className={`flex-1 bg-gray-800 border border-gray-600 rounded-md p-2 text-sm text-gray-200 font-mono focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                />
                                <button
                                    type="button"
                                    onClick={handleProbeGeoAi}
                                    disabled={isProbingGeoAi}
                                    className="px-3 py-2 text-xs font-semibold rounded-md border border-emerald-500/40 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 transition-colors disabled:opacity-50"
                                >
                                    {isProbingGeoAi ? 'Testing...' : 'Test Connection'}
                                </button>
                            </div>

                            {geoAiProbeResult && (
                                <div
                                    className={`p-2.5 rounded-md text-xs border ${
                                        geoAiProbeResult.status === 'ok'
                                            ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                                            : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                                    }`}
                                >
                                    {geoAiProbeResult.message}
                                </div>
                            )}

                            <p className="text-[11px] text-gray-500">
                                Quick start: Run <code className="px-1 py-0.5 rounded bg-gray-800 text-gray-300 font-mono">python -m cli_anything.samgeo</code> on your desktop to serve on port 8765.
                            </p>
                        </div>
                    )}
                </div>
            </div>
            {/* NTRIP Settings Section */}
            <div>
                <h3 id="settings-ntrip" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">NTRIP Caster Settings</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <label htmlFor="ntripEnabled" className="flex items-center gap-3 cursor-pointer">
                        <input type="checkbox" id="ntripEnabled"
                            checked={settings.ntrip.enabled}
                            onChange={e => handleNtripChange('enabled', e.target.checked)}
                            className={`h-5 w-5 rounded bg-gray-800 border-gray-600 text-blue-500 focus:ring-blue-500`}
                        />
                        <span className="font-medium text-gray-200 light-theme:text-gray-800">Enable NTRIP Corrections</span>
                    </label>

                    {settings.ntrip.enabled && (
                        <div className="space-y-3 pt-3 border-t border-gray-600 light-theme:border-gray-300">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="ntripHost" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Host/IP Address</label>
                                    <input type="text" id="ntripHost"
                                        value={settings.ntrip.host}
                                        onChange={e => handleNtripChange('host', e.target.value)}
                                        placeholder="caster.example.com"
                                        className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="ntripPort" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Port</label>
                                    <input type="number" id="ntripPort"
                                        value={settings.ntrip.port}
                                        onChange={e => handleNtripChange('port', parseInt(e.target.value, 10) || 2101)}
                                        className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                    />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="ntripMountpoint" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Mountpoint</label>
                                <input type="text" id="ntripMountpoint"
                                    value={settings.ntrip.mountpoint}
                                    onChange={e => handleNtripChange('mountpoint', e.target.value)}
                                    placeholder="RTCM3_NEAR"
                                    className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="ntripUsername" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Username</label>
                                    <input type="text" id="ntripUsername"
                                        value={settings.ntrip.username}
                                        onChange={e => handleNtripChange('username', e.target.value)}
                                        className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="ntripPassword" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Password</label>
                                    <input type="password" id="ntripPassword"
                                        value={settings.ntrip.password || ''}
                                        onChange={e => handleNtripChange('password', e.target.value)}
                                        className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}
                                    />
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
             {/* Cut Sheet Defaults Section */}
            <div>
                <h3 id="settings-cutsheet" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Cut Sheet Defaults</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 grid grid-cols-2 gap-4 light-theme:bg-gray-100 light-theme:border-gray-300">
                    <div>
                        <label htmlFor="companyName" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Company Name</label>
                        <input type="text" id="companyName" value={settings.defaultCutSheetInfo.companyName} onChange={e => handleDefaultInfoChange('companyName', e.target.value)} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}/>
                    </div>
                    <div>
                        <label htmlFor="crewChief" className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">Crew Chief</label>
                        <input type="text" id="crewChief" value={settings.defaultCutSheetInfo.crewChief} onChange={e => handleDefaultInfoChange('crewChief', e.target.value)} className={`w-full bg-gray-700 border border-gray-600 rounded-md p-2 text-sm text-gray-200 focus:outline-none focus:ring-2 ${themeFocusRing} light-theme:bg-white light-theme:border-gray-300 light-theme:text-gray-900`}/>
                    </div>
                </div>
            </div>
            
            {/* Notion Integration Section */}
            <div>
                <h3 id="settings-notion" className="scroll-mt-4 text-lg font-semibold text-gray-100 mb-2 light-theme:text-gray-800">Notion Integration</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3 light-theme:bg-gray-100 light-theme:border-gray-300">
                    {!settings.notion?.enabled ? (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-400 light-theme:text-gray-600">
                                Connect your Notion workspace to export fieldbook entries, points, and project data directly to Notion pages.
                            </p>
                            <button
                                onClick={() => {
                                    // For now, show manual token entry
                                    const token = prompt('Enter your Notion Integration Token:\n\nTo get a token:\n1. Go to https://www.notion.so/my-integrations\n2. Create a new integration\n3. Copy the Internal Integration Token\n4. Paste it here');
                                    if (token) {
                                        onSettingsChange(prev => ({
                                            ...prev,
                                            notion: {
                                                enabled: true,
                                                accessToken: token,
                                                workspaceName: 'My Workspace',
                                            }
                                        }));
                                    }
                                }}
                                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium transition-colors"
                            >
                                Connect Notion
                            </button>
                            <p className="text-xs text-gray-500 light-theme:text-gray-500">
                                You'll need to create a Notion integration at <a href="https://www.notion.so/my-integrations" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline">notion.so/my-integrations</a>
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full bg-green-500"></div>
                                        <span className="font-medium text-gray-200 light-theme:text-gray-800">Connected to Notion</span>
                                    </div>
                                    <p className="text-sm text-gray-400 light-theme:text-gray-600 mt-1">
                                        {settings.notion.workspaceName || 'Workspace Connected'}
                                    </p>
                                    {settings.notion.lastSync && (
                                        <p className="text-xs text-gray-500 light-theme:text-gray-500 mt-1">
                                            Last sync: {new Date(settings.notion.lastSync).toLocaleString()}
                                        </p>
                                    )}
                                </div>
                                <button
                                    onClick={() => {
                                        if (confirm('Disconnect from Notion? You can reconnect anytime.')) {
                                            onSettingsChange(prev => ({
                                                ...prev,
                                                notion: {
                                                    enabled: false,
                                                    accessToken: undefined,
                                                    workspaceId: undefined,
                                                    workspaceName: undefined,
                                                    databaseId: undefined,
                                                    lastSync: undefined,
                                                }
                                            }));
                                        }
                                    }}
                                    className="px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded-md text-sm transition-colors"
                                >
                                    Disconnect
                                </button>
                            </div>
                            
                            {settings.notion.databaseId && (
                                <div className="pt-3 border-t border-gray-600 light-theme:border-gray-300">
                                    <label className="block text-sm font-medium text-gray-400 mb-1 light-theme:text-gray-500">
                                        Default Database
                                    </label>
                                    <p className="text-sm text-gray-300 light-theme:text-gray-700">
                                        Exports will be sent to the configured database
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
            
            {/* A2UI behavior — surfaces are constructed on demand in chat. */}
            <div>
                <h3 id="settings-surfaces" className="scroll-mt-4 text-lg font-semibold text-cyan-400 mb-2">Agent Surfaces</h3>
                <div className="bg-gray-700/50 p-4 rounded-lg border border-gray-600 space-y-3">
                    <p className="text-sm text-gray-400">
                        Surfaces are built by the agents when a request calls for one — there is no separate
                        catalog or launcher in the workspace. These controls only tune how those surfaces behave.
                    </p>

                    <div className="flex items-start justify-between gap-4 border-t border-gray-600 pt-3">
                        <div>
                            <h4 className="font-semibold text-gray-200">Auto-open CACP review</h4>
                            <p className="text-sm text-gray-400 mt-0.5">
                                Raise a CACP review surface when inter-agent traffic is blocked by policy, errors out,
                                or needs a routing decision. Re-dispatch always runs through the CACP policy gate.
                            </p>
                        </div>
                        <label className="inline-flex shrink-0 items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={settings.a2ui?.autoOpenCacpReview === true}
                                onChange={event => onSettingsChange(prev => ({
                                    ...prev,
                                    a2ui: { ...prev.a2ui, autoOpenCacpReview: event.target.checked },
                                }))}
                                className="h-4 w-4 accent-emerald-500"
                                aria-label="Auto-open the CACP traffic review surface"
                            />
                            <span className="text-sm text-gray-300">Enabled</span>
                        </label>
                    </div>

                    <div className="flex items-center justify-between gap-4 border-t border-gray-600 pt-3">
                        <div>
                            <h4 className="font-semibold text-gray-200">Default surface size</h4>
                            <p className="text-sm text-gray-400 mt-0.5">New surfaces open at this width; the size button in the surface header cycles it.</p>
                        </div>
                        <select
                            value={settings.a2ui?.defaultSize ?? 'standard'}
                            onChange={event => onSettingsChange(prev => ({
                                ...prev,
                                a2ui: { ...prev.a2ui, defaultSize: event.target.value as 'compact' | 'standard' | 'wide' | 'fullscreen' },
                            }))}
                            aria-label="Default surface size"
                            className="rounded-md border border-gray-600 bg-gray-800 px-2 py-1.5 text-sm text-gray-200 outline-none focus:border-cyan-400/60"
                        >
                            <option value="compact">Compact</option>
                            <option value="standard">Standard</option>
                            <option value="wide">Wide</option>
                            <option value="fullscreen">Fullscreen</option>
                        </select>
                    </div>

                    <p className="border-t border-gray-600 pt-3 text-xs text-gray-500">
                        Try asking in chat: “show the CACP manifests” or “review blocked CACP traffic”.
                    </p>
                </div>
            </div>

            {/* Session Reset Section */}
            <div>
                <h3 id="settings-danger" className="scroll-mt-4 text-lg font-semibold text-red-400 mb-2">Danger Zone</h3>
                <div className="bg-red-900/20 p-4 rounded-lg border border-red-500/30 flex items-center justify-between">
                    <div>
                        <h4 className="font-semibold text-gray-200">Reset Session</h4>
                        <p className="text-sm text-red-300/80">This will clear all data and start a new session. This action cannot be undone.</p>
                    </div>
                    <button 
                        onClick={() => {
                            if (isConfirmingReset) {
                                onReset();
                                onClose();
                            } else {
                                setIsConfirmingReset(true);
                                setTimeout(() => setIsConfirmingReset(false), 3000);
                            }
                        }}
                        className={`px-4 py-2 text-sm font-semibold text-white rounded-md transition-colors ${isConfirmingReset ? 'bg-red-700 hover:bg-red-800' : 'bg-red-600 hover:bg-red-700'}`}
                    >
                        {isConfirmingReset ? 'Confirm Reset?' : 'Reset Now'}
                    </button>
                </div>
            </div>

              </div>
            </main>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
