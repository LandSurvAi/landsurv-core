/**
 * Raw Replay context load lifecycle.
 *
 * Loading is always explicit: nothing is fetched until the user presses Load.
 * The hook owns cancellation, the error state, elapsed-time feedback and the
 * document handed to the scene and the session saver.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectionSetting } from '../../../types';
import type { RawSurvey } from '../../../services/rawReplay/types';
import type { SceneContextDocument } from '../../../utils/sceneContext';
import {
  resolveContextSite,
  type ContextSiteFailure,
  type ContextSiteResult,
} from '../../../services/rawReplay/context/site';
import {
  buildSceneContextDocument,
  documentCoversSurvey,
  fetchContextSite,
} from '../../../services/rawReplay/context/client';

export type SceneContextStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SceneContextController {
  document: SceneContextDocument | null;
  status: SceneContextStatus;
  error: string | null;
  site: ContextSiteResult;
  locationMessage: string | null;
  elapsedMs: number;
  coversSurvey: boolean;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  cancel: () => void;
  remove: () => void;
}

export interface UseSceneContextOptions {
  survey: RawSurvey | null | undefined;
  projection: ProjectionSetting | null | undefined;
  initialDocument: SceneContextDocument | null;
  onChange?: (document: SceneContextDocument | null) => void;
}

export function useSceneContext({
  survey,
  projection,
  initialDocument,
  onChange,
}: UseSceneContextOptions): SceneContextController {
  const [document, setDocument] = useState<SceneContextDocument | null>(initialDocument);
  const [status, setStatus] = useState<SceneContextStatus>(initialDocument ? 'ready' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const site = useMemo(
    () => resolveContextSite(survey, projection),
    [survey, projection?.epsg, projection?.state, projection?.zoneName],
  );
  const locationMessage = site.ok ? null : (site as ContextSiteFailure).message;

  // A loaded project hands the verified document down through props. A new
  // document identity replaces the local one; a local load reports back up so
  // the parent state and the saved session stay in sync.
  useEffect(() => {
    setDocument(initialDocument);
    setStatus(initialDocument ? 'ready' : 'idle');
    setError(null);
  }, [initialDocument]);

  useEffect(() => {
    if (status !== 'loading' || startedAt == null) return;
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, [status, startedAt]);

  const load = useCallback(async () => {
    if (!survey) {
      setError('Load a raw survey before loading 3D context.');
      setStatus('error');
      return;
    }
    if (!site.ok) {
      setError(locationMessage ?? '3D context is not available for this site.');
      setStatus('error');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    setError(null);
    setElapsedMs(0);
    setStartedAt(Date.now());

    try {
      const response = await fetchContextSite({ bbox: site.bbox, signal: controller.signal });
      const nextDocument = await buildSceneContextDocument(response, { survey, location: site });
      if (controller.signal.aborted) return;
      setDocument(nextDocument);
      setStatus('ready');
      onChangeRef.current?.(nextDocument);
    } catch (loadError) {
      if (controller.signal.aborted) return;
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
      setError(loadError instanceof Error ? loadError.message : '3D context could not be loaded.');
      setStatus('error');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStartedAt(null);
    }
  }, [site, survey, locationMessage]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStartedAt(null);
    setElapsedMs(0);
    setError(null);
    setStatus(document ? 'ready' : 'idle');
  }, [document]);

  const remove = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setDocument(null);
    setStatus('idle');
    setError(null);
    setElapsedMs(0);
    setStartedAt(null);
    onChangeRef.current?.(null);
  }, []);

  // A new raw file invalidates an in-flight request. Keep a document that is
  // already on screen, but never leave the spinner running for the old site.
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStartedAt(null);
    setElapsedMs(0);
    setError(null);
    setStatus(document ? 'ready' : 'idle');
    return () => {
      abortRef.current?.abort();
    };
  }, [survey?.parsedAt]);

  const coversSurvey = useMemo(
    () => documentCoversSurvey(document, survey),
    [document, survey],
  );

  return {
    document,
    status,
    error,
    site,
    locationMessage,
    elapsedMs,
    coversSurvey,
    load,
    refresh,
    cancel,
    remove,
  };
}
