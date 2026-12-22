/**
 * Serialized state for the `rawReplay.audio` replay channel.
 *
 * Recordings either re-synthesize the soundscape deterministically from this
 * state (seed + settings + weather + sky time + playhead) or play a captured
 * `media/audio.webm`. A missing/unknown channel means silence; it never fails
 * playback.
 */

import type { HistoricalWeather } from '../../services/rawReplay/historicalWeather';

export const RAW_REPLAY_AUDIO_CHANNEL_ID = 'rawReplay.audio';
export const RAW_REPLAY_AUDIO_CHANNEL_VERSION = 1;
export const RAW_REPLAY_SOUNDSCAPE_VERSION = '1.0.0';

export interface RawReplayAudioSettings {
  enabled: boolean;
  master: number;
  ambience: number;
  wildlife: number;
  /** One-shot wildlife cues; off by default to keep playback calm. */
  cuesEnabled: boolean;
}

export interface RawReplayAudioChannelState {
  schemaVersion: typeof RAW_REPLAY_AUDIO_CHANNEL_VERSION;
  soundscapeVersion: string;
  /** Stable project/site/date seed; the same seed reproduces the same mix. */
  seed: string;
  settings: RawReplayAudioSettings;
  skyTimeMode: 'recorded' | 'fixed';
  /** `HH:MM` when `skyTimeMode` is fixed. */
  skyTime: string;
  weather: HistoricalWeather | null;
  playheadAtStart: number;
  audioMode: 'deterministic' | 'captured';
}

export const DEFAULT_RAW_REPLAY_AUDIO_SETTINGS: RawReplayAudioSettings = {
  enabled: false,
  master: 0.35,
  ambience: 0.55,
  wildlife: 0.45,
  cuesEnabled: false,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const clamp01 = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback;

const SKY_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validate a channel keyframe. Returns `null` for an unknown schema version so
 * playback can fall back to silence instead of guessing.
 */
export function normalizeRawReplayAudioChannelState(
  value: unknown,
): RawReplayAudioChannelState | null {
  if (!isRecord(value)) return null;
  if (value.schemaVersion !== RAW_REPLAY_AUDIO_CHANNEL_VERSION) return null;
  if (typeof value.seed !== 'string' || value.seed.length === 0) return null;

  const settings = isRecord(value.settings) ? value.settings : {};
  const skyTimeMode = value.skyTimeMode === 'fixed' ? 'fixed' : 'recorded';
  const skyTime = typeof value.skyTime === 'string' && SKY_TIME.test(value.skyTime)
    ? value.skyTime
    : '12:00';
  const audioMode = value.audioMode === 'captured' ? 'captured' : 'deterministic';

  return {
    schemaVersion: RAW_REPLAY_AUDIO_CHANNEL_VERSION,
    soundscapeVersion: typeof value.soundscapeVersion === 'string' && value.soundscapeVersion
      ? value.soundscapeVersion
      : RAW_REPLAY_SOUNDSCAPE_VERSION,
    seed: value.seed,
    settings: {
      enabled: settings.enabled === true,
      master: clamp01(settings.master, DEFAULT_RAW_REPLAY_AUDIO_SETTINGS.master),
      ambience: clamp01(settings.ambience, DEFAULT_RAW_REPLAY_AUDIO_SETTINGS.ambience),
      wildlife: clamp01(settings.wildlife, DEFAULT_RAW_REPLAY_AUDIO_SETTINGS.wildlife),
      cuesEnabled: settings.cuesEnabled === true,
    },
    skyTimeMode,
    skyTime,
    weather: isRecord(value.weather) ? value.weather as unknown as HistoricalWeather : null,
    playheadAtStart: typeof value.playheadAtStart === 'number' && Number.isFinite(value.playheadAtStart)
      ? Math.max(0, value.playheadAtStart)
      : 0,
    audioMode,
  };
}
