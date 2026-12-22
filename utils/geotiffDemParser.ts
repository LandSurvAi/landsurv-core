/**
 * Pure-TypeScript GeoTIFF / TIFF Reader for LiDAR DEM Elevation Grids AND
 * Georeferenced RGB/RGBA Orthoimagery.
 *
 * Zero external binary dependencies. Supports:
 *   • Little-endian (`II`) and Big-endian (`MM`) classic TIFF headers
 *   • SampleFormat: Unsigned Int (1), Signed Int (2), IEEE Float (3)
 *   • BitsPerSample: 8, 16, 32, 64
 *   • Strip-based (`StripOffsets` / `StripByteCounts`) and Tile-based (`TileOffsets` / `TileByteCounts`) layouts
 *   • Compression: Uncompressed (1), LZW (5), Deflate / Adobe Deflate (8 / 32946), PackBits (32773)
 *   • Horizontal differencing Predictor (1 = none, 2 = integer, 3 = floating-point)
 *   • GeoTIFF tags: `ModelPixelScaleTag` (33550), `ModelTiepointTag` (33922),
 *     `ModelTransformationTag` (34264), `GeoKeyDirectoryTag` (34735 — ProjectedCSTypeGeoKey,
 *     GeographicTypeGeoKey, ProjLinearUnitsGeoKey, VerticalUnitsGeoKey), and `GDAL_NODATA` (42113).
 */

export interface ParsedGeoTiff {
  width: number;
  height: number;
  samplesPerPixel: number;
  bitsPerSample: number;
  sampleFormat: 1 | 2 | 3; // 1=uint, 2=int, 3=float
  kind: 'dem' | 'rgba';
  /** Populated when `kind === 'dem'` (row-major top-to-bottom, length = width * height, NaN for nodata). */
  elevations?: Float32Array;
  /** Populated when `kind === 'rgba'` (RGBA8888 length = width * height * 4). */
  rgba?: Uint8Array;
  /** EPSG code extracted from GeoKeys (ProjectedCSTypeGeoKey or GeographicTypeGeoKey). */
  epsg?: number;
  /** Vertical units from GeoKeys (`9001` = meters, `9002`/`9003` = feet). */
  verticalUnits?: 'meters' | 'feet' | 'unknown';
  /** Georeferenced bounding box `[xmin, ymin, xmax, ymax]` in `epsg` coordinates if tiepoint+scale present. */
  bbox?: [number, number, number, number];
  /** GDAL_NODATA numeric value if advertised. */
  noDataValue?: number | null;
}

const TAG_IMAGE_WIDTH = 256;
const TAG_IMAGE_LENGTH = 257;
const TAG_BITS_PER_SAMPLE = 258;
const TAG_COMPRESSION = 259;
const TAG_PHOTOMETRIC = 262;
const TAG_STRIP_OFFSETS = 273;
const TAG_SAMPLES_PER_PIXEL = 277;
const TAG_ROWS_PER_STRIP = 278;
const TAG_STRIP_BYTE_COUNTS = 279;
const TAG_PLANAR_CONFIG = 284;
const TAG_PREDICTOR = 317;
const TAG_TILE_WIDTH = 322;
const TAG_TILE_LENGTH = 323;
const TAG_TILE_OFFSETS = 324;
const TAG_TILE_BYTE_COUNTS = 325;
const TAG_SAMPLE_FORMAT = 339;
const TAG_MODEL_PIXEL_SCALE = 33550;
const TAG_MODEL_TIEPOINT = 33922;
const TAG_MODEL_TRANSFORMATION = 34264;
const TAG_GEO_KEY_DIRECTORY = 34735;
const TAG_GDAL_NODATA = 42113;

const TYPE_SIZES: Record<number, number> = {
  1: 1,  // BYTE
  2: 1,  // ASCII
  3: 2,  // SHORT
  4: 4,  // LONG
  5: 8,  // RATIONAL
  6: 1,  // SBYTE
  7: 1,  // UNDEFINED
  8: 2,  // SSHORT
  9: 4,  // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
};

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
}

