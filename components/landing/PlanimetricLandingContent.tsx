import React, { useEffect } from 'react';
import { MapIcon } from '../icons.tsx';

/**
 * Public landing page for planimetric.landsurv.ai.
 *
 * The extraction service is still being built, so the copy describes the
 * planned v1 workflow rather than implying that production jobs are live.
 */
export const PlanimetricLandingContent: React.FC = () => {
  useEffect(() => {
    const schemas = [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Planimetric',
        description:
          'LandSurv.ai planimetric feature extraction for turning aerial imagery into reviewed, CAD-ready building, road, driveway, sidewalk, and tree-canopy vectors.',
        url: 'https://planimetric.landsurv.ai',
        image: 'https://landsurv.ai/favicon-512.png',
        brand: { '@type': 'Brand', name: 'LandSurv.ai' },
        manufacturer: { '@type': 'Organization', name: 'LandSurv.ai', url: 'https://landsurv.ai' },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'LandSurv.ai', item: 'https://landsurv.ai' },
          { '@type': 'ListItem', position: 2, name: 'Planimetric', item: 'https://planimetric.landsurv.ai' },
        ],
      },
    ];

    schemas.forEach((schema) => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    });

    return () => {
      document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
        const text = script.textContent || '';
        if (text.includes('planimetric.landsurv.ai')) {
          script.parentNode?.removeChild(script);
        }
      });
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-900/50 to-emerald-900/40 p-6">
        <MapIcon className="h-20 w-20 flex-shrink-0 text-cyan-400" />
        <div>
          <h3 className="text-3xl font-bold text-cyan-400">Planimetric</h3>
          <p className="mt-1 text-lg text-gray-300">
            Aerial imagery in. CAD-ready planimetric features out.
          </p>
          <p className="mt-2 text-sm text-gray-400">
            Extract, review, and export building footprints, roads, driveways, sidewalks, and tree
            canopy from current aerial imagery.
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-amber-500/30 bg-amber-900/10 p-4">
        <h4 className="text-base font-semibold text-amber-300">In development</h4>
        <p className="mt-1 text-sm text-gray-300">
          Planimetric is being built in phases. This page describes the planned v1 workflow; the
          extraction and review workspace will be announced here when it opens.
        </p>
      </section>

      <section>
        <p className="leading-relaxed text-gray-300">
          Planimetric is the LandSurv.ai workflow for survey and civil teams that need current
          planimetric geometry from aerial imagery. Define an area of interest, run a multi-class
          extraction, review the confidence-scored candidates, and bring cleaned vectors into the
          project without hand-tracing every feature.
        </p>
      </section>

      <section>
        <h4 className="mb-4 text-xl font-semibold text-gray-100">Planned v1 capabilities</h4>
        <ul className="space-y-4">
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">▣</span>
            <div>
              <strong className="text-gray-100">Five feature classes plus background</strong>
              <p className="text-sm text-gray-400">
                Building footprints, roads, driveways, sidewalks, and tree canopy are extracted
                separately, so each class can be reviewed and exported on its own layer.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">◎</span>
            <div>
              <strong className="text-gray-100">Confidence-aware review</strong>
              <p className="text-sm text-gray-400">
                Every candidate carries a confidence score. Low-confidence features stay in the
                layer with a{' '}
                <code className="rounded bg-gray-800 px-1 py-0.5 text-xs text-cyan-300">needs_review</code>{' '}
                flag instead of being silently discarded.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">⌗</span>
            <div>
              <strong className="text-gray-100">Regularized geometry</strong>
              <p className="text-sm text-gray-400">
                Clean right angles and parallel edges, handle arcs and circles where appropriate, and
                remove slivers, duplicate vertices, and self-intersections before export.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">⇄</span>
            <div>
              <strong className="text-gray-100">Topology cleanup</strong>
              <p className="text-sm text-gray-400">
                Close polygons, snap shared edges, resolve overlaps and gaps, and derive road edge
                lines and centerlines alongside the polygon layers.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">CRS</span>
            <div>
              <strong className="text-gray-100">Project-CRS integrity</strong>
              <p className="text-sm text-gray-400">
                Work in the project coordinate system rather than a forced web-mercator frame. Area
                and length filters use projected units, and exports preserve the project CRS.
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="text-xl text-cyan-400">↧</span>
            <div>
              <strong className="text-gray-100">CAD and GIS export</strong>
              <p className="text-sm text-gray-400">
                Export GeoJSON, GeoParquet, or DXF with layer names and feature attributes intact,
                or keep the job inside a portable .lsvz project archive.
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section>
        <h4 className="mb-3 text-xl font-semibold text-gray-100">Designed for</h4>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4">
            <h5 className="mb-2 font-semibold text-cyan-400">Existing-conditions mapping</h5>
            <p className="text-sm text-gray-400">
              Build a current base map of buildings, pavement, driveways, walks, and canopy for site
              and corridor work.
            </p>
          </div>
          <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4">
            <h5 className="mb-2 font-semibold text-cyan-400">Pavement and access inventories</h5>
            <p className="text-sm text-gray-400">
              Separate roads, driveways, and sidewalks into consistent layers for exhibits,
              quantities, and agency submittals.
            </p>
          </div>
          <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4">
            <h5 className="mb-2 font-semibold text-cyan-400">Canopy and impervious exhibits</h5>
            <p className="text-sm text-gray-400">
              Review tree-canopy and pavement extents as editable polygons rather than raster
              overlays.
            </p>
          </div>
          <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4">
            <h5 className="mb-2 font-semibold text-cyan-400">CAD base-map preparation</h5>
            <p className="text-sm text-gray-400">
              Export cleaned geometry to DXF with layer names and attributes ready for drafting and
              review.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-gray-700 bg-gray-900/50 p-4">
        <h4 className="text-lg font-semibold text-cyan-300">Review is part of the workflow</h4>
        <p className="mt-1 text-sm text-gray-300">
          Planimetric produces candidate geometry, not a boundary survey, title opinion, or
          construction document. A licensed professional must review the features and verify
          boundary, ownership, and design decisions before relying on them.
        </p>
      </section>

      <section>
        <h4 className="mb-3 text-xl font-semibold text-gray-100">Availability</h4>
        <p className="text-gray-300">
          The public page will be updated when the extraction and review workspace opens. In the
          meantime, the{' '}
          <a
            href="https://civildrafter.landsurv.ai"
            className="font-semibold text-cyan-400 hover:underline"
          >
            Civil Drafter agent
          </a>{' '}
          covers related drafting and vector workflows.
        </p>
      </section>
    </div>
  );
};

export default PlanimetricLandingContent;
