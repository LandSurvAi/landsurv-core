/**
 * LandXML TIN Surface conversions for the app's TinSurface model.
 */
import type { TinSurface } from '../../types.ts';
import type { LandXmlSurface } from './types.ts';

export function tinSurfaceToLandXmlSurface(
  tin: TinSurface,
  opts: { name?: string } = {},
): LandXmlSurface {
  return {
    name: (opts.name ?? tin.name ?? '').trim() || 'TIN Surface',
    surfType: 'TIN',
    vertices: tin.vertices.map((v) => ({
      northing: v.northing,
      easting: v.easting,
      elevation: v.elevation,
    })),
    faces: tin.triangles.map(([a, b, c]) => [a, b, c] as [number, number, number]),
  };
}

export function landXmlSurfaceToTinSurface(
  surface: LandXmlSurface,
  opts: { name?: string; id?: string; color?: string; createdAt?: string } = {},
): TinSurface {
  const id =
    opts.id ??
    `tin-import-xml-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    name: opts.name ?? surface.name ?? 'Imported TIN',
    createdAt: opts.createdAt ?? new Date().toISOString(),
    vertices: surface.vertices.map((v) => ({
      easting: v.easting,
      northing: v.northing,
      elevation: v.elevation,
    })),
    triangles: surface.faces.map(([a, b, c]) => [a, b, c] as [number, number, number]),
    color: opts.color ?? '#06b6d4',
  };
}