function readTagNumbers(view: DataView, le: boolean, entry: IfdEntry): number[] {
  const unit = TYPE_SIZES[entry.type] ?? 1;
  const totalBytes = unit * entry.count;
  const offset = totalBytes <= 4 ? entry.valueOffset : view.getUint32(entry.valueOffset, le);
  const out: number[] = [];
  for (let i = 0; i < entry.count; i++) {
    const pos = offset + i * unit;
    if (pos + unit > view.byteLength) break;
    switch (entry.type) {
      case 1:
      case 7:
        out.push(view.getUint8(pos));
        break;
      case 3:
        out.push(view.getUint16(pos, le));
        break;
      case 4:
        out.push(view.getUint32(pos, le));
        break;
      case 5: {
        const num = view.getUint32(pos, le);
        const den = view.getUint32(pos + 4, le);
        out.push(den ? num / den : 0);
        break;
      }
      case 6:
        out.push(view.getInt8(pos));
        break;
      case 8:
        out.push(view.getInt16(pos, le));
        break;
      case 9:
        out.push(view.getInt32(pos, le));
        break;
      case 11:
        out.push(view.getFloat32(pos, le));
        break;
      case 12:
        out.push(view.getFloat64(pos, le));
        break;
      default:
        out.push(0);
    }
  }
  return out;
}

function readTagAscii(view: DataView, le: boolean, entry: IfdEntry): string {
  const totalBytes = entry.count;
  const offset = totalBytes <= 4 ? entry.valueOffset : view.getUint32(entry.valueOffset, le);
  const chars: string[] = [];
  for (let i = 0; i < entry.count && offset + i < view.byteLength; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    chars.push(String.fromCharCode(code));
  }
  return chars.join('').trim();
}

function decodePackBits(src: Uint8Array, expectedLen: number): Uint8Array {
  const out = new Uint8Array(expectedLen);
  let sp = 0;
  let dp = 0;
  while (sp < src.length && dp < expectedLen) {
    let n = src[sp++];
    if (n > 127) n -= 256;
    if (n === -128) continue;
    if (n >= 0) {
      const count = n + 1;
      for (let i = 0; i < count && sp < src.length && dp < expectedLen; i++) {
        out[dp++] = src[sp++];
      }
    } else {
      const count = 1 - n;
      const val = src[sp++];
      for (let i = 0; i < count && dp < expectedLen; i++) {
        out[dp++] = val;
      }
    }
  }
  return out;
}

