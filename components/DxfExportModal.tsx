import React from 'react';
import type { DxfExportOptions } from '../types.ts';
import OpenStandardsExportModal from './OpenStandardsExportModal.tsx';

interface DxfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (options: DxfExportOptions) => void;
  defaultFileName: string;
}

/**
 * Legacy DXF-only wrapper around the shared OpenStandardsExportModal.
 *
 * Keeps the old prop contract (and the existing DXF modal tests). The app's
 * user-facing export entry points mount OpenStandardsExportModal directly so
 * the blocking review gate always applies. This wrapper disables that gate
 * to preserve the legacy contract; do not use it for new entry points.
 */
const DxfExportModal: React.FC<DxfExportModalProps> = ({ isOpen, onClose, onExport, defaultFileName }) => {
  if (!isOpen) return null;
  return (
    <OpenStandardsExportModal
      isOpen={isOpen}
      onClose={onClose}
      dxfOnly
      title="Export Options"
      requireReviewAck={false}
      defaultFileName={defaultFileName}
      initialFormat="dxf"
      onExport={(submission) => {
        onExport(submission.dxfOptions);
      }}
    />
  );
};

export default DxfExportModal;
