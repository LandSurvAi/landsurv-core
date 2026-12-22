import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TOOLBAR_DROPDOWN_PANEL_CLASS } from './toolbarDropdown.ts';

interface ToolbarDropdownPanelProps {
  isOpen: boolean;
  /** Trigger container used to anchor the panel under its toolbar button. */
  anchorRef: React.RefObject<HTMLDivElement | null>;
  /** Stays inside the useToolbarDropdown outside-click guard after portalling. */
  panelRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
  testId: string;
  ariaLabel: string;
  children: React.ReactNode;
}

/**
 * Header-toolbar dropdowns sit inside the canvas column's stacking context
 * (z-35), which is below the Agent Tool Shelf (z-9986). Portalling the open
 * panel to <body> lets its submenu paint above the shelf without lifting the
 * whole header or canvas over the workspace.
 */
export const ToolbarDropdownPanel: React.FC<ToolbarDropdownPanelProps> = ({
  isOpen,
  anchorRef,
  panelRef,
  className,
  testId,
  ariaLabel,
  children,
}) => {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }
    const update = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const panelWidth = 320;
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8)),
        top: rect.bottom,
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [isOpen, anchorRef]);

  if (!isOpen || !position || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      data-toolbar-dropdown-panel
      className={`${TOOLBAR_DROPDOWN_PANEL_CLASS}${className ? ` ${className}` : ''}`}
      style={{ position: 'fixed', left: position.left, top: position.top, zIndex: 9989 }}
      data-testid={testId}
      aria-label={ariaLabel}
    >
      {children}
    </div>,
    document.body,
  );
};

export default ToolbarDropdownPanel;
