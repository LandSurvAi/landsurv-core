/**
 * Minimal 16-bit PNG decoder for embedded USGS 3DEP height tiles.
 *
 * The context proxy encodes each DEM as a 16-bit PNG (`contextDem.ts`). The
 * scene needs the raw heights, not an 8-bit canvas rendering, so this decoder
 * reads the IHDR/IDAT chunks directly and inflates them with the platform
 * `DecompressionStream`. Only non-interlaced, 16-bit, non-palette PNGs are
 * supported — exactly what the proxy emits.
 */

export interface Png16Image {
  width: number;
  height: number;
  /** 1 = grayscale, 2 = gray+alpha, 3 = RGB, 4 = RGBA. */
  channels: number;
  /** Interleaved samples, big-endian PNG values decoded to host numbers. */
  data: Uint16Array;
}

export class Png16DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Png16DecodeError';
  }
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;

const CHANNELS_BY_COLOR_TYPE: Record<number, number> = {
  0: 1,
  2: 3,
  4: 2,
  6: 4,
};

const readUint32 = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] << 24)
    | (bytes[offset + 1] << 16)
    | (bytes[offset + 2] << 8)
    | bytes[offset + 3]) >>> 0;

const readAscii = (bytes: Uint8Array, offset: number, length: number): string => {
  let text = '';
  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(bytes[offset + index]);
  }
  return text;
};

const assertSignature = (bytes: Uint8Array): void => {
  if (bytes.length < PNG_SIGNATURE.length) {
    throw new Png16DecodeError('PNG is truncated.');
  }
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (bytes[index] !== PNG_SIGNATURE[index]) {
      throw new Png16DecodeError('DEM tile is not a PNG.');
    }
  }
};

async function inflateZlib(payload: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Png16DecodeError('This browser cannot decode the embedded DEM.');
  }

  // `Blob.stream()` is missing in jsdom; the Response body stream is available
  // in browsers and in the Node test runner.
  const source = new Response(payload).body;
  if (!source) throw new Png16DecodeError('DEM tile could not be streamed for inflate.');
  const stream = source.pipeThrough(new DecompressionStream('deflate'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

const paeth = (left: number, up: number, upLeft: number): number => {
  const estimate = left + up - upLeft;
  const distanceLeft = Math.abs(estimate - left);
  const distanceUp = Math.abs(estimate - up);
  const distanceUpLeft = Math.abs(estimate - upLeft);
  if (distanceLeft <= distanceUp && distanceLeft <= distanceUpLeft) return left;
  return distanceUp <= distanceUpLeft ? up : upLeft;
};

/**
 * Reverse PNG scanline filters in place. `bpp` is the byte distance to the
 * pixel on the left (16-bit samples → two bytes per channel).
 */
export function unfilterPngScanlines(
  filtered: Uint8Array,
  width: number,
  height: number,
  bytesPerPixel: number,
): Uint8Array {
  const stride = width * bytesPerPixel;
  if (filtered.length < height * (stride + 1)) {
    throw new Png16DecodeError('DEM tile pixel data is incomplete.');
  }

  const output = new Uint8Array(height * stride);
  let inputOffset = 0;

  for (let row = 0; row < height; row += 1) {
    const filter = filtered[inputOffset];
    inputOffset += 1;
    const rowStart = row * stride;
    const previousStart = rowStart - stride;

    for (let column = 0; column < stride; column += 1) {
      const raw = filtered[inputOffset + column];
      const left = column >= bytesPerPixel ? output[rowStart + column - bytesPerPixel] : 0;
      const up = row > 0 ? output[previousStart + column] : 0;
      const upLeft = row > 0 && column >= bytesPerPixel
        ? output[previousStart + column - bytesPerPixel]
        : 0;

      let value: number;
      switch (filter) {
        case 0:
          value = raw;
          break;
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + ((left + up) >> 1);
          break;
        case 4:
          value = raw + paeth(left, up, upLeft);
          break;
        default:
          throw new Png16DecodeError(`Unsupported PNG filter ${filter}.`);
      }
      output[rowStart + column] = value & 0xff;
    }

    inputOffset += stride;
  }

  return output;
}

export async function decodePng16(bytes: Uint8Array): Promise<Png16Image> {
  assertSignature(bytes);

  let offset = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let compression = -1;
  let filterMethod = -1;
  let interlace = -1;
  const idat: Uint8Array[] = [];

  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Png16DecodeError(`PNG chunk ${type} is truncated.`);
    }

    if (type === 'IHDR') {
      if (length < 13) throw new Png16DecodeError('PNG header is truncated.');
      width = readUint32(bytes, dataStart);
      height = readUint32(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      compression = bytes[dataStart + 10];
      filterMethod = bytes[dataStart + 11];
      interlace = bytes[dataStart + 12];
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) throw new Png16DecodeError('PNG has no dimensions.');
  if (bitDepth !== 16) throw new Png16DecodeError(`Expected a 16-bit PNG, got ${bitDepth}-bit.`);
  if (compression !== 0 || filterMethod !== 0) {
    throw new Png16DecodeError('Unsupported PNG compression or filter method.');
  }
  if (interlace !== 0) throw new Png16DecodeError('Interlaced PNGs are not supported.');

  const channels = CHANNELS_BY_COLOR_TYPE[colorType];
  if (!channels) throw new Png16DecodeError(`Unsupported PNG color type ${colorType}.`);
  if (idat.length === 0) throw new Png16DecodeError('PNG has no pixel data.');

  const joined = new Uint8Array(idat.reduce((sum, chunk) => sum + chunk.length, 0));
  let cursor = 0;
  for (const chunk of idat) {
    joined.set(chunk, cursor);
    cursor += chunk.length;
  }

  const inflated = await inflateZlib(joined);
  const bytesPerPixel = channels * 2;
  const pixels = unfilterPngScanlines(inflated, width, height, bytesPerPixel);
  const samples = width * height * channels;
  const data = new Uint16Array(samples);

  for (let index = 0; index < samples; index += 1) {
    const byteIndex = index * 2;
    data[index] = (pixels[byteIndex] << 8) | pixels[byteIndex + 1];
  }

  return { width, height, channels, data };
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) throw new Png16DecodeError('DEM tile is empty.');

  if (typeof atob === 'function') {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array(((clean.length * 3) / 4) - padding);
  let byteIndex = 0;

  for (let index = 0; index < clean.length; index += 4) {
    const a = BASE64_ALPHABET.indexOf(clean[index]);
    const b = BASE64_ALPHABET.indexOf(clean[index + 1]);
    const c = clean[index + 2] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[index + 2]);
    const d = clean[index + 3] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[index + 3]);
    const packed = (a << 18) | (b << 12) | (c << 6) | d;
    if (byteIndex < bytes.length) bytes[byteIndex++] = (packed >> 16) & 0xff;
    if (byteIndex < bytes.length) bytes[byteIndex++] = (packed >> 8) & 0xff;
    if (byteIndex < bytes.length) bytes[byteIndex++] = packed & 0xff;
  }

  return bytes;
}

export async function decodePng16Base64(base64: string): Promise<Png16Image> {
  return decodePng16(decodeBase64(base64));
}
