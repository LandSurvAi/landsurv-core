import React from 'react';

/** Exact acknowledgement text required on every human-reviewed export. */
export const REVIEW_ACK_LABEL =
  'A licensed professional will review this exported output. This file is not a sealed or stamped deliverable.';

interface ExportReviewGateProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Blocking human-review acknowledgement. The checkbox is not a seal,
 * signature or stamp; it records that a licensed professional will review
 * the exported file.
 */
const ExportReviewGate: React.FC<ExportReviewGateProps> = ({ checked, onChange, disabled }) => (
  <label
    htmlFor="export-review-ack"
    className="flex items-start gap-3 cursor-pointer select-none text-sm text-gray-200"
  >
    <input
      type="checkbox"
      id="export-review-ack"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-5 w-5 rounded bg-gray-800 border-gray-600 text-cyan-500 focus:ring-cyan-500"
    />
    <span>{REVIEW_ACK_LABEL}</span>
  </label>
);

export default ExportReviewGate;
