import React from 'react';

/** Crisp quarter-arc rotation arrow for plan twist controls. */
export const TwistIcon = ({
  direction,
  className,
}: {
  direction: 'left' | 'right';
  className?: string;
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <g transform={direction === 'right' ? 'translate(24 0) scale(-1 1)' : undefined}>
      <path d="M19 16.5A7.5 7.5 0 1 0 6.8 6.8" />
      <path d="M6.4 2.8v4.5h4.5" />
    </g>
  </svg>
);