/** TIFF MSB-first LZW decoder (handles early code-size bump per TIFF 6.0 spec). */
function decodeTiffLzw(src: Uint8Array, expectedLen: number): Uint8Array {
  const CLEAR_CODE = 256;
  const EOI_CODE = 257;
  const out = new Uint8Array(expectedLen);
  let outPos = 0;

  let bitPos = 0;
  let codeSize = 9;

  const readCode = (): number => {
    const byteIdx = bitPos >> 3;
    if (byteIdx >= src.length) return EOI_CODE;
    const raw =
      ((src[byteIdx] ?? 0) << 16) |
      ((src[byteIdx + 1] ?? 0) << 8) |
      (src[byteIdx + 2] ?? 0);
    const shift = 24 - (bitPos & 7) - codeSize;
    if (shift < 0) return EOI_CODE;
    bitPos += codeSize;
    return (raw >>> shift) & ((1 << codeSize) - 1);
  };

  let dict: Uint8Array[] = [];
  const resetDict = () => {
    dict = new Array(258);
    for (let i = 0; i < 256; i++) {
      dict[i] = Uint8Array.of(i);
    }
    dict[CLEAR_CODE] = new Uint8Array(0);
    dict[EOI_CODE] = new Uint8Array(0);
    codeSize = 9;
  };

  resetDict();
  let oldCode = -1;

  while (outPos < expectedLen) {
    const code = readCode();
    if (code === EOI_CODE) break;
    if (code === CLEAR_CODE) {
      resetDict();
      const first = readCode();
      if (first === EOI_CODE) break;
      const entry = dict[first];
      if (entry) {
        out.set(entry.subarray(0, Math.min(entry.length, expectedLen - outPos)), outPos);
        outPos += entry.length;
      }
      oldCode = first;
      continue;
    }

    let entry: Uint8Array;
    if (code < dict.length && dict[code]) {
      entry = dict[code];
    } else if (code === dict.length && oldCode >= 0 && dict[oldCode]) {
      const prev = dict[oldCode];
      entry = new Uint8Array(prev.length + 1);
      entry.set(prev, 0);
      entry[prev.length] = prev[0];
    } else {
      break;
    }

    const writeLen = Math.min(entry.length, expectedLen - outPos);
    out.set(entry.subarray(0, writeLen), outPos);
    outPos += writeLen;

    if (oldCode >= 0 && dict[oldCode] && dict.length < 4096) {
      const prev = dict[oldCode];
      const next = new Uint8Array(prev.length + 1);
      next.set(prev, 0);
      next[prev.length] = entry[0];
      dict.push(next);
      // TIFF LZW bumps codeSize one entry earlier than GIF LZW
      if (dict.length === 511) codeSize = 10;
      else if (dict.length === 1023) codeSize = 11;
      else if (dict.length === 2047) codeSize = 12;
    }
    oldCode = code;
  }

  return out;
}

async function decodeDeflate(src: Uint8Array): Promise<Uint8Array> {
  // Try standard zlib ('deflate') first, then raw deflate ('deflate-raw')
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream(format);
        const writer = ds.writable.getWriter();
        const copy = new Uint8Array(src.byteLength);
        copy.set(src);
        void writer.write(copy).then(() => writer.close()).catch(() => {});
        const resp = new Response(ds.readable);
        const ab = await resp.arrayBuffer();
        return new Uint8Array(ab);
      }
    } catch {
      // Fall through to next format or node:zlib in test environments
    }
  }
  // Node.js fallback for Vitest / SSR environments without global DecompressionStream
  const zlib = await import('node:zlib');
  try {
    return new Uint8Array(zlib.inflateSync(src));
  } catch {
    return new Uint8Array(zlib.inflateRawSync(src));
  }
}

async function decompressChunk(
  compression: number,
  chunk: Uint8Array,
  expectedBytes: number,
): Promise<Uint8Array> {
  switch (compression) {
    case 1:
      return chunk;
    case 5:
      return decodeTiffLzw(chunk, expectedBytes);
    case 8:
    case 32946:
      return decodeDeflate(chunk);
    case 32773:
      return decodePackBits(chunk, expectedBytes);
    default:
      throw new Error(`Unsupported GeoTIFF compression code (${compression}). Export as uncompressed, LZW, or Deflate GeoTIFF.`);
  }
}

