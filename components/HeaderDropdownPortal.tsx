import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface HeaderDropdownPortalProps {
  isOpen: boolean;
  /** Trigger container the panel hangs from. */
  anchorRef: React.RefObject<HTMLElement | null>;
  /** Panel element, exposed so outside-click handlers can ignore clicks inside it. */
  panelRef: React.RefObject<HTMLDivElement | null>;
  align?: 'left' | 'right';
  /** Expected panel width, used to keep it inside the viewport. */
  width?: number;
  className?: string;
  testId?: string;
  ariaLabel?: string;
  role?: string;
  children: React.ReactNode;
}

/**
 * Header-toolbar flyouts must portal to <body>. Rendered inline they are
 * trapped in the canvas column's stacking context (z-35), so the 3D viewers
 * (Project3DView z-[60], Raw Replay z-[70]) paint over them. Fixed positioning
 * above those contexts keeps every menu flyout visible over the 3D workspace.
 */
export const HeaderDropdownPortal: React.FC<HeaderDropdownPortalProps> = ({
  isOpen,
  anchorRef,
  panelRef,
  align = 'left',
  width = 240,
  className,
  testId,
  ariaLabel,
  role = 'menu',
  children,
}) => {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) {
      setPosition(null);
      return;
    }
    const update = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const maxLeft = Math.max(8, window.innerWidth - width - 8);
      const left = align === 'right'
        ? Math.max(8, Math.min(rect.right - width, maxLeft))
        : Math.max(8, Math.min(rect.left, maxLeft));
      const top = Math.max(8, Math.round(rect.bottom + 4));
      setPosition(previous => (
        previous && previous.top === top && previous.left === left
          ? previous
          : { top, left }
      ));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [isOpen, anchorRef, align, width]);

  if (!isOpen || !position || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      role={role}
      data-testid={testId}
      aria-label={ariaLabel}
      style={{ position: 'fixed', top: position.top, left: position.left, zIndex: 10060 }}
      className={className}
    >
      {children}
    </div>,
    document.body,
  );
};

export default HeaderDropdownPortal;
