import React, { useMemo } from 'react';
import {
  buildLocationMapSvgMarkup,
  type LocationMapExtent,
  type LocationMapParcel,
  type PaperBoxInches,
  type SheetLocationMapSettings,
} from '../utils/locationMap.ts';

interface SheetLocationMapProps {
  settings: SheetLocationMapSettings;
  box: PaperBoxInches;
  ppi: number;
  extent: LocationMapExtent;
  imageUrl: string | null;
  parcel: LocationMapParcel | null;
  /** Text shown while the raster is loading or unavailable. */
  emptyLabel?: string;
  /** Bring the Location Map settings into view. */
  onOpenSettings?: () => void;
}

/**
 * The paper-space location map. It draws the same SVG markup the PDF exporter
 * uses, so the preview and the plot match. The map is locked to its paper-space
 * slot; wheel zoom still belongs to the sheet, and double-click opens settings.
 */
export const SheetLocationMap: React.FC<SheetLocationMapProps> = ({
  settings,
  box,
  ppi,
  extent,
  imageUrl,
  parcel,
  emptyLabel,
  onOpenSettings,
}) => {
  const widthPx = box.wIn * ppi;
  const heightPx = box.hIn * ppi;

  const markup = useMemo(
    () =>
      buildLocationMapSvgMarkup({
        widthPx,
        heightPx,
        extent,
        parcel,
        imageUrl,
        opacity: settings.opacity,
        showParcel: settings.showParcel,
        squareCrop: settings.squareCrop,
        emptyLabel,
      }),
    [widthPx, heightPx, extent, parcel, imageUrl, settings.opacity, settings.showParcel, settings.squareCrop, emptyLabel],
  );

  const openSettings = () => onOpenSettings?.();

  return (
    <div
      data-testid="sheet-location-map"
      role="button"
      tabIndex={0}
      aria-label="Location map. Double-click to open map settings."
      title="Location map — locked. Double-click to open settings."
      onDoubleClick={event => {
        event.stopPropagation();
        openSettings();
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        openSettings();
      }}
      style={{
        position: 'absolute',
        left: box.xIn * ppi,
        top: box.yIn * ppi,
        width: widthPx,
        height: heightPx,
        overflow: 'hidden',
        background: '#fff',
        zIndex: 40,
        cursor: 'pointer',
        userSelect: 'none',
        // The SVG draws the only border. A second CSS shadow here made the
        // map read as two overlaid squares.
      }}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
};

export default SheetLocationMap;
