import type { Settings } from '../types.ts';
import { DEFAULT_SETTINGS } from '../utils/sessionDefaults.ts';
import { createDefaultPointStudioState } from './pointStyles.ts';
import { knowledgeBase } from './KnowledgeBase.ts';
import { PointAgent } from './PointAgent.ts';
import { interAgentComm } from './InterAgentCommunication.ts';
import { roadLinkRegistry } from './roadLinkRegistry.ts';
import { markupPenStore } from './markupPenStore.ts';
import { legendStore } from './legendStudio.ts';
import { calcStore } from './calcStore.ts';
import { a2uiSurfaceBus } from './a2uiSurfaces.ts';
import { canvasFlashBus } from './canvasFlashes.ts';
import { scoutActivityStore } from './scoutActivityStore.ts';
import { LsvzPersistence } from './LsvzPersistence.ts';
import { gimbalVisionStore } from './gimbalVisionStore.ts';
import { civilDrafterDiagnostics } from './civilDrafterDiagnostics.ts';
import { clearProjectLocationCache } from './projectLocationService.ts';
import { clearDraftingLessonCache, resetDraftingLessonsStatus } from './draftingLessons.ts';
import { setBearingDistanceMode } from './annotationPreferences.ts';
import { clearAttachedTraining } from './recording/attachedTraining.ts';
import { cancelScheduledFreeCadDraftSave, clearFreeCadDraft } from './freeCadDraft.ts';
import { clearMapCache } from '../utils/mapTileCache.ts';
import { clearStaticMapsCache } from './staticMapsService.ts';
import { clearSoilLimitationsChartCache } from './soilLimitationsService.ts';
import { clearGisResolutionCache } from './gisServiceResolver.ts';
import { clearEsriServiceInfoCache } from './esriRestClient.ts';
import { clearScoutIndexMirror } from './scoutIndexClient.ts';

/**
 * Exact project-scoped localStorage keys that must never leak into a new session.
 * Device/account/billing/auth/preference keys (API keys, auth tokens, TOS signature,
 * Free CAD trial/credit ledgers, theme, WebGPU, sidebar/terminal layout) are
 * intentionally NOT included here.
 */
export const PROJECT_LOCAL_STORAGE_KEYS = [
  'landsurv_projection',
  'landsurv-knowledge-base',
  'landsurv-cacp-cache-v1',
  'landsurv-cacp-log',
  'landsurv.legend.v1',
  'lsvz_keyframe_cache_v1',
  'landsurv.enabledBuiltinSymbolIds.v1',
  'landsurv.excludedSymbolDescriptions.v1',
  'landsurv.parcel.lastService',
  'landsurv_c3d_sync_baseline',
  'landsurv-cad-manager-active',
  'landsurv-cad-manager-sessions',
] as const;

export const PROJECT_LOCAL_STORAGE_PREFIXES = [
  'landsurv.sheetset.',
  'lsvz_project_',
] as const;

export const PROJECT_SESSION_STORAGE_KEYS = [
  'landsurv-a2ui-decision-session',
] as const;

export interface SessionResetOptions {
  /** Keep the Free CAD trial draft when entering Free CAD before restoring it. */
  preserveFreeCadDraft?: boolean;
  /**
   * Keep the last-used projection. It is a cross-project device preference, so
   * boot-time cleanup and entering a fresh workspace must not drop it. An
   * explicit New Project still clears it by leaving this option off.
   */
  preserveProjection?: boolean;
}

/**
 * Remove all project-scoped keys from localStorage and sessionStorage while
 * preserving device/user credentials, entitlements, and UI preferences.
 */
export function clearProjectBrowserStorage(options: SessionResetOptions = {}): void {
  if (!options.preserveFreeCadDraft) {
    cancelScheduledFreeCadDraftSave();
    clearFreeCadDraft();
  }

  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of PROJECT_LOCAL_STORAGE_KEYS) {
        if (options.preserveProjection && key === 'landsurv_projection') continue;
        localStorage.removeItem(key);
      }
      const prefixedKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && PROJECT_LOCAL_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))) {
          prefixedKeys.push(key);
        }
      }
      for (const key of prefixedKeys) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    /* ignore storage unavailability */
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const key of PROJECT_SESSION_STORAGE_KEYS) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    /* ignore storage unavailability */
  }
}

/**
 * Reset every module-level singleton store, cache, and project browser-storage
 * artifact so a newly started or loaded session begins with zero leftover data.
 */
