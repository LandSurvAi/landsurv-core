import type { CSSProperties } from 'react';

/** Same splash spectrum used by the tool shelf's colorful lower tool grid. */
export const RAW_REPLAY_ACCENTS = [
  '#22d3ee', '#34d399', '#fbbf24', '#38bdf8', '#a78bfa',
  '#f472b6', '#fb7185', '#facc15', '#2dd4bf', '#fb923c',
] as const;

export const rawReplayAccentColor = (index: number): string => {
  const length = RAW_REPLAY_ACCENTS.length;
  return RAW_REPLAY_ACCENTS[((index % length) + length) % length];
};

/** Sets the black-hole control's accent ring, pulse, and hover glow. */
export const rawReplayAccentStyle = (index: number): CSSProperties => (
  { '--bh-accent': rawReplayAccentColor(index) } as CSSProperties
);

/** Colors the live status dot for an active layer control. */
export const rawReplayAccentDotStyle = (active: boolean, index: number): CSSProperties | undefined => (
  active
    ? {
        backgroundColor: rawReplayAccentColor(index),
        boxShadow: `0 0 7px ${rawReplayAccentColor(index)}`,
      }
    : undefined
);
