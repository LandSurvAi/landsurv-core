/**
 * Minimal GeoTIFF writer.
 *
 * Georeferenced imagery needs the CRS and the pixel-to-ground transform inside
 * the file, not in a sidecar. This encoder writes an uncompressed single-strip
 * RGB GeoTIFF (little-endian) with the three tags GIS tools read:
 *
 *   33550 ModelPixelScale   — ground units per pixel
 *   33922 ModelTiepoint     — upper-left pixel centre in ground units
 *   34735 GeoKeyDirectory   — GTModelType / GTRasterType / projected CRS code
 *
 * It is intentionally dependency-free: the browser has no GeoTIFF encoder and
 * the app only needs axis-aligned, north-up tiles.
 */

export interface GeoRasterInput {
  width: number;
  height: number;
  /** Row-major RGB bytes, 3 per pixel, top row first. */
  rgb: Uint8Array;
  /** Ground extent [minX, minY, maxX, maxY] in the CRS named by `epsg`. */
  bbox: [number, number, number, number];
  /** EPSG code, or null for a private CRS with no safe public code. */
  epsg: number | null;
  /** Geographic CRS; defaults to `epsg === 4326`. */
  geographic?: boolean;
  /** ProjLinearUnitsGeoKey: 9001 metre, 9002 intl foot, 9003 US survey foot. */
  linearUnit?: number | null;
}

interface TagEntry {
  tag: number;
  type: number;
  count: number;
  bytes: Uint8Array;
}

const SOFTWARE = 'LandSurv AI';
const TIFF_SHORT = 3;
const TIFF_LONG = 4;
const TIFF_ASCII = 2;
const TIFF_DOUBLE = 12;

const u16 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
};

const u32 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
};

const f64 = (value: number): Uint8Array => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value, true);
  return bytes;
};

const ascii = (value: string): Uint8Array => new TextEncoder().encode(`${value}\0`);

const concat = (parts: Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

/** Flatten RGBA bytes onto white so transparent WMS pixels stay readable. */
export function rgbaToRgb(rgba: Uint8ClampedArray): Uint8Array {
  const pixels = Math.floor(rgba.length / 4);
  const rgb = new Uint8Array(pixels * 3);
  for (let i = 0, out = 0; i < pixels; i++, out += 3) {
    const alpha = rgba[i * 4 + 3] / 255;
    const inverse = 1 - alpha;
    rgb[out] = Math.round(rgba[i * 4] * alpha + 255 * inverse);
    rgb[out + 1] = Math.round(rgba[i * 4 + 1] * alpha + 255 * inverse);
    rgb[out + 2] = Math.round(rgba[i * 4 + 2] * alpha + 255 * inverse);
  }
  return rgb;
}

/** Encode an axis-aligned RGB raster as georeferenced TIFF bytes. */
export function encodeGeoTiffBytes(input: GeoRasterInput): Uint8Array {
  const { width, height, rgb, bbox, epsg, linearUnit = null } = input;
  if (!(width > 0) || !(height > 0)) throw new Error('GeoTIFF needs a positive raster size');
  if (rgb.length !== width * height * 3) {
    throw new Error('GeoTIFF raster byte length does not match its dimensions');
  }

  const [minX, minY, maxX, maxY] = bbox;
  if (!(maxX > minX) || !(maxY > minY)) throw new Error('GeoTIFF needs a non-degenerate extent');

  const pixelX = (maxX - minX) / width;
  const pixelY = (maxY - minY) / height;
  const geographic = input.geographic ?? epsg === 4326;
  const keys = geographic
    ? [
        1024, 0, 1, 2,
        1025, 0, 1, 1,
        ...(epsg != null ? [2048, 0, 1, epsg] : []),
        2054, 0, 1, 9102,
      ]
    : [
        1024, 0, 1, 1,
        1025, 0, 1, 1,
        ...(epsg != null ? [3072, 0, 1, epsg] : []),
        ...(linearUnit != null ? [3076, 0, 1, linearUnit] : []),
      ];
  const geoKeyDirectory = [1, 1, 0, keys.length / 4, ...keys];

  const entries: TagEntry[] = [
    { tag: 256, type: TIFF_LONG, count: 1, bytes: u32(width) },
    { tag: 257, type: TIFF_LONG, count: 1, bytes: u32(height) },
    { tag: 258, type: TIFF_SHORT, count: 3, bytes: concat([u16(8), u16(8), u16(8)]) },
    { tag: 259, type: TIFF_SHORT, count: 1, bytes: u16(1) },
    { tag: 262, type: TIFF_SHORT, count: 1, bytes: u16(2) },
    { tag: 273, type: TIFF_LONG, count: 1, bytes: u32(8) },
    { tag: 277, type: TIFF_SHORT, count: 1, bytes: u16(3) },
    { tag: 278, type: TIFF_LONG, count: 1, bytes: u32(height) },
    { tag: 279, type: TIFF_LONG, count: 1, bytes: u32(rgb.length) },
    { tag: 284, type: TIFF_SHORT, count: 1, bytes: u16(1) },
    { tag: 305, type: TIFF_ASCII, count: SOFTWARE.length + 1, bytes: ascii(SOFTWARE) },
    { tag: 33550, type: TIFF_DOUBLE, count: 3, bytes: concat([f64(pixelX), f64(pixelY), f64(0)]) },
    {
      tag: 33922,
      type: TIFF_DOUBLE,
      count: 6,
      bytes: concat([f64(0), f64(0), f64(0), f64(minX), f64(maxY), f64(0)]),
    },
    { tag: 34735, type: TIFF_SHORT, count: geoKeyDirectory.length, bytes: concat(geoKeyDirectory.map(u16)) },
  ].sort((a, b) => a.tag - b.tag);

  // IFDs must start on a word boundary, so odd-sized pixel data gets one pad byte.
  const ifdOffset = 8 + rgb.length + (rgb.length % 2);
  const ifdSize = 2 + entries.length * 12 + 4;
  const extraOffsets = new Map<number, number>();
  let cursor = ifdOffset + ifdSize;
  for (const entry of entries) {
    if (entry.bytes.length <= 4) continue;
    if (cursor % 2 !== 0) cursor += 1;
    extraOffsets.set(entry.tag, cursor);
    cursor += entry.bytes.length;
  }
  if (cursor % 2 !== 0) cursor += 1;

  const buffer = new ArrayBuffer(cursor);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  bytes[0] = 0x49; // 'I'
  bytes[1] = 0x49; // 'I' — little endian
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);
  bytes.set(rgb, 8);

  let offset = ifdOffset;
  view.setUint16(offset, entries.length, true);
  offset += 2;
  for (const entry of entries) {
    view.setUint16(offset, entry.tag, true);
    view.setUint16(offset + 2, entry.type, true);
    view.setUint32(offset + 4, entry.count, true);
    if (entry.bytes.length <= 4) {
      bytes.set(entry.bytes, offset + 8);
    } else {
      const extra = extraOffsets.get(entry.tag) ?? 0;
      view.setUint32(offset + 8, extra, true);
      bytes.set(entry.bytes, extra);
    }
    offset += 12;
  }
  view.setUint32(offset, 0, true); // no next IFD

  return bytes;
}

/** Encode an axis-aligned RGB raster as a georeferenced TIFF blob. */
export function encodeGeoTiff(input: GeoRasterInput): Blob {
  return new Blob([encodeGeoTiffBytes(input)], { type: 'image/tiff' });
}
