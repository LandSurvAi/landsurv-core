export type MapImageryStatusKind =
  | 'disabled'
  | 'no-projection'
  | 'locked'
  | 'loading'
  | 'ready'
  | 'error'
  | 'idle';

/**
 * Lightweight status reported by DrawingCanvas to the header Map button.
 * It deliberately carries no image data, only enough to explain what the map
 * is doing and whether the project is missing a coordinate system.
 */
export type MapTileScopeKind = 'points' | 'boundary' | 'inclusion' | 'aoi' | 'address';

export interface MapAvailableScopeOption {
  kind: MapTileScopeKind;
  label: string;
  detail?: string;
}

/** Axis-aligned 2-point box, stored as normalized project-coordinate bounds. */
export interface DefinedMapAreaBox {
  minE: number;
  minN: number;
  maxE: number;
  maxN: number;
}

export interface MapImageryStatus {
  kind: MapImageryStatusKind;
  message: string;
  completed?: number;
  total?: number;
  source?: string;
  mapType?: string;
  tileCount?: number;
  activeScope?: MapTileScopeKind;
  availableScopes?: MapAvailableScopeOption[];
  /** Number of held-back outside tiles at the current zoom level ready for user approval ("Load area"). */
  availableAreaTiles?: number;
  /** Formatted world cell scale for the held-back outside area at this zoom level (e.g. "4,096 ft"). */
  availableAreaScaleLabel?: string;
  /** Suggested progressive scope upgrade (e.g. Property boundary / Inclusion / AOI). */
  suggestedScopeUpgrade?: MapAvailableScopeOption | null;
  /** Whether the 2-point Define Area box picker is currently armed on the canvas. */
  isDefiningArea?: boolean;
  /** Step inside the 2-point Define Area box picker ('first-corner' = awaiting 1st click, 'opposite-corner' = awaiting 2nd click). */
  defineAreaStep?: 'first-corner' | 'opposite-corner' | null;
  /** Formatted width × height summary of the active user-defined area box (e.g. "1,250 us ft × 800 us ft"). */
  definedAreaLabel?: string | null;
}
