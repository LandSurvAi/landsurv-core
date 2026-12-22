import React from 'react';
import { MapStatusFlyout, type MapStatusFlyoutProps } from './MapStatusFlyout.tsx';

export type A2UIMapSurfaceProps = Omit<MapStatusFlyoutProps, 'presentation' | 'position'> & {
  /** Placement supplied by the standard A2UI surface chrome. */
  presentation?: 'inline' | 'floating' | 'docked';
};

/**
 * Map imagery panel for the A2UI tool shelf.
 *
 * It carries every control that used to live in the anchored flyout — status,
 * provider, tile fetching, download scope, projection, and the 2D/3D switch —
 * but renders inline so the side panel can dock it by default.
 */
export const A2UIMapSurface: React.FC<A2UIMapSurfaceProps> = ({
  presentation = 'inline',
  ...flyoutProps
}) => (
  <div
    data-testid="a2ui-map-surface"
    data-presentation={presentation}
    className="flex w-full flex-col text-slate-200 surface-light:text-gray-800"
  >
    <MapStatusFlyout presentation="panel" {...flyoutProps} />
  </div>
);

export default A2UIMapSurface;
