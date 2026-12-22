/**
 * AI-drafted location maps.
 *
 * The user explicitly asks for this from the sheet's Location Map settings.
 * We hand Gemini the real basemap raster plus the road names already resolved
 * for the plan and ask for a hand-drafted ink/watercolor version. The returned
 * image is a sheet decoration, not a survey deliverable, so callers always keep
 * the photographic NAIP/Google map available as the factual fallback.
 */

import { GoogleGenAI } from '@google/genai';

export const LOCATION_MAP_AI_MODEL = 'gemini-2.5-flash-image';

export interface LocationMapArtRequest {
  /** data:image/...;base64,... basemap raster. */
  baseMapDataUrl: string;
  roadNames?: string[];
  projectName?: string;
  /** Extra direction from the user. */
  userPrompt?: string;
}

export interface LocationMapArtResult {
  dataUrl: string;
  mimeType: string;
}

export function buildLocationMapArtPrompt(request: LocationMapArtRequest): string {
  const roadList = [...new Set((request.roadNames ?? []).map(name => name.trim()).filter(Boolean))];
  const roads = roadList.length > 0
    ? roadList.join(', ')
    : 'Use only road names that are clearly legible in the supplied map; do not invent names.';

  return [
    'Create an artistic, hand-drafted site location map for a professional land-survey plan sheet.',
    'Use the supplied map image as the absolute geographic source of truth for road layout, parcel shape, water, and buildings.',
    'Render it like a skilled cartographer drafted it in ink on warm paper with a restrained watercolor wash:',
    'crisp dark linework, subtle earth-tone and muted green washes, clean lettering, no photographic texture.',
    'Keep the property parcel boundary prominent and label it exactly "Parcel" on a small white callout.',
    'Label the roads with these names, spelled exactly and placed along their alignments:',
    roads + '.',
    roadList.length > 0
      ? 'Do not add, rename, or omit any of those street names.'
      : 'Do not invent street names.',
    'Use a simple north arrow and a thin decorative border. The composition must be a square, readable at 2 inches wide on a 36x24 inch sheet, with no title block text or legend.',
    request.projectName ? `Project: ${request.projectName}.` : '',
    request.userPrompt?.trim() ? `Additional direction: ${request.userPrompt.trim()}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Generate the drafted artwork. Requires a real Gemini API key; demo/proxy
 * keys do not expose image output, so the caller surfaces a setup message.
 */
export async function generateDraftedLocationMap(
  request: LocationMapArtRequest,
  apiKey?: string,
): Promise<LocationMapArtResult> {
  const key = apiKey?.trim();
  if (!key) {
    throw new Error('Add your Google Gemini API key in Settings to generate AI-drafted maps.');
  }
  if (key.startsWith('lsa_')) {
    throw new Error('AI-drafted maps need a personal Gemini API key; demo keys do not enable image generation.');
  }

  const match = /^data:([^;]+);base64,(.+)$/s.exec(request.baseMapDataUrl);
  if (!match) {
    throw new Error('The location map image is not a valid data URL.');
  }
  const [, mimeType, data] = match;

  const ai = new GoogleGenAI({ apiKey: key });
  const response = await ai.models.generateContent({
    model: LOCATION_MAP_AI_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data } },
          { text: buildLocationMapArtPrompt(request) },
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
      };
    }
  }

  throw new Error('Gemini returned no image. Try again, or remove some extra direction.');
}