export function resetSessionSingletonsAndCaches(options: SessionResetOptions = {}): void {
  clearProjectBrowserStorage(options);

  knowledgeBase.clear();
  PointAgent.getInstance().reset();
  interAgentComm.resetSession();
  roadLinkRegistry.hydrate([]);
  markupPenStore.hydrate(undefined);
  legendStore.reset();
  calcStore.reset();
  a2uiSurfaceBus.closeAll();
  canvasFlashBus.reset();
  scoutActivityStore.reset();
  LsvzPersistence.clearKeyframes();
  gimbalVisionStore.reset();
  civilDrafterDiagnostics.reset();
  clearProjectLocationCache();
  clearDraftingLessonCache();
  resetDraftingLessonsStatus();
  setBearingDistanceMode('both');
  clearAttachedTraining();

  void clearMapCache();
  clearStaticMapsCache();
  clearSoilLimitationsChartCache();
  clearGisResolutionCache();
  clearEsriServiceInfoCache();
  clearScoutIndexMirror();
}

/**
 * Reset all project-scoped fields inside `Settings` to `DEFAULT_SETTINGS` while
 * preserving user credentials, BYOK provider keys, NTRIP/company defaults, and
 * global UI chrome preferences.
 */
export function resetProjectSettings(
  prev: Settings,
  options: Pick<SessionResetOptions, 'preserveProjection'> = {},
): Settings {
  return {
    ...DEFAULT_SETTINGS,
    theme: prev.theme,
    userApiKey: prev.userApiKey,
    openaiApiKey: prev.openaiApiKey,
    xaiApiKey: prev.xaiApiKey,
    anthropicApiKey: prev.anthropicApiKey,
    defaultCutSheetInfo: prev.defaultCutSheetInfo
      ? { ...prev.defaultCutSheetInfo }
      : { ...DEFAULT_SETTINGS.defaultCutSheetInfo },
    ntrip: prev.ntrip ? { ...prev.ntrip } : { ...DEFAULT_SETTINGS.ntrip },
    notion: prev.notion ? { ...prev.notion } : undefined,
    aiOutputLanguage: prev.aiOutputLanguage ?? DEFAULT_SETTINGS.aiOutputLanguage,
    argonReasoning: prev.argonReasoning ?? DEFAULT_SETTINGS.argonReasoning,
    enableGeoAiDrafting: prev.enableGeoAiDrafting ?? DEFAULT_SETTINGS.enableGeoAiDrafting,
    geoAiMode: prev.geoAiMode ?? 'local',
    localGeoAiEndpoint: prev.localGeoAiEndpoint ?? 'http://127.0.0.1:8765',
    showCacpNotifications: prev.showCacpNotifications ?? false,
    showCacpHandlerNotifications: prev.showCacpHandlerNotifications ?? false,
    debugPreflightEstimate: prev.debugPreflightEstimate ?? false,
    debugGimbalHud: prev.debugGimbalHud ?? false,
    debugA2UIDecisionInspector: prev.debugA2UIDecisionInspector ?? false,
    a2ui: prev.a2ui ? { ...prev.a2ui } : { ...DEFAULT_SETTINGS.a2ui },
    commandBar: prev.commandBar ? { ...prev.commandBar } : { ...DEFAULT_SETTINGS.commandBar },
    // Project-scoped fields reset cleanly. The last-used projection is a
    // device preference, so a boot/blank-workspace reset can keep it while an
    // explicit New Project still clears it.
    projection:
      options.preserveProjection && prev.projection
        ? { ...prev.projection }
        : { state: null, zoneName: null, epsg: null },
    pointLabelingSettings: { ...DEFAULT_SETTINGS.pointLabelingSettings },
    pointStudio: createDefaultPointStudioState(),
    showPointSymbols: false,
    pointEfficiencyMode: false,
    pointCurveFitting: false,
    stationing: DEFAULT_SETTINGS.stationing
      ? { ...DEFAULT_SETTINGS.stationing, stationOffsetLabels: [] }
      : undefined,
    floodHatch: DEFAULT_SETTINGS.floodHatch ? { ...DEFAULT_SETTINGS.floodHatch } : undefined,
    soilHatch: DEFAULT_SETTINGS.soilHatch ? { ...DEFAULT_SETTINGS.soilHatch } : undefined,
    forceAgent: undefined,
    googleMaps: {
      ...DEFAULT_SETTINGS.googleMaps,
      apiKey: prev.googleMaps?.apiKey || '',
      ...(typeof prev.googleMaps?.tileDownloadsEnabled === 'boolean'
        ? { tileDownloadsEnabled: prev.googleMaps.tileDownloadsEnabled }
        : {}),
    },
  };
}
