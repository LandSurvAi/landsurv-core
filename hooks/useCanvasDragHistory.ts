// Groups a pointer gesture into one undo step on the canvas history stack.
//
// Canvas history captures tracked state automatically on every render, so a
// drag that writes state on each pointer frame would otherwise leave one undo
// entry per frame. beginDragHistory() opens a transaction when the gesture
// starts; endDragHistory() closes it when the gesture ends, and the engine
// folds every intermediate frame into a single entry.

import { useCallback, useEffect, useRef } from 'react';
import { useOptionalCanvasHistory } from '../contexts/CanvasHistoryContext.tsx';

export interface CanvasDragHistory {
  beginDragHistory: (label: string) => void;
  endDragHistory: () => void;
}

export function useCanvasDragHistory(): CanvasDragHistory {
  const history = useOptionalCanvasHistory();
  // The context value changes identity whenever history changes, but the
  // gesture callbacks must stay stable for consumer dependency arrays.
  const historyRef = useRef(history);
  historyRef.current = history;
  const openRef = useRef(false);

  const beginDragHistory = useCallback((label: string) => {
    const current = historyRef.current;
    if (!current || openRef.current) return;
    current.beginTransaction(label);
    openRef.current = true;
  }, []);

  const endDragHistory = useCallback(() => {
    const current = historyRef.current;
    if (!current || !openRef.current) return;
    openRef.current = false;
    current.commitTransaction();
  }, []);

  // Unmount safety net: never leave a transaction open across a teardown.
  useEffect(() => () => endDragHistory(), [endDragHistory]);

  return { beginDragHistory, endDragHistory };
}
