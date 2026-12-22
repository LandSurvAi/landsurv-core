/**
 * Experimental AI ground-image upscaling for Raw Replay.
 *
 * The 3D ground texture is a tile composite of aerial/satellite imagery. This
 * service asks Gemini to restore detail in that raster and returns a texture
 * candidate. Generative restoration can invent or soften features, so the
 * result is a visualization layer only — never survey evidence.
 */

import { GoogleGenAI } from '@google/genai';

export const RAW_REPLAY_GROUND_UPSCALE_MODEL = 'gemini-2.5-flash-image';

/** Largest edge sent to the model. The rendered ground texture is 2048 px. */
export const RAW_REPLAY_GROUND_UPSCALE_MAX_INPUT = 2048;

export const RAW_REPLAY_GROUND_UPSCALE_WARNING =
  'AI ground upscaling is experimental. It regenerates the draped map raster and can invent, move, or soften features. Use it for visualization only — never as survey evidence or to locate boundaries, utilities, or improvements.';

export interface RawReplayGroundUpscaleRequest {
  /** data:image/...;base64,... ground raster built from the active map tiles. */
  imageDataUrl: string;
  /** Display label of the imagery source, for example "USGS NAIP". */
  mapLabel?: string;
}

export interface RawReplayGroundUpscaleResult {
  dataUrl: string;
  mimeType: string;
  model: string;
}

/**
 * Explain why the configured key cannot produce image output, or null when it
 * can. Demo/proxy keys reject image generation, so the UI should surface this
 * before paying for a failed request.
 */
export function groundUpscaleKeyError(apiKey?: string | null): string | null {
  const key = apiKey?.trim();
  if (!key) {
    return 'Add your Google Gemini API key in Settings to AI-upscale the ground image.';
  }
  if (key.startsWith('lsa_')) {
    return 'AI ground upscaling needs a personal Gemini API key; demo keys do not enable image generation.';
  }
  return null;
}

export function buildGroundUpscalePrompt(request: RawReplayGroundUpscaleRequest): string {
  return [
    'Upscale and restore this aerial or satellite ground image for a professional land-surveying 3D replay.',
    'Treat the supplied image as the exact geographic source of truth.',
    'Recover crisp, natural detail in pavement edges, roof lines, field boundaries, water, bare soil, and vegetation.',
    'Preserve the exact framing, extent, aspect ratio, orientation, feature positions, and overall colors.',
    'Do not add, remove, move, straighten, or reinterpret any feature.',
    'Do not invent buildings, roads, driveways, utilities, lot lines, text, labels, north arrows, borders, or watermarks.',
    'Remove compression artifacts and softness only; do not stylize, repaint, or recolor the scene.',
    request.mapLabel ? `Imagery source: ${request.mapLabel}.` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Render the composite canvas at a model-friendly size as a JPEG data URL.
 * Kept browser-only (document/canvas) and separate from the API call so the
 * prompt and key rules stay testable without a DOM.
 */
export function renderGroundUpscaleSourceDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxSize = RAW_REPLAY_GROUND_UPSCALE_MAX_INPUT,
): string | null {
  try {
    if (sourceCanvas.width <= maxSize && sourceCanvas.height <= maxSize) {
      return sourceCanvas.toDataURL('image/jpeg', 0.92);
    }
    const scale = maxSize / Math.max(sourceCanvas.width, sourceCanvas.height);
    if (!Number.isFinite(scale) || scale <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    canvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return null;
  }
}

export async function aiUpscaleGroundImage(
  request: RawReplayGroundUpscaleRequest,
  apiKey?: string,
): Promise<RawReplayGroundUpscaleResult> {
  const keyError = groundUpscaleKeyError(apiKey);
  if (keyError) throw new Error(keyError);
  const key = apiKey!.trim();

  const match = /^data:(image\/[^;]+);base64,(.+)$/s.exec(request.imageDataUrl);
  if (!match) {
    throw new Error('The ground image is not a valid data URL.');
  }
  const [, mimeType, data] = match;

  const ai = new GoogleGenAI({ apiKey: key });
  const response = await ai.models.generateContent({
    model: RAW_REPLAY_GROUND_UPSCALE_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data } },
          { text: buildGroundUpscalePrompt(request) },
        ],
      },
    ],
    config: {
      responseModalities: ['IMAGE'],
    } as never,
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = (part as { inlineData?: { mimeType?: string; data?: string } }).inlineData;
    if (inline?.data) {
      return {
        dataUrl: `data:${inline.mimeType ?? 'image/png'};base64,${inline.data}`,
        mimeType: inline.mimeType ?? 'image/png',
        model: RAW_REPLAY_GROUND_UPSCALE_MODEL,
      };
    }
  }

  throw new Error('Gemini returned no enhanced ground image. Try again.');
}