function applyPredictor(
  buf: Uint8Array,
  predictor: number,
  rowWidthPx: number,
  rows: number,
  samplesPerPixel: number,
  bytesPerSample: number,
): Uint8Array {
  if (predictor <= 1) return buf;
  const rowBytes = rowWidthPx * samplesPerPixel * bytesPerSample;

  if (predictor === 2) {
    // Horizontal differencing on integer samples
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    for (let r = 0; r < rows; r++) {
      const rowStart = r * rowBytes;
      if (rowStart + rowBytes > buf.byteLength) break;
      if (bytesPerSample === 1) {
        const stride = samplesPerPixel;
        for (let i = stride; i < rowBytes; i++) {
          buf[rowStart + i] = (buf[rowStart + i] + buf[rowStart + i - stride]) & 0xff;
        }
      } else if (bytesPerSample === 2) {
        const stride = samplesPerPixel * 2;
        for (let i = stride; i < rowBytes; i += 2) {
          const sum = (view.getUint16(rowStart + i, true) + view.getUint16(rowStart + i - stride, true)) & 0xffff;
          view.setUint16(rowStart + i, sum, true);
        }
      }
    }
    return buf;
  }

  if (predictor === 3) {
    // Floating-point horizontal differencing (TIFF Tech Note 3):
    // bytes are planar-grouped by byte significance across the row after delta accumulation
    const out = new Uint8Array(buf.length);
    const samplesPerRow = rowWidthPx * samplesPerPixel;
    for (let r = 0; r < rows; r++) {
      const rowStart = r * rowBytes;
      if (rowStart + rowBytes > buf.length) break;
      const accum = new Uint8Array(rowBytes);
      accum.set(buf.subarray(rowStart, rowStart + rowBytes));
      for (let i = samplesPerPixel; i < rowBytes; i++) {
        accum[i] = (accum[i] + accum[i - samplesPerPixel]) & 0xff;
      }
      for (let s = 0; s < samplesPerRow; s++) {
        for (let b = 0; b < bytesPerSample; b++) {
          // Floating-point predictor stores MSB first across the row; write out in little-endian sample order
          out[rowStart + s * bytesPerSample + (bytesPerSample - 1 - b)] = accum[b * samplesPerRow + s];
        }
      }
    }
    return out;
  }

  return buf;
}

function parseGeoKeys(geoKeys: number[]): {
  epsg?: number;
  verticalUnits: 'meters' | 'feet' | 'unknown';
} {
  let epsg: number | undefined;
  let verticalUnits: 'meters' | 'feet' | 'unknown' = 'unknown';
  if (geoKeys.length < 4) return { epsg, verticalUnits };
  const keyCount = geoKeys[3];
  for (let i = 0; i < keyCount; i++) {
    const base = 4 + i * 4;
    if (base + 3 >= geoKeys.length) break;
    const keyId = geoKeys[base];
    const tiffTagLoc = geoKeys[base + 1];
    const valOffset = geoKeys[base + 3];
    if (tiffTagLoc !== 0) continue;
    // ProjectedCSTypeGeoKey (3072) or GeographicTypeGeoKey (2048)
    if (keyId === 3072 && valOffset > 0 && valOffset < 32767) {
      epsg = valOffset;
    } else if (keyId === 2048 && !epsg && valOffset > 0 && valOffset < 32767) {
      epsg = valOffset;
    } else if (keyId === 4099) {
      // VerticalUnitsGeoKey only. ProjLinearUnitsGeoKey (3076) describes the
      // HORIZONTAL axes: a metre DEM exported in a US-foot State Plane carries
      // 9002 there, and treating that as the vertical unit shrank every
      // elevation by 3.28x.
      if (valOffset === 9001) verticalUnits = 'meters';
      else if (valOffset === 9002 || valOffset === 9003) verticalUnits = 'feet';
    }
  }
  return { epsg, verticalUnits };
}

/**
 * Describe a non-TIFF upstream body (ArcGIS/HTML/XML error page) in one line.
 *
 * ArcGIS ImageServer answers a failed `exportImage?f=image` with `HTTP 200`,
 * `Content-Type: image/tiff` and a JSON error body. Inspecting the payload —
 * not the headers — is the only way to report what actually went wrong.
 */
export function describeNonTiffPayload(bodyText: string): string {
  const text = (bodyText ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) return 'Upstream returned an empty response instead of a GeoTIFF.';

  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string; details?: unknown[] } | string;
        message?: string;
      };
      const err = parsed.error;
      if (typeof err === 'string') return `Upstream reported: ${err}`;
      if (err && typeof err === 'object') {
        const details = Array.isArray(err.details)
          ? err.details.filter((d): d is string => typeof d === 'string').join(' ')
          : '';
        const message = [err.message, details].filter(Boolean).join(' — ');
        if (message) return `Upstream reported: ${message}`;
      }
      if (typeof parsed.message === 'string' && parsed.message) {
        return `Upstream reported: ${parsed.message}`;
      }
    } catch {
      // Not JSON after all — fall through to the text summary below.
    }
  }

  const title = text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const summary = (title ?? text.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return `Upstream returned a non-GeoTIFF response: ${summary.slice(0, 200) || text.slice(0, 200)}`;
}

