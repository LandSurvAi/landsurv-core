'use client';

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PDFViewerConfig,
  PluginRegistry,
  Rotation,
  ScrollCapability,
  ZoomCapability,
  RotateCapability,
} from '@embedpdf/react-pdf-viewer';
import { type SessionFile, type PdfHighlight, useHighlights } from '../types.ts';
import { ListBulletIcon, XMarkIcon, FullscreenIcon, ExitFullscreenIcon } from './icons.tsx';
import { useDocumentScrollLock } from '../hooks/useDocumentScrollLock.ts';
import { ReplayPdfBinding } from './recording/ReplayPdfBinding.tsx';

// EmbedPDF uses WebAssembly and Canvas. Load it only in the browser, after the
// panel mounts, so the main bundle and non-browser environments never touch it.
const PDFViewer = lazy(() =>
  import('@embedpdf/react-pdf-viewer').then((mod) => ({ default: mod.PDFViewer })),
);

interface PdfViewerPanelProps {
  files: SessionFile[];
  onClose: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isDesktop: boolean;
}

type CapabilityPlugin<T> = { id: string; provides?: () => T };

const isDirectUrl = (value: string): boolean => /^(https?:|blob:|\/)/i.test(value);

const dataUrlToBlob = (fileData: string): Blob => {
  const comma = fileData.indexOf(',');
  const isDataUrl = fileData.startsWith('data:') && comma >= 0;
  const header = isDataUrl ? fileData.slice(0, comma) : '';
  const mimeMatch = /^data:([^;,]+)/i.exec(header);
  const mime = mimeMatch?.[1] || 'application/pdf';
  const payload = isDataUrl ? fileData.slice(comma + 1) : fileData;
  const isBase64 = !isDataUrl || /;base64/i.test(header);

  if (!isBase64) {
    return new Blob([decodeURIComponent(payload)], { type: mime });
  }

  const binary = atob(payload.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
};

export const PdfViewerPanel: React.FC<PdfViewerPanelProps> = ({
  files,
  onClose,
  isFullscreen,
  onToggleFullscreen,
  isDesktop,
}) => {
  useDocumentScrollLock(true);

  const { highlights, goToHighlight: setContextZoomTargetId, zoomTargetHighlightId } = useHighlights();

  const [currentFileIndex, setCurrentFileIndex] = useState(0);
  const currentFile = files[currentFileIndex] ?? files[0];

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isHighlightsPanelVisible, setIsHighlightsPanelVisible] = useState(true);

  const [currentPage, setCurrentPage] = useState(1);
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);

  const registryRef = useRef<PluginRegistry | null>(null);
  const cleanupRef = useRef<Array<() => void>>([]);
  const pendingPageRef = useRef<number | null>(null);

  // Convert the stored base64 PDF into a blob: URL. Direct https/blob URLs are
  // passed through. Object URLs are revoked when the file changes or on unmount.
  useEffect(() => {
    setLoadError(null);
    setObjectUrl(null);

    const raw = currentFile?.fileData || '';
    if (!raw) return;

    if (isDirectUrl(raw)) {
      setObjectUrl(raw);
      return;
    }

    let url: string | null = null;
    try {
      url = URL.createObjectURL(dataUrlToBlob(raw));
      setObjectUrl(url);
    } catch (err) {
      console.error('[PdfViewerPanel] Could not prepare PDF source', err);
      setLoadError('Could not read this PDF file.');
    }

    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [currentFile]);

  const getScroll = useCallback((): ScrollCapability | null => {
    const registry = registryRef.current;
    if (!registry) return null;
    return registry.getPlugin<CapabilityPlugin<ScrollCapability>>('scroll')?.provides?.() ?? null;
  }, []);

  const getZoom = useCallback((): ZoomCapability | null => {
    const registry = registryRef.current;
    if (!registry) return null;
    return registry.getPlugin<CapabilityPlugin<ZoomCapability>>('zoom')?.provides?.() ?? null;
  }, []);

  const getRotate = useCallback((): RotateCapability | null => {
    const registry = registryRef.current;
    if (!registry) return null;
    return registry.getPlugin<CapabilityPlugin<RotateCapability>>('rotate')?.provides?.() ?? null;
  }, []);

  const scrollToPage = useCallback(
    (pageNumber: number) => {
      const scroll = getScroll();
      if (!scroll) {
        pendingPageRef.current = pageNumber;
        return;
      }
      try {
        scroll.scrollToPage({ pageNumber, behavior: 'smooth' });
      } catch {
        // The document is still loading; apply the page once layout is ready.
        pendingPageRef.current = pageNumber;
      }
    },
    [getScroll],
  );

  const handleReady = useCallback((registry: PluginRegistry) => {
    registryRef.current = registry;

    cleanupRef.current.forEach((cleanup) => cleanup());
    cleanupRef.current = [];

    const scroll = registry.getPlugin<CapabilityPlugin<ScrollCapability>>('scroll')?.provides?.();
    const zoom = registry.getPlugin<CapabilityPlugin<ZoomCapability>>('zoom')?.provides?.();
    const rotate = registry.getPlugin<CapabilityPlugin<RotateCapability>>('rotate')?.provides?.();

    if (scroll) {
      cleanupRef.current.push(
        scroll.onPageChange((event) => {
          setCurrentPage(event.pageNumber);
        }),
      );

      const applyPendingPage = () => {
        if (pendingPageRef.current == null) return;
        const page = pendingPageRef.current;
        try {
          scroll.scrollToPage({ pageNumber: page, behavior: 'auto' });
          pendingPageRef.current = null;
        } catch {
          // Layout is not ready yet; onLayoutReady will try again.
        }
      };

      try {
        if (scroll.getTotalPages() > 0) applyPendingPage();
      } catch {
        // Document state is not ready yet; onLayoutReady will apply the page.
      }
      cleanupRef.current.push(scroll.onLayoutReady(applyPendingPage));
    }

    if (zoom) {
      cleanupRef.current.push(
        zoom.onZoomChange((event) => {
          setTransform((prev) =>
            Math.abs(prev.scale - event.newZoom) < 0.001 ? prev : { ...prev, scale: event.newZoom },
          );
        }),
      );
    }

    if (rotate) {
      cleanupRef.current.push(
        rotate.onRotateChange((event) => {
          setRotation(Number(event.rotation) || 0);
        }),
      );
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupRef.current.forEach((cleanup) => cleanup());
      cleanupRef.current = [];
      registryRef.current = null;
    };
  }, []);

  // Keep the viewer in sync when replay restores page, zoom, or rotation.
  useEffect(() => {
    const scroll = getScroll();
    if (!scroll) return;
    try {
      if (scroll.getCurrentPage() !== currentPage) {
        scroll.scrollToPage({ pageNumber: currentPage, behavior: 'auto' });
      }
    } catch {
      // Document state is not ready yet.
    }
  }, [currentPage, getScroll]);

  useEffect(() => {
    const zoom = getZoom();
    if (!zoom) return;
    try {
      if (Math.abs(zoom.getState().currentZoomLevel - transform.scale) > 0.01) {
        zoom.requestZoom(transform.scale);
      }
    } catch {
      // Document state is not ready yet.
    }
  }, [transform.scale, getZoom]);

  useEffect(() => {
    const rotate = getRotate();
    if (!rotate) return;
    try {
      if (Number(rotate.getRotation()) !== rotation) {
        rotate.setRotation(rotation as Rotation);
      }
    } catch {
      // Document state is not ready yet.
    }
  }, [rotation, getRotate]);

  const goToHighlight = useCallback(
    (highlight: PdfHighlight) => {
      if (highlight.fileIndex !== currentFileIndex) {
        pendingPageRef.current = highlight.pageIndex + 1;
        setCurrentFileIndex(highlight.fileIndex);
        return;
      }
      scrollToPage(highlight.pageIndex + 1);
    },
    [currentFileIndex, scrollToPage],
  );

  useEffect(() => {
    if (!zoomTargetHighlightId) return;
    const target = highlights.find((h) => h.id === zoomTargetHighlightId);
    if (!target) return;

    if (target.fileIndex !== currentFileIndex) {
      pendingPageRef.current = target.pageIndex + 1;
      setCurrentFileIndex(target.fileIndex);
    } else {
      scrollToPage(target.pageIndex + 1);
    }
    setContextZoomTargetId(null);
  }, [zoomTargetHighlightId, highlights, currentFileIndex, scrollToPage, setContextZoomTargetId]);

  const viewerConfig = useMemo<PDFViewerConfig | null>(() => {
    if (!objectUrl) return null;
    const baseName = currentFile?.name?.replace(/\.pdf$/i, '') || 'document';
    return {
      src: objectUrl,
      theme: {
        preference: 'dark',
        dark: {
          accent: {
            primary: '#f97316',
            primaryHover: '#ea580c',
            primaryActive: '#c2410c',
            primaryLight: 'rgba(249, 115, 22, 0.16)',
            primaryForeground: '#0b0f14',
          },
        },
      },
      // The parent header already switches between open PDFs.
      tabBar: 'never',
      // Avoid external font requests (blocked by the app CSP).
      fontFallback: null,
      fonts: { ui: null, signature: null },
      zoom: {
        minZoom: 0.1,
        maxZoom: 40,
        zoomStep: 0.25,
      },
      annotations: {
        annotationAuthor: 'LandSurv.ai',
      },
      export: {
        defaultFileName: `${baseName}-annotated.pdf`,
      },
    };
  }, [objectUrl, currentFile?.name]);

  return (
    <div
      className={`flex flex-col text-gray-200 ${
        isFullscreen ? 'fixed inset-0 z-50 bg-gray-800' : 'w-full h-full relative bg-gray-800'
      }`}
    >
      <ReplayPdfBinding
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        transform={transform}
        setTransform={setTransform}
        rotation={rotation}
        setRotation={setRotation}
        currentFileIndex={currentFileIndex}
        setCurrentFileIndex={setCurrentFileIndex}
      />
      <header className="flex-shrink-0 bg-gray-900/80 p-2 flex items-center justify-between border-b border-gray-700">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-semibold text-orange-400">PDF Reviewer</h3>
          {files.length > 1 && (
            <select
              value={currentFileIndex}
              onChange={(e) => setCurrentFileIndex(parseInt(e.target.value, 10))}
              className="bg-gray-700 text-xs p-1.5 rounded-md border border-gray-600 focus:outline-none focus:ring-1 focus:ring-orange-500 text-white max-w-[240px]"
            >
              {files.map((file, index) => (
                <option key={index} value={index}>
                  {file.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsHighlightsPanelVisible((p) => !p)}
            className={`p-2 rounded-full transition-colors ${
              isHighlightsPanelVisible ? 'bg-orange-600 hover:bg-orange-500' : 'hover:bg-gray-700'
            }`}
            title="Toggle AI Uncertainties Panel"
          >
            <ListBulletIcon className="w-5 h-5" />
          </button>
          <button
            onClick={onToggleFullscreen}
            className="p-2 rounded-full hover:bg-gray-700"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? (
              <ExitFullscreenIcon className="w-5 h-5" />
            ) : (
              <FullscreenIcon className="w-5 h-5" />
            )}
          </button>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-700" title="Close PDF Reviewer">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className={`flex-grow flex min-h-0 ${!isDesktop ? 'flex-col' : ''}`}>
        <div className="flex-1 min-w-0 h-full w-full min-h-0 overflow-hidden bg-gray-700/50">
          {loadError ? (
            <div className="flex h-full w-full items-center justify-center p-6 text-sm text-gray-300">
              {loadError}
            </div>
          ) : viewerConfig ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center text-sm text-gray-400">
                  Loading PDF viewer…
                </div>
              }
            >
              <PDFViewer
                key={objectUrl}
                className="h-full w-full min-h-0 overflow-hidden"
                config={viewerConfig}
                onReady={handleReady}
              />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6 text-sm text-gray-400">
              No PDF document is loaded.
            </div>
          )}
        </div>

        {isHighlightsPanelVisible && (
          <aside
            className={`flex-shrink-0 bg-gray-800 flex flex-col ${
              isDesktop ? 'w-64 border-l border-gray-700' : 'h-1/2 border-t border-gray-700'
            }`}
          >
            <div className="p-3 border-b border-gray-700">
              <h4 className="font-semibold text-gray-300">AI Uncertainties ({highlights.length})</h4>
            </div>
            <div className="flex-grow overflow-y-auto">
              {highlights.length > 0 ? (
                <ul className="divide-y divide-gray-700">
                  {highlights.map((h) => (
                    <li
                      key={h.id}
                      onClick={() => goToHighlight(h)}
                      className="pl-2 pr-3 py-3 hover:bg-gray-700/50 cursor-pointer border-l-4 transition-colors"
                      style={{ borderColor: h.borderColor }}
                    >
                      <p className="text-sm text-gray-300">{h.reason}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        {files[h.fileIndex]?.name} - Page {h.pageIndex + 1}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-4 text-sm text-gray-500 text-center">
                  No uncertainties flagged by the AI for this document.
                </p>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
