import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  PanelRight,
  Pencil,
  Plus,
  Ruler,
} from 'lucide-react';
import type { SurveyLine, SurveyPoint } from '../../types';
import type { RawReplayController } from './useRawReplayController';
import type { VegetationRenderStats } from './vegetation3d';
import { SectionChip } from '../common/SectionChip';

const CubeLayersGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M8 2 14 5.2 8 8.4 2 5.2Z" />
    <path d="M2 8.4 8 11.6l6-3.2" />
    <path d="M2 11.4 8 14.6l6-3.2" />
  </svg>
);

const PlanTargetGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="8" cy="8" r="4.8" />
    <path d="M8 1.6v2.2M8 12.2v2.2M1.6 8h2.2M12.2 8h2.2" />
  </svg>
);

const SlidersGlyph = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
    <circle cx="5.5" cy="4.5" r="1.4" fill="#080d14" />
    <circle cx="10.5" cy="8" r="1.4" fill="#080d14" />
    <circle cx="6.8" cy="11.5" r="1.4" fill="#080d14" />
  </svg>
);

interface RawReplayLayersPanelProps {
  controller: RawReplayController;
  vegetationStats?: VegetationRenderStats | null;
  onAddPoint?: (point: SurveyPoint) => void;
  onAddLine?: (line: SurveyLine) => void;
  /** Opens the consolidated Scene tab in the agent tool shelf. */
  onDock?: () => void;
  variant?: 'floating' | 'docked' | 'bar';
  /** Keep the live 2D canvas centered on the active replay shot. */
  canvasFollow?: boolean;
  onCanvasFollowChange?: (value: boolean) => void;
  /** Show the project TIN surface in the live 2D canvas while replaying. */
  canvasShowSurface?: boolean;
  onCanvasShowSurfaceChange?: (value: boolean) => void;
  /** Show contour / surface lines in the live 2D canvas while replaying. */
  canvasShowSurfaceLines?: boolean;
  onCanvasShowSurfaceLinesChange?: (value: boolean) => void;
}