/**
 * Parse an ArrayBuffer containing a GeoTIFF (either a single-band DEM raster
 * from an ArcGIS ImageServer / state LiDAR download, or an RGB/RGBA ortho GeoTIFF).
 */
export async function parseGeoTiff(buffer: ArrayBuffer): Promise<ParsedGeoTiff> {
  if (buffer.byteLength < 8) {
    throw new Error('Invalid GeoTIFF: buffer too small.');
  }
  // A TIFF never begins with '{' or '<'. Those bytes mean the service answered
  // with an error document (often mislabelled as image/tiff) — say what it said
  // instead of blaming the byte-order header.
  const prefix = new TextDecoder('utf-8', { fatal: false })
    .decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 512)))
    .trimStart();
  if (prefix.startsWith('{') || prefix.startsWith('<')) {
    throw new Error(describeNonTiffPayload(prefix));
  }
  const view = new DataView(buffer);
  const byte0 = view.getUint8(0);
  const byte1 = view.getUint8(1);
  const le = byte0 === 0x49 && byte1 === 0x49;
  const be = byte0 === 0x4d && byte1 === 0x4d;
  if (!le && !be) {
    const head = Array.from(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join(' ');
    throw new Error(`Invalid TIFF byte-order header (expected II or MM), received [${head}].`);
  }
  const magic = view.getUint16(2, le);
  if (magic !== 42) {
    throw new Error(`Unsupported TIFF magic number (${magic}).`);
  }

  const ifdOffset = view.getUint32(4, le);
  if (ifdOffset + 2 > buffer.byteLength) {
    throw new Error('Invalid TIFF IFD offset.');
  }

  const entryCount = view.getUint16(ifdOffset, le);
  const tags = new Map<number, IfdEntry>();
  for (let i = 0; i < entryCount; i++) {
    const pos = ifdOffset + 2 + i * 12;
    if (pos + 12 > buffer.byteLength) break;
    const tag = view.getUint16(pos, le);
    const type = view.getUint16(pos + 2, le);
    const count = view.getUint32(pos + 4, le);
    tags.set(tag, { tag, type, count, valueOffset: pos + 8 });
  }

  const numTag = (t: number): number[] => {
    const e = tags.get(t);
    return e ? readTagNumbers(view, le, e) : [];
  };

  const width = numTag(TAG_IMAGE_WIDTH)[0] ?? 0;
  const height = numTag(TAG_IMAGE_LENGTH)[0] ?? 0;
  if (width <= 0 || height <= 0) {
    throw new Error('GeoTIFF is missing valid ImageWidth / ImageLength tags.');
  }

  const bitsArr = numTag(TAG_BITS_PER_SAMPLE);
  const bitsPerSample = bitsArr[0] ?? 8;
  const samplesPerPixel = numTag(TAG_SAMPLES_PER_PIXEL)[0] ?? Math.max(1, bitsArr.length);
  const compression = numTag(TAG_COMPRESSION)[0] ?? 1;
  const photometric = numTag(TAG_PHOTOMETRIC)[0] ?? 1;
  const planarConfig = numTag(TAG_PLANAR_CONFIG)[0] ?? 1;
  if (planarConfig !== 1 && samplesPerPixel > 1) {
    throw new Error('Planar-separated multi-band GeoTIFFs are not supported; export chunky/interleaved TIFF.');
  }
  const predictor = numTag(TAG_PREDICTOR)[0] ?? 1;
  const sampleFormatRaw = numTag(TAG_SAMPLE_FORMAT)[0] ?? 1;
  const sampleFormat: 1 | 2 | 3 = sampleFormatRaw === 3 ? 3 : sampleFormatRaw === 2 ? 2 : 1;

  // Georeferencing tags
  const pixelScale = numTag(TAG_MODEL_PIXEL_SCALE);
  const tiepoint = numTag(TAG_MODEL_TIEPOINT);
  const modelTransform = numTag(TAG_MODEL_TRANSFORMATION);
  const geoKeyDir = numTag(TAG_GEO_KEY_DIRECTORY);
  const { epsg, verticalUnits } = parseGeoKeys(geoKeyDir);

  let bbox: [number, number, number, number] | undefined;
  if (pixelScale.length >= 2 && tiepoint.length >= 6 && pixelScale[0] > 0 && pixelScale[1] > 0) {
    const [i0, j0, , x0, y0] = tiepoint;
    const scaleX = pixelScale[0];
    const scaleY = pixelScale[1];
    const xmin = x0 - i0 * scaleX;
    const ymax = y0 + j0 * scaleY;
    const xmax = xmin + width * scaleX;
    const ymin = ymax - height * scaleY;
    bbox = [xmin, ymin, xmax, ymax];
  } else if (modelTransform.length >= 16) {
    const sx = modelTransform[0];
    const tx = modelTransform[3];
    const sy = modelTransform[5];
    const ty = modelTransform[7];
    const x1 = tx;
    const x2 = tx + width * sx;
    const y1 = ty;
    const y2 = ty + height * sy;
    bbox = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  }

  let noDataValue: number | null = null;
  const noDataEntry = tags.get(TAG_GDAL_NODATA);
  if (noDataEntry) {
    const parsed = Number(readTagAscii(view, le, noDataEntry));
    if (Number.isFinite(parsed)) noDataValue = parsed;
  }

  const bytesPerSample = Math.max(1, bitsPerSample >> 3);
  const bytesPerPixel = samplesPerPixel * bytesPerSample;
  const fullImageBytes = new Uint8Array(width * height * bytesPerPixel);

  const tileOffsets = numTag(TAG_TILE_OFFSETS);
  const tileByteCounts = numTag(TAG_TILE_BYTE_COUNTS);

  if (tileOffsets.length > 0) {
    const tileW = numTag(TAG_TILE_WIDTH)[0] || width;
    const tileH = numTag(TAG_TILE_LENGTH)[0] || height;
    const tilesAcross = Math.ceil(width / tileW);
    const tileRawLen = tileW * tileH * bytesPerPixel;

    for (let tIdx = 0; tIdx < tileOffsets.length; tIdx++) {
      const off = tileOffsets[tIdx];
      const byteCount = tileByteCounts[tIdx] ?? 0;
      if (byteCount <= 0 || off + byteCount > buffer.byteLength) continue;
      const rawSlice = new Uint8Array(buffer, off, byteCount);
      const decompressed = await decompressChunk(compression, rawSlice, tileRawLen);
      const predicted = applyPredictor(decompressed, predictor, tileW, tileH, samplesPerPixel, bytesPerSample);

      const tx = (tIdx % tilesAcross) * tileW;
      const ty = Math.floor(tIdx / tilesAcross) * tileH;
      const copyW = Math.min(tileW, width - tx);
      const copyH = Math.min(tileH, height - ty);
      for (let r = 0; r < copyH; r++) {
        const srcStart = r * tileW * bytesPerPixel;
        const dstStart = ((ty + r) * width + tx) * bytesPerPixel;
        fullImageBytes.set(predicted.subarray(srcStart, srcStart + copyW * bytesPerPixel), dstStart);
      }
    }
  } else {
    const stripOffsets = numTag(TAG_STRIP_OFFSETS);
    const stripByteCounts = numTag(TAG_STRIP_BYTE_COUNTS);
    const rowsPerStrip = Math.min(height, numTag(TAG_ROWS_PER_STRIP)[0] || height);

    for (let sIdx = 0; sIdx < stripOffsets.length; sIdx++) {
      const off = stripOffsets[sIdx];
      const startRow = sIdx * rowsPerStrip;
      const stripRows = Math.min(rowsPerStrip, height - startRow);
      if (stripRows <= 0) break;
      const expectedBytes = stripRows * width * bytesPerPixel;
      const byteCount = stripByteCounts[sIdx] ?? expectedBytes;
      if (byteCount <= 0 || off + byteCount > buffer.byteLength) continue;

      const rawSlice = new Uint8Array(buffer, off, byteCount);
      const decompressed = await decompressChunk(compression, rawSlice, expectedBytes);
      const predicted = applyPredictor(decompressed, predictor, width, stripRows, samplesPerPixel, bytesPerSample);
      const dstStart = startRow * width * bytesPerPixel;
      const len = Math.min(expectedBytes, predicted.length, fullImageBytes.length - dstStart);
      fullImageBytes.set(predicted.subarray(0, len), dstStart);
    }
  }

  const isOrthoRgb =
    (samplesPerPixel >= 3 && bitsPerSample === 8 && sampleFormat === 1) ||
    photometric === 2;

  if (isOrthoRgb) {
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const sp = i * bytesPerPixel;
      const dp = i * 4;
      rgba[dp] = fullImageBytes[sp] ?? 0;
      rgba[dp + 1] = fullImageBytes[sp + 1] ?? fullImageBytes[sp] ?? 0;
      rgba[dp + 2] = fullImageBytes[sp + 2] ?? fullImageBytes[sp] ?? 0;
      rgba[dp + 3] = samplesPerPixel >= 4 ? (fullImageBytes[sp + 3] ?? 255) : 255;
    }
    return {
      width,
      height,
      samplesPerPixel,
      bitsPerSample,
      sampleFormat,
      kind: 'rgba',
      rgba,
      epsg,
      verticalUnits,
      bbox,
      noDataValue,
    };
  }

  // Elevation / single-band numeric DEM extraction
  const elevations = new Float32Array(width * height);
  const sampleView = new DataView(fullImageBytes.buffer, fullImageBytes.byteOffset, fullImageBytes.byteLength);
  // Floating-point predictor outputs little-endian samples regardless of container endianness
  const sampleLe = predictor === 3 ? true : le;

  for (let i = 0; i < width * height; i++) {
    const pos = i * bytesPerPixel;
    let val = NaN;
    if (pos + bytesPerSample <= sampleView.byteLength) {
      if (sampleFormat === 3) {
        val = bitsPerSample === 64
          ? sampleView.getFloat64(pos, sampleLe)
          : sampleView.getFloat32(pos, sampleLe);
      } else if (sampleFormat === 2) {
        val = bitsPerSample === 32
          ? sampleView.getInt32(pos, sampleLe)
          : bitsPerSample === 16
            ? sampleView.getInt16(pos, sampleLe)
            : sampleView.getInt8(pos);
      } else {
        val = bitsPerSample === 32
          ? sampleView.getUint32(pos, sampleLe)
          : bitsPerSample === 16
            ? sampleView.getUint16(pos, sampleLe)
            : sampleView.getUint8(pos);
      }
    }
    const isNoData =
      !Number.isFinite(val) ||
      val <= -9000 ||
      val >= 1e15 ||
      (noDataValue !== null && Math.abs(val - noDataValue) <= Math.max(1e-4, Math.abs(noDataValue) * 1e-5));
    elevations[i] = isNoData ? NaN : val;
  }

  return {
    width,
    height,
    samplesPerPixel,
    bitsPerSample,
    sampleFormat,
    kind: 'dem',
    elevations,
    epsg,
    verticalUnits,
    bbox,
    noDataValue,
  };
}
