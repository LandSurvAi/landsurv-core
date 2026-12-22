import type { SurveyLine } from '../types.ts';
import { resolveCadEntityColor, type LayerValueLookup } from './cadEntityStyle.ts';

export interface SurveyLineStrokeOptions {
  line: SurveyLine;
  layerColorLookup: LayerValueLookup;
  isLightTheme: boolean;
  scaledLineWidth: number;
  minScreenPixelWidth: number;
}

export interface SurveyLineStroke {
  strokeStyle: string;
  lineWidth: number;
  isDashed: boolean;
  isContourLinework: boolean;
}

/**
 * Resolve the exact stroke used by a survey line/arc/circle.
 *
 * The straight-line pass, curve pass, and circle pass all call this helper so
 * an arc can never fall back to the theme's white pen while its straight
 * neighbors are amber, green, or a layer color.
 */
export function resolveSurveyLineStroke({
  line,
  layerColorLookup,
  isLightTheme,
  scaledLineWidth,
  minScreenPixelWidth,
}: SurveyLineStrokeOptions): SurveyLineStroke {
  let strokeStyle = resolveCadEntityColor(line, layerColorLookup)
    || (isLightTheme ? '#111827' : '#FFFFFF');
  let lineWidth = scaledLineWidth;
  let isDashed = false;
  let isContourLinework = false;

  if (line.reference) {
    // Projected references use a fixed violet dashed pen so they read as
    // construction geometry at any CAD layer setting.
    strokeStyle = isLightTheme ? '#6D28D9' : '#C4B5FD';
    lineWidth = Math.max(scaledLineWidth * 0.9, minScreenPixelWidth);
    isDashed = true;
  } else if (line.type === 'breakline') {
    strokeStyle = '#FF69B4';
    lineWidth = Math.max(scaledLineWidth * 1.5, minScreenPixelWidth);
  } else if (line.type === 'inclusion') {
    strokeStyle = '#34D399';
    lineWidth = Math.max(scaledLineWidth * 1.5, minScreenPixelWidth);
  } else if (line.type === 'shrinkwrap-preview') {
    strokeStyle = '#A78BFA';
    lineWidth = Math.max(scaledLineWidth * 1.5, minScreenPixelWidth);
    isDashed = true;
  } else if (line.type === 'exclusion') {
    strokeStyle = '#F87171';
    lineWidth = Math.max(scaledLineWidth * 1.5, minScreenPixelWidth);
    isDashed = true;
  } else if (line.type === 'baseline') {
    strokeStyle = isLightTheme ? '#0E7490' : '#22D3EE';
    lineWidth = Math.max(scaledLineWidth * 1.35, minScreenPixelWidth);
  } else if (line.type?.startsWith('contour')) {
    strokeStyle = line.type === 'contour-major' ? '#475569' : '#64748B';
    isContourLinework = true;
    isDashed = true;
    lineWidth = Math.max(
      line.type === 'contour-major' ? scaledLineWidth * 1.25 : scaledLineWidth,
      minScreenPixelWidth,
    );
  } else if (line.type === 'parcel') {
    strokeStyle = isLightTheme ? 'rgba(180, 83, 9, 0.85)' : 'rgba(251, 191, 36, 0.85)';
    lineWidth = Math.max(scaledLineWidth * 0.7, minScreenPixelWidth);
  } else if (line.type?.startsWith('fema-')) {
    lineWidth = Math.max(scaledLineWidth * 0.8, minScreenPixelWidth);
    switch (line.type) {
      case 'fema-cross-section':
        strokeStyle = isLightTheme ? '#A21CAF' : '#E879F9';
        lineWidth = Math.max(scaledLineWidth * 1.05, minScreenPixelWidth);
        break;
      case 'fema-political':
        strokeStyle = isLightTheme ? '#B45309' : '#FBBF24';
        isDashed = true;
        break;
      case 'fema-lomr':
        strokeStyle = isLightTheme ? '#15803D' : '#4ADE80';
        lineWidth = Math.max(scaledLineWidth * 1.1, minScreenPixelWidth);
        break;
      case 'fema-loma':
        strokeStyle = isLightTheme ? '#047857' : '#34D399';
        break;
      case 'fema-water':
        strokeStyle = isLightTheme ? '#0369A1' : '#7DD3FC';
        break;
      case 'fema-limwa':
        strokeStyle = isLightTheme ? '#C2410C' : '#FB923C';
        isDashed = true;
        break;
      case 'fema-levee':
        strokeStyle = isLightTheme ? '#78350F' : '#D6A46A';
        lineWidth = Math.max(scaledLineWidth * 1.25, minScreenPixelWidth);
        break;
      case 'fema-structure':
        strokeStyle = isLightTheme ? '#475569' : '#94A3B8';
        break;
      case 'fema-dune':
        strokeStyle = isLightTheme ? '#A16207' : '#FACC15';
        break;
      case 'fema-hydrology':
        strokeStyle = isLightTheme ? '#1E3A8A' : '#93C5FD';
        isDashed = true;
        break;
      case 'fema-boundary':
        strokeStyle = isLightTheme ? '#0F172A' : '#E2E8F0';
        break;
      default:
        strokeStyle = isLightTheme ? '#64748B' : '#94A3B8';
        isDashed = true;
    }
  } else if (line.type === 'flood') {
    strokeStyle = isLightTheme ? 'rgba(8, 145, 178, 0.85)' : 'rgba(34, 211, 238, 0.85)';
    lineWidth = Math.max(scaledLineWidth * 0.7, minScreenPixelWidth);
    isDashed = true;
  } else if (line.type === 'bfe') {
    strokeStyle = isLightTheme ? 'rgba(29, 78, 216, 0.9)' : 'rgba(96, 165, 250, 0.9)';
    lineWidth = Math.max(scaledLineWidth * 0.75, minScreenPixelWidth);
    isDashed = true;
  } else if (line.type === 'road-paint') {
    strokeStyle = line.color || (line.layer?.includes('PAINT-Y') ? '#FFD400' : '#FFFFFF');
    lineWidth = Math.max(scaledLineWidth * 1.2, minScreenPixelWidth);
  } else if (line.type === 'steep-slope' || line.type === 'steep-slope-preview') {
    const explicitColor = line.color;
    strokeStyle = explicitColor
      ? `${explicitColor}ff`
      : (isLightTheme ? 'rgba(239, 68, 68, 0.92)' : 'rgba(248, 113, 113, 0.92)');
    lineWidth = Math.max(scaledLineWidth * 0.55, minScreenPixelWidth * 0.6);
  }

  return { strokeStyle, lineWidth, isDashed, isContourLinework };
}