export default function RawReplayLayersPanel({
  controller,
  vegetationStats = null,
  onAddPoint,
  onAddLine,
  onDock,
  variant = 'floating',
  canvasFollow = false,
  onCanvasFollowChange,
  canvasShowSurface = false,
  onCanvasShowSurfaceChange,
  canvasShowSurfaceLines = false,
  onCanvasShowSurfaceLinesChange,
}: RawReplayLayersPanelProps) {
  const [barOpen, setBarOpen] = useState(false);
  const {
    showSurveyLines, setShowSurveyLines,
    showProjectLines, setShowProjectLines,
    showContours, setShowContours,
    showTin, setShowTin,
    showTinWireframe, setShowTinWireframe,
    showSightRays, setShowSightRays,
    showTraverse, setShowTraverse,
    showTower, setShowTower,
    showGrid, setShowGrid,
    showVegetation, setShowVegetation,
    showTrees, setShowTrees,
    showWildlife, setShowWildlife,
    vegetationMode, setVegetationMode,
    showBasemap,
    groundOpacity, setGroundOpacity,
    instrumentOpacity, setInstrumentOpacity,
    verticalExaggeration, setVerticalExaggeration,
    active3DTool, setActive3DTool,
  } = controller;

  const isDocked = variant === 'docked';
  const isBar = variant === 'bar';

  const chipClass = (active: boolean) =>
    `flex min-w-0 items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-[9.5px] font-medium transition-colors ${
      active
        ? 'border-white/[0.16] bg-white/[0.08] text-slate-100'
        : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
    }`;

  const toolClass = (tool: RawReplayController['active3DTool']) =>
    `flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[10px] font-medium transition-colors ${
      active3DTool === tool
        ? 'border-white/[0.20] bg-white/[0.10] text-white'
        : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:border-white/[0.14] hover:text-white'
    }`;

  const layerDotClass = (active: boolean) =>
    `h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
      active ? 'bg-emerald-400' : 'bg-slate-600'
    }`;

  const sectionCardClass = 'relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#080e17]/90 py-2.5 pl-4 pr-3';
  const railSectionClass = 'mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-300';

  const quickChip = (
    label: string,
    active: boolean,
    onClick: () => void,
    title?: string,
  ) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title ?? `Toggle ${label}`}
      className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[9px] font-medium tracking-wide transition-colors ${
        active
          ? 'border-white/[0.16] bg-white/[0.07] text-slate-100'
          : 'border-white/[0.07] bg-white/[0.015] text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
      }`}
    >
      <span className={layerDotClass(active)} />
      <span>{label}</span>
    </button>
  );

  const sceneLayerGrid = (
    <div className="grid grid-cols-2 gap-1.5">
      <button type="button" onClick={() => setShowSurveyLines(!showSurveyLines)} aria-pressed={showSurveyLines} className={chipClass(showSurveyLines)}>
        <span className="truncate">Trace</span>
        <span className={layerDotClass(showSurveyLines)} />
      </button>
      <button type="button" onClick={() => setShowProjectLines(!showProjectLines)} aria-pressed={showProjectLines} className={chipClass(showProjectLines)}>
        <span className="truncate">Linework</span>
        <span className={layerDotClass(showProjectLines)} />
      </button>
      <button type="button" onClick={() => setShowContours(!showContours)} aria-pressed={showContours} className={chipClass(showContours)}>
        <span className="truncate">Contours</span>
        <span className={layerDotClass(showContours)} />
      </button>
      <button type="button" onClick={() => setShowTin(!showTin)} aria-pressed={showTin} className={chipClass(showTin)} title="Show the survey point surface or loaded TIN; turn off to hide the terrain mesh">
        <span className="truncate">TIN</span>
        <span className={layerDotClass(showTin)} />
      </button>
      {showTin && (
        <button type="button" onClick={() => setShowTinWireframe(!showTinWireframe)} aria-pressed={showTinWireframe} className={chipClass(showTinWireframe)} title="Overlay TIN triangulation wireframe">
          <span className="truncate">Wireframe</span>
          <span className={layerDotClass(showTinWireframe)} />
        </button>
      )}
      <button type="button" onClick={() => setShowSightRays(!showSightRays)} aria-pressed={showSightRays} className={chipClass(showSightRays)}>
        <span className="truncate">Rays</span>
        <span className={layerDotClass(showSightRays)} />
      </button>
      <button type="button" onClick={() => setShowTraverse(!showTraverse)} aria-pressed={showTraverse} className={chipClass(showTraverse)}>
        <span className="truncate">Traverse</span>
        <span className={layerDotClass(showTraverse)} />
      </button>
      <button type="button" onClick={() => setShowTower(!showTower)} aria-pressed={showTower} className={chipClass(showTower)}>
        <span className="truncate">Tower</span>
        <span className={layerDotClass(showTower)} />
      </button>
      <button type="button" onClick={() => setShowGrid(!showGrid)} aria-pressed={showGrid} title="Toggle CAD grid" className={chipClass(showGrid)}>
        <span className="truncate">Grid</span>
        <span className={layerDotClass(showGrid)} />
      </button>
      <button type="button" onClick={() => setShowVegetation(!showVegetation)} aria-pressed={showVegetation} title="3D vegetation from aerial imagery or surveyed tree/vegetation points" className={chipClass(showVegetation)}>
        <span className="truncate">Vegetation</span>
        <span className={layerDotClass(showVegetation)} />
      </button>
      <button type="button" onClick={() => setShowTrees(!showTrees)} aria-pressed={showTrees} title="Show tree canopies from aerial imagery or surveyed tree points" className={chipClass(showTrees)}>
        <span className="truncate">Trees</span>
        <span className={layerDotClass(showTrees)} />
      </button>
      <button type="button" onClick={() => setShowWildlife(!showWildlife)} aria-pressed={showWildlife} title="Show AI-driven birds by day and bats at night" className={chipClass(showWildlife)}>
        <span className="truncate">Wildlife</span>
        <span className={layerDotClass(showWildlife)} />
      </button>
    </div>
  );

  const settingsSections = (
    <>
      <section className={sectionCardClass}>
        <SectionChip color="#22d3ee" />
        <h3 className={railSectionClass}>Scene Layers</h3>
        {sceneLayerGrid}
      </section>

      {(onCanvasFollowChange || onCanvasShowSurfaceChange || onCanvasShowSurfaceLinesChange) && (
        <section className={sectionCardClass}>
          <SectionChip color="#60a5fa" />
          <h3 className={railSectionClass}>Live 2D Canvas</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {onCanvasFollowChange && (
              <button type="button" onClick={() => onCanvasFollowChange(!canvasFollow)} aria-pressed={canvasFollow} className={chipClass(canvasFollow)} title="Keep the live 2D canvas centered on the active shot">
                <span className="truncate">Follow</span>
                <span className={layerDotClass(canvasFollow)} />
              </button>
            )}
            {onCanvasShowSurfaceChange && (
              <button type="button" onClick={() => onCanvasShowSurfaceChange(!canvasShowSurface)} aria-pressed={canvasShowSurface} className={chipClass(canvasShowSurface)} title="Show the TIN surface in the live 2D canvas">
                <span className="truncate">Surface</span>
                <span className={layerDotClass(canvasShowSurface)} />
              </button>
            )}
            {onCanvasShowSurfaceLinesChange && (
              <button type="button" onClick={() => onCanvasShowSurfaceLinesChange(!canvasShowSurfaceLines)} aria-pressed={canvasShowSurfaceLines} className={chipClass(canvasShowSurfaceLines)} title="Show contour and surface lines in the live 2D canvas">
                <span className="truncate">Lines</span>
                <span className={layerDotClass(canvasShowSurfaceLines)} />
              </button>
            )}
          </div>
        </section>
      )}

      {showVegetation && (
      <section className={sectionCardClass}>
        <SectionChip color="#34d399" />
        <h3 className={railSectionClass}>Vegetation</h3>
        <div className="mt-2 rounded-lg border border-white/[0.06] bg-black/25 px-2.5 py-2 text-[9px] text-slate-400">
            <label className="mb-2 block text-[9px] text-slate-400">
              <span className="mb-1 block">Vegetation source</span>
              <select
                value={vegetationMode}
                onChange={e => {
                  const nextMode = e.target.value as RawReplayController['vegetationMode'];
                  setVegetationMode(nextMode);
                  if (nextMode === 'survey-points') setShowTrees(true);
                }}
                className="w-full rounded-md border border-white/10 bg-[#050910] px-2 py-1.5 text-[10px] text-slate-200 outline-none transition-colors focus:border-white/25"
                aria-label="Raw Replay vegetation source"
              >
                <option value="sam-geo">Aerial imagery</option>
                <option value="survey-points">Surveyed tree / vegetation points</option>
              </select>
            </label>
            {vegetationStats ? (
              vegetationStats.note ? (
                <span className="text-slate-400">{vegetationStats.note}</span>
              ) : (
                <span className="font-mono text-slate-300">
                  {vegetationStats.trees.toLocaleString()} trees · {vegetationStats.grass.toLocaleString()} grass clumps
                  {vegetationStats.treeMix && vegetationStats.trees > 0 && (
                    <span className="mt-0.5 block text-slate-500">
                      {vegetationStats.treeMix.deciduous.toLocaleString()} deciduous · {vegetationStats.treeMix.pine.toLocaleString()} pine
                    </span>
                  )}
                </span>
              )
            ) : (
              <span className="text-slate-500">{
                vegetationMode === 'survey-points'
                  ? 'Planting surveyed tree and vegetation points…'
                  : showBasemap
                    ? 'Waiting for map imagery to segment…'
                    : 'Enable the map from the header Map button to sample vegetation'
              }</span>
            )}
        </div>
      </section>
      )}

      <section className={sectionCardClass}>
        <SectionChip color="#a78bfa" />
        <h3 className={railSectionClass}>Transparency &amp; View</h3>
        <div className="space-y-2.5">
          <label className="block text-[9px] text-slate-400">
            <span className="flex items-center justify-between gap-2">
              <span>Ground &amp; terrain</span>
              <span className="font-mono text-slate-200">{Math.round(groundOpacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={groundOpacity}
              onChange={e => setGroundOpacity(Number(e.target.value))}
              className="mt-1.5 h-1 w-full cursor-pointer accent-slate-300"
              title={`Ground opacity: ${Math.round(groundOpacity * 100)}%`}
              aria-label="Raw Replay ground and terrain opacity"
            />
          </label>
          <label className="block text-[9px] text-slate-400">
            <span className="flex items-center justify-between gap-2">
              <span>Instrumentation</span>
              <span className="font-mono text-slate-200">{Math.round(instrumentOpacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={instrumentOpacity}
              onChange={e => setInstrumentOpacity(Number(e.target.value))}
              className="mt-1.5 h-1 w-full cursor-pointer accent-slate-300"
              title={`Instrument opacity: ${Math.round(instrumentOpacity * 100)}%`}
              aria-label="Raw Replay instrument opacity"
            />
          </label>
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
            <span className="text-[10px] text-slate-400">Vertical Z-Scale</span>
            <select
              value={verticalExaggeration}
              onChange={e => setVerticalExaggeration(Number(e.target.value))}
              className="rounded-md border border-white/10 bg-[#050910] px-2 py-1 text-[10px] font-semibold text-slate-200 outline-none transition-colors focus:border-white/25"
            >
              {[0.5, 1, 1.5, 2, 3, 5, 10].map(v => (
                <option key={v} value={v}>{v}×</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className={sectionCardClass}>
        <SectionChip color="#fb923c" />
        <h3 className={railSectionClass}>3D Tools</h3>
        <div className="grid gap-1">
          <button type="button" onClick={() => setActive3DTool(active3DTool === 'measure' ? 'select' : 'measure')} aria-pressed={active3DTool === 'measure'} className={toolClass('measure')} title="3D Point-to-Point Inverse & Slope Measure (M)">
            <Ruler className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="flex-1 text-left">Measure / Inverse</span>
          </button>
          {onAddPoint && (
            <button type="button" onClick={() => setActive3DTool(active3DTool === 'point' ? 'select' : 'point')} aria-pressed={active3DTool === 'point'} className={toolClass('point')} title="Place 3D Survey Point on TIN/Ground">
              <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="flex-1 text-left">Place Point</span>
            </button>
          )}
          {onAddLine && (
            <button type="button" onClick={() => setActive3DTool(active3DTool === 'polyline' ? 'select' : 'polyline')} aria-pressed={active3DTool === 'polyline'} className={toolClass('polyline')} title="Draw 3D Linework across points/surface">
              <Pencil className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="flex-1 text-left">Draw 3D Line</span>
            </button>
          )}
        </div>
      </section>
    </>
  );

  if (isBar) {
    return (
      <div className="pointer-events-auto relative z-30 shrink-0 border-t border-white/[0.08] bg-[#070b11]/95 backdrop-blur-xl">
        {barOpen && (
          <div className="absolute bottom-full left-3 right-3 z-30 mb-1.5 max-h-[48vh] overflow-y-auto rounded-xl border border-white/[0.12] bg-[#070b11]/98 p-3 shadow-[0_-24px_60px_-18px_rgba(0,0,0,0.95)] backdrop-blur-xl">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CubeLayersGlyph className="h-3.5 w-3.5 text-slate-300" />
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-100">Quick Scene Controls</span>
              </div>
              <button
                type="button"
                onClick={() => setBarOpen(false)}
                className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[9px] text-slate-300 transition-colors hover:border-white/20 hover:text-white"
              >
                <ChevronDown className="h-3 w-3" />
                Close
              </button>
            </div>
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {settingsSections}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide px-3 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="flex shrink-0 items-center gap-1 pr-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-500">
            <CubeLayersGlyph className="h-3 w-3 text-slate-400" />
            3D
          </span>
          {quickChip('Trace', showSurveyLines, () => setShowSurveyLines(!showSurveyLines))}
          {quickChip('Linework', showProjectLines, () => setShowProjectLines(!showProjectLines))}
          {quickChip('TIN', showTin, () => setShowTin(!showTin))}
          {quickChip('Contours', showContours, () => setShowContours(!showContours))}
          {quickChip('Rays', showSightRays, () => setShowSightRays(!showSightRays))}
          {quickChip('Grid', showGrid, () => setShowGrid(!showGrid))}
          {quickChip('Vegetation', showVegetation, () => setShowVegetation(!showVegetation))}
          {quickChip('Wildlife', showWildlife, () => setShowWildlife(!showWildlife), 'Toggle AI-driven birds and nocturnal bats')}
          {(onCanvasFollowChange || onCanvasShowSurfaceChange || onCanvasShowSurfaceLinesChange) && (
            <>
              <span className="mx-1 h-4 w-px shrink-0 bg-white/[0.08]" />
              <span className="flex shrink-0 items-center gap-1 pr-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-500">
                <PlanTargetGlyph className="h-3 w-3 text-slate-400" />
                2D
              </span>
              {onCanvasFollowChange && quickChip('Follow', canvasFollow, () => onCanvasFollowChange(!canvasFollow), 'Keep the live 2D canvas centered on the active shot')}
              {onCanvasShowSurfaceChange && quickChip('Surface', canvasShowSurface, () => onCanvasShowSurfaceChange(!canvasShowSurface), 'Show the TIN surface in the live 2D canvas')}
              {onCanvasShowSurfaceLinesChange && quickChip('Contours', canvasShowSurfaceLines, () => onCanvasShowSurfaceLinesChange(!canvasShowSurfaceLines), 'Show contour and surface lines in the live 2D canvas')}
            </>
          )}
          <span className="ml-auto h-4 w-px shrink-0 bg-white/[0.08]" />
          <button
            type="button"
            onClick={() => setBarOpen(value => !value)}
            aria-expanded={barOpen}
            title="Toggle quick 3D layer, transparency, and tool controls"
            className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[9px] font-medium transition-colors ${
              barOpen
                ? 'border-white/20 bg-white/[0.10] text-white'
                : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/[0.16] hover:text-white'
            }`}
          >
            <SlidersGlyph className="h-3 w-3" />
            Controls
            {barOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          </button>
          {onDock && (
            <button
              type="button"
              onClick={onDock}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1 text-[9px] font-medium text-slate-300 transition-colors hover:border-white/[0.16] hover:text-white"
              title="Open Raw Replay Scene settings in the tool shelf"
              aria-label="Open Scene settings in the tool shelf"
            >
              <PanelRight className="h-3 w-3" />
              Scene Panel
            </button>
          )}
        </div>
      </div>
    );
  }

  const panel = (
    <div className={
      isDocked
        ? 'flex min-h-0 flex-1 flex-col overflow-hidden bg-[#070b11]'
        : 'pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/[0.10] bg-[#070b11]/95 shadow-2xl backdrop-blur-xl'
    }>
      <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.07] px-3 py-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-200">
          <CubeLayersGlyph className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-100">Scene Controls</p>
          <p className="text-[8.5px] text-slate-500">3D &amp; 2D display layers</p>
        </div>
        {onDock && !isDocked && (
          <button
            type="button"
            onClick={onDock}
            className="ml-auto flex h-7 shrink-0 items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[9px] font-medium text-slate-300 transition-colors hover:border-white/20 hover:text-white"
            title="Open Scene settings in the tool shelf"
            aria-label="Open Scene settings in the tool shelf"
          >
            <PanelRight className="h-3 w-3" />
            Shelf
          </button>
        )}
      </div>

      <div className={`scrollbar-hide min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isDocked ? 'p-3' : 'p-2.5'}`}>
        {settingsSections}
      </div>
    </div>
  );

  if (isDocked) return panel;
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 top-3 z-20 flex w-60">
      {panel}
    </div>
  );
}
