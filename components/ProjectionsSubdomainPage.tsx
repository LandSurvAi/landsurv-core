import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Database,
  ExternalLink,
  Globe2,
  Info,
  Layers,
  MapPin,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import { PublicSubdomainShell } from './PublicSubdomainShell.tsx';
import { APP_VERSION } from '../utils/appVersion.ts';

const quickFacts = [
  {
    icon: <MapPin className="h-5 w-5 text-cyan-300" />,
    label: 'Pennsylvania trigger',
    value: 'Act 52 of 2026',
    detail: 'Effective November 7, 2026. The state system tracks the most recent NGS State Plane system.',
  },
  {
    icon: <Globe2 className="h-5 w-5 text-emerald-300" />,
    label: 'National release',
    value: 'SPCS2022 / NATRF2022',
    detail: 'NGS beta definitions are available now; the official modernized NSRS is planned for 2027.',
  },
  {
    icon: <Ruler className="h-5 w-5 text-amber-300" />,
    label: 'Legal units',
    value: 'Meters or International Feet',
    detail: 'The International Foot is exactly 0.3048 m. The U.S. Survey Foot is superseded for the current system.',
  },
  {
    icon: <Layers className="h-5 w-5 text-violet-300" />,
    label: 'Zone model',
    value: 'Statewide + regional',
    detail: 'One statewide layer for statewide GIS; regional and low-distortion zones for engineering and surveying.',
  },
];

const notationItems = [
  {
    number: '01',
    title: 'The system',
    body: 'Name the Pennsylvania State Coordinate System. A generic “State Plane” label is not the statutory name.',
  },
  {
    number: '02',
    title: 'The zone',
    body: 'Name the zone as Statewide or regional, using the zone established by NGS under the Act.',
  },
  {
    number: '03',
    title: 'Datum + epoch',
    body: 'Name the source geodetic datum and the decimal-year epoch of the survey or coordinate derivation.',
  },
];

const frames = [
  {
    source: 'NAD83(2011)',
    sourceEpoch: '2010.00',
    target: 'NATRF2022',
    targetEpoch: '2020.00',
    method: 'NGS grid',
    note: 'The supported legacy starting point. No survey epoch is accepted for NAD83.',
  },
  {
    source: 'NAD83(HARN), NSRS2007, PA11, MA11',
    sourceEpoch: '2010.00 after conversion',
    target: 'NAD83(2011) → NATRF2022',
    targetEpoch: '2020.00',
    method: 'NADCON 5.0 + grid',
    note: 'Convert to NAD83(2011) first. These realizations do not have a survey-epoch frame.',
  },
  {
    source: 'NATRF2022 / PATRF2022 / CATRF2022 / MATRF2022',
    sourceEpoch: '2020.00',
    target: 'ITRF2020',
    targetEpoch: '2020.00',
    method: 'NGS EPP2022',
    note: 'Use the Euler Pole Parameters, not a Helmert approximation.',
  },
  {
    source: 'NAVD88 / GEOID18',
    sourceEpoch: 'Project epoch',
    target: 'NAPGD2022 / GEOID2022',
    targetEpoch: '2020.00',
    method: 'NGS geoid grid',
    note: 'Vertical and compound CRS are part of the design, not an afterthought.',
  },
];

const healthChecks = [
  {
    title: 'Zone and layer are explicit',
    body: 'The project records whether it uses the statewide layer or a regional layer, plus the NGS zone code and definition version.',
  },
  {
    title: 'Datum and epoch are separate',
    body: 'The frame reference epoch (NAD83(2011) = 2010.00, NATRF2022 = 2020.00) is never confused with the coordinate epoch of the data.',
  },
  {
    title: 'Units are unambiguous',
    body: 'Meters, International Feet, and U.S. Survey Feet are labeled independently from the projection choice. A mismatch is a warning, not a silent conversion.',
  },
  {
    title: 'Transformation provenance is attached',
    body: 'Every transformed coordinate can carry the grid, engine version, accuracy, method, and timestamp used to produce it.',
  },
  {
    title: 'Legacy is labeled, not hidden',
    body: 'SPCS83 coordinates remain valid for existing projects, but they are identified as the previous system rather than the current Pennsylvania system.',
  },
  {
    title: 'Unavailable grids fail closed',
    body: 'If the exact NGS grid is missing, the service returns GRID_UNAVAILABLE. It never silently falls back to a lower-accuracy Helmert shift.',
  },
];

const phases = [
  {
    phase: 'Specification',
    scope: 'Legislation, zone model, transformation contract, notation, edge cases, acceptance criteria, and rollout.',
    status: 'Complete',
  },
  {
    phase: 'Phase 0',
    scope: 'Extend CRS types, fix legacy aliases, add exact unit constants, and build the zone-registry ingestion path.',
    status: 'Next',
  },
  {
    phase: 'Phase 1',
    scope: 'SPCS2022 selection, statewide/regional guidance, zone lookup, and provisional labeling.',
    status: 'Planned',
  },
  {
    phase: 'Phase 2',
    scope: 'Server-authoritative grid transformation, client caching, and the Projection Health surface.',
    status: 'Planned',
  },
  {
    phase: 'Phase 3',
    scope: 'Compound vertical CRS, NAVD88 ↔ NAPGD2022, compliance exports, and full notation coverage.',
    status: 'Planned',
  },
];

const references = [
  {
    label: 'Pennsylvania Act 52 of 2026',
    href: 'https://www.palegis.us/statutes/unconsolidated/law-information/view-statute?ActNum=0052.&SessInd=0&SessYr=2026',
  },
  {
    label: 'NGS SPCS2022 zone definitions',
    href: 'https://beta.ngs.noaa.gov/SPCS/zone-definitions.shtml',
  },
  {
    label: 'NGS NATRF2022 and EPP',
    href: 'https://beta.ngs.noaa.gov/NATRF2022',
  },
  {
    label: 'NGS beta NCAT',
    href: 'https://beta.ngs.noaa.gov/NCAT',
  },
  {
    label: 'NGS new datums FAQ',
    href: 'https://beta.ngs.noaa.gov/new-datums/faq.html',
  },
  {
    label: 'LandSurv.ai documentation',
    href: 'https://documentation.landsurv.ai',
  },
];

function CombinedGridFactorDiagram() {
  return (
    <figure className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-4">
      <svg
        viewBox="0 0 460 310"
        role="img"
        aria-labelledby="cgf-diagram-title"
        className="h-auto w-full"
      >
        <title id="cgf-diagram-title">
          Schematic of the State Plane grid, the ellipsoid and the topographic surface, with the grid scale factor,
          elevation factor and height above the ellipsoid
        </title>
        <defs>
          <marker
            id="cgf-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
          </marker>
        </defs>

        <text x="30" y="78" fill="#fcd34d" fontSize="11" fontWeight="600">
          Topographic surface (ground)
        </text>
        <path d="M 30 128 Q 230 96 430 128" fill="none" stroke="#fbbf24" strokeWidth="2" strokeDasharray="6 5" />

        <text x="300" y="222" fill="#6ee7b7" fontSize="11" fontWeight="600">
          Ellipsoid ≈ sea level
        </text>
        <path d="M 30 192 Q 230 164 430 192" fill="none" stroke="#34d399" strokeWidth="2" />

        <text x="30" y="292" fill="#a5f3fc" fontSize="11" fontWeight="600">
          State Plane grid — flat map
        </text>
        <line x1="30" y1="265" x2="430" y2="265" stroke="#22d3ee" strokeWidth="2" />

        <line x1="230" y1="112" x2="230" y2="178" stroke="#94a3b8" strokeWidth="1.5" markerStart="url(#cgf-arrow)" markerEnd="url(#cgf-arrow)" />
        <text x="240" y="150" fill="#e2e8f0" fontSize="12" fontFamily="monospace">h</text>

        <line x1="90" y1="185" x2="90" y2="263" stroke="#94a3b8" strokeWidth="1.5" markerStart="url(#cgf-arrow)" markerEnd="url(#cgf-arrow)" />
        <text x="100" y="228" fill="#a5f3fc" fontSize="12" fontFamily="monospace">k</text>

        <line x1="370" y1="120" x2="370" y2="185" stroke="#94a3b8" strokeWidth="1.5" markerStart="url(#cgf-arrow)" markerEnd="url(#cgf-arrow)" />
        <text x="380" y="156" fill="#fcd34d" fontSize="12" fontFamily="monospace">e</text>

        <text x="30" y="40" fill="#94a3b8" fontSize="10">
          Schematic, not to scale
        </text>
      </svg>
      <figcaption className="mt-2 text-[11px] leading-5 text-gray-400">
        <span className="font-semibold text-cyan-300">k</span> converts grid to ellipsoid distance;{' '}
        <span className="font-semibold text-amber-300">e</span> converts ellipsoid to ground; together they are CF.
      </figcaption>
    </figure>
  );
}

export function ProjectionsSubdomainPage() {
  return (
    <PublicSubdomainShell
      eyebrow="Geodesy & Coordinate Systems"
      title="Projections, SPCS2022 & the 2027 NSRS"
      description="A practical reference for the next State Plane system, Pennsylvania Act 52, datum transformations, units, and the Projection Health model inside LandSurv.ai."
      meta={
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-300">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            projections.landsurv.ai
          </span>
          <span className="text-xs text-gray-400">Updated December 2, 2026</span>
          <span className="text-xs text-gray-500">•</span>
          <span className="text-xs text-gray-400">Platform v{APP_VERSION}</span>
          <span className="text-xs text-gray-500">•</span>
          <span className="text-xs text-amber-300">SPCS2022 remains provisional until NGS official release</span>
        </div>
      }
      contentClassName="max-w-6xl"
    >
      <div className="mb-8 rounded-2xl border border-amber-400/30 bg-amber-950/20 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold text-amber-100">This is a design reference, not a claim that every workflow is live.</p>
            <p className="mt-1 text-sm leading-6 text-amber-100/80">
              The specification and documentation are complete, and Projection Health, coordinate transformation, notation, distortion-ranked zone comparison, and the combined grid factor calculator are live in Settings → Coordinate System. NGS SPCS2022 parameters are
              still beta and may change before the official modernized NSRS release, planned for 2027.
            </p>
          </div>
        </div>
      </div>

      <section className="mb-10 grid gap-4 sm:grid-cols-2">
        {quickFacts.map(fact => (
          <div key={fact.label} className="rounded-2xl border border-white/[0.08] bg-slate-950/50 p-5">
            <div className="mb-3 flex items-center gap-2">
              {fact.icon}
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400">{fact.label}</span>
            </div>
            <p className="text-lg font-bold text-white">{fact.value}</p>
            <p className="mt-1 text-sm leading-6 text-gray-400">{fact.detail}</p>
          </div>
        ))}
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <MapPin className="mt-1 h-6 w-6 flex-shrink-0 text-cyan-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">Pennsylvania</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">Act 52 changed the legal baseline</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
              Act 52 of 2026 (HB 513) makes the most recent NGS State Plane system the Pennsylvania State Coordinate
              System. It creates a statewide layer and regional layers, permits meters or International Feet, and
              requires specific notation on land descriptions, plats, maps, and reports of survey.
            </p>
          </div>
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-3">
          {notationItems.map(item => (
            <div key={item.number} className="rounded-xl border border-cyan-400/20 bg-cyan-950/15 p-5">
              <p className="font-mono text-xs font-bold text-cyan-300">{item.number}</p>
              <h3 className="mt-2 font-bold text-white">{item.title}</h3>
              <p className="mt-1 text-sm leading-6 text-gray-400">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-5">
          <div className="flex items-start gap-3">
            <Ruler className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-300" />
            <div>
              <h3 className="font-bold text-white">Units are a legal statement, not a display preference</h3>
              <p className="mt-1 text-sm leading-6 text-gray-400">
                One International Foot is <span className="font-mono text-emerald-300">0.3048 m</span> exactly. The
                U.S. Survey Foot is <span className="font-mono text-gray-300">1200/3937 m</span> and is superseded for
                the current Pennsylvania system. LandSurv.ai keeps projection choice and display units independent, but
                labels the CRS unit and warns when a legacy U.S. Survey Foot value is paired with the new system.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <Globe2 className="mt-1 h-6 w-6 flex-shrink-0 text-emerald-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">National picture</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">SPCS2022 is a zone system, not a single projection</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
              NGS is replacing the 1983 State Plane system with roughly 953 zones across 32 layers. Every state and
              territory gets a statewide zone; many also get complete or partial multizone layers, special-use zones,
              and low-distortion alternatives. All definitions are meter-native, with International Feet as the
              supported foot unit.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-950/15 p-5">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-cyan-300" />
              <h3 className="font-bold text-white">Statewide layer</h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-gray-400">
              One zone per state or territory. Best for statewide GIS, mapping, and datasets that cross regional
              boundaries. Distortion is generally higher than a regional zone.
            </p>
          </div>
          <div className="rounded-xl border border-violet-400/20 bg-violet-950/15 p-5">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-violet-300" />
              <h3 className="font-bold text-white">Regional / low-distortion layers</h3>
            </div>
            <p className="mt-2 text-sm leading-6 text-gray-400">
              Smaller zones for engineering and surveying where grid-to-ground distortion matters. The user chooses
              the layer based on the project, not a single app-wide default.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-white/[0.08] bg-slate-900/50 p-5 text-sm leading-6 text-gray-400">
          <span className="font-semibold text-gray-200">Important:</span> NGS zone codes are six digits and are
          one-to-one with a set of parameters. A parameter or extent change forces a new code. LandSurv.ai treats the
          NGS code as the stable identifier and leaves EPSG nullable until an authoritative record exists.
        </div>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <Ruler className="mt-1 h-6 w-6 flex-shrink-0 text-cyan-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">Grid ↔ ground</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">The combined grid factor is k × e</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
              A State Plane coordinate is a flat-map measurement. The same line measured on the ground is slightly
              different, because the projection distorts distance and the site sits above the ellipsoid. Surveyors
              correct for both at once with the combined grid factor, then carry that factor into CAD, Carlson or a
              deed check.
            </p>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <CombinedGridFactorDiagram />
          <div className="space-y-3">
            <div className="rounded-xl border border-cyan-400/20 bg-cyan-950/15 p-5">
              <p className="font-mono text-lg font-bold text-cyan-200">CF = k × e</p>
              <p className="mt-2 text-sm leading-6 text-gray-400">
                <span className="font-semibold text-gray-200">k</span> is the grid scale factor the projection puts
                at that point. <span className="font-semibold text-gray-200">e = R / (R + h)</span> is the elevation
                factor, with R the ellipsoid radius at the latitude and h the height above the ellipsoid.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-5">
              <p className="font-mono text-sm text-gray-200">Ground = Grid ÷ CF</p>
              <p className="mt-1 font-mono text-sm text-gray-200">Grid = Ground × CF</p>
              <p className="mt-2 text-xs leading-5 text-gray-400">
                A factor below 1.0 means the grid understates the ground distance. At −50 ppm, one mile is about
                0.26 ft short on the grid.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-950/10 p-5">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
            <div>
              <p className="text-sm font-semibold text-amber-100">A coordinate alone cannot produce the combined factor</p>
              <p className="mt-1 text-sm leading-6 text-amber-100/75">
                Easting and northing identify the zone and the point, which fixes k from the projection equations.
                They carry no height, so e needs one more input: a field elevation, a design elevation, or a DEM
                lookup. USGS 3DEP supplies a bare-earth NAVD88 orthometric height; using it directly as an ellipsoid
                height carries a geoid difference of roughly 5 ppm in Pennsylvania.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto rounded-xl border border-white/[0.08]">
          <table className="w-full text-left text-xs sm:text-sm">
            <caption className="border-b border-white/[0.08] bg-slate-900/90 px-4 py-3 text-left text-xs text-gray-400">
              Worked example — Philadelphia, PA South (EPSG:2272), k = 0.99999704
            </caption>
            <thead className="border-b border-white/[0.08] bg-slate-900/70 text-gray-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Elevation</th>
                <th className="px-4 py-3 font-semibold">Elevation factor e</th>
                <th className="px-4 py-3 font-semibold">Combined CF</th>
                <th className="px-4 py-3 font-semibold">Distortion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] bg-slate-950/40 font-mono">
              {[
                ['0 ft', '1.00000000', '0.99999704', '−3.0 ppm'],
                ['350 ft', '0.99998326', '0.99998031', '−19.7 ppm'],
                ['1,000 ft', '0.99995219', '0.99994923', '−50.8 ppm'],
                ['2,000 ft', '0.99990438', '0.99990142', '−98.6 ppm'],
              ].map(row => (
                <tr key={row[0]}>
                  {row.map((cell, index) => (
                    <td key={cell} className={`px-4 py-2.5 ${index === 2 ? 'text-cyan-300' : 'text-gray-300'}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs leading-5 text-gray-500">
          One mile of grid distance is 5,280 ft; at −19.7 ppm the ground distance is 5,280.104 ft. The factor is a
          point value: on a long boundary, compute it at the centroid or at each corner and report the spread rather
          than implying one number covers the parcel.
        </p>

        <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-950/10 p-4 text-sm leading-6 text-emerald-100/80">
          <CheckCircle2 className="mr-1 inline h-4 w-4" />
          Live in the app: Settings → Coordinate System → Projection Health computes k, e, CF, the ppm, and the
          grid-to-ground distance, with an optional USGS 3DEP elevation lookup for the project point.
        </div>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <Database className="mt-1 h-6 w-6 flex-shrink-0 text-violet-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">Transformation design</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">Server-authoritative, grid-based, and auditable</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
              High-accuracy datum transformation is not a browser-only proj4 call. The design uses an authoritative
              backend that selects the correct NGS grid, applies it, and returns accuracy and provenance. The client
              caches results and a regional grid for offline field work, with a clear label when the exact grid is not
              available.
            </p>
          </div>
        </div>

        <div className="mb-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-5">
            <CheckCircle2 className="h-5 w-5 text-emerald-300" />
            <h3 className="mt-2 font-bold text-white">Correct frame first</h3>
            <p className="mt-1 text-sm leading-6 text-gray-400">
              HARN, NSRS2007, PA11, and MA11 convert to NAD83(2011) before the 2022 transformation. They do not carry a
              survey epoch.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-5">
            <ShieldCheck className="h-5 w-5 text-cyan-300" />
            <h3 className="mt-2 font-bold text-white">Fail closed</h3>
            <p className="mt-1 text-sm leading-6 text-gray-400">
              If the exact grid is missing, return <span className="font-mono text-cyan-300">GRID_UNAVAILABLE</span>.
              Never silently substitute a Helmert shift.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-5">
            <BookOpen className="h-5 w-5 text-amber-300" />
            <h3 className="mt-2 font-bold text-white">NCAT is a reference</h3>
            <p className="mt-1 text-sm leading-6 text-gray-400">
              Beta NCAT currently performs SPCS2022 conversions only. It is a validation tool, not a production
              transformation API.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-slate-900/90">
          <div className="flex items-center justify-between border-b border-white/[0.06] bg-slate-950/80 px-4 py-2 text-xs text-gray-400">
            <span className="font-mono uppercase">Transformation contract</span>
            <span className="italic">Illustrative zone code</span>
          </div>
          <pre className="overflow-x-auto p-4 text-xs leading-6 text-gray-200 sm:text-sm">
            <code>{`POST /api/spcs/transform
{
  "source": { "epsg": 2272, "datum": "NAD83(2011)", "referenceEpoch": 2010.0, "epoch": 2010.0 },
  "target": { "zoneCode": "421001", "datum": "NATRF2022", "referenceEpoch": 2020.0, "epoch": 2026.5 },
  "points": [{ "id": "1", "e": 2500000.123, "n": 150000.456, "h": 350.25 }]
}`}</code>
          </pre>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          The zone code is illustrative. Pennsylvania's actual regional codes must come from the NGS zone-definition
          table; do not hardcode this value.
        </p>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-5 flex items-start gap-3">
          <Compass className="mt-1 h-6 w-6 flex-shrink-0 text-cyan-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">Supported frames</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">Reference epoch vs coordinate epoch</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-400">
              A frame's reference epoch is a property of the frame. A coordinate epoch is a property of the data. The
              engine keeps them separate so a 2026 survey on NATRF2022 is not confused with the frame's 2020.00
              reference epoch.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-white/[0.08] bg-slate-900/90 text-gray-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Method</th>
                <th className="px-4 py-3 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] bg-slate-950/40">
              {frames.map(frame => (
                <tr key={`${frame.source}-${frame.target}`}>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-gray-200">{frame.source}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-gray-500">{frame.sourceEpoch}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-cyan-300">{frame.target}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-gray-500">{frame.targetEpoch}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-400">{frame.method}</td>
                  <td className="px-4 py-3 text-gray-400">{frame.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-5 flex items-start gap-3">
          <ShieldCheck className="mt-1 h-6 w-6 flex-shrink-0 text-emerald-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">Projection Health</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">Six checks a reviewer can read in 30 seconds</h2>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {healthChecks.map(check => (
            <div key={check.title} className="rounded-xl border border-white/[0.08] bg-slate-900/50 p-4">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-300" />
                <div>
                  <h3 className="text-sm font-bold text-white">{check.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-gray-400">{check.body}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10 rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-5 flex items-start gap-3">
          <Layers className="mt-1 h-6 w-6 flex-shrink-0 text-violet-300" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">Implementation status</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">The spec is complete; runtime work is phased</h2>
          </div>
        </div>
        <div className="space-y-3">
          {phases.map(item => (
            <div key={item.phase} className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-slate-900/50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-white">{item.phase}</p>
                <p className="mt-1 text-xs leading-5 text-gray-400">{item.scope}</p>
              </div>
              <span
                className={`inline-flex w-fit flex-shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                  item.status === 'Complete'
                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : item.status === 'Next'
                    ? 'border-cyan-400/30 bg-cyan-500/15 text-cyan-300'
                    : 'border-white/[0.1] bg-white/[0.04] text-gray-400'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-cyan-400/20 bg-cyan-950/15 p-4 text-sm leading-6 text-cyan-100/80">
          <Info className="mr-1 inline h-4 w-4" />
          Existing SPCS83 projects remain readable. The migration adds optional CRS metadata, preserves legacy 27xxx
          codes as aliases, and labels the old system as the previous Pennsylvania system rather than rewriting project
          history.
        </div>
      </section>

      <section className="rounded-2xl border border-white/[0.08] bg-slate-950/45 p-6 sm:p-8">
        <div className="mb-4 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-cyan-300" />
          <h2 className="text-xl font-extrabold text-white">Primary references</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {references.map(reference => (
            <a
              key={reference.href}
              href={reference.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-slate-900/50 px-4 py-3 text-sm text-gray-300 transition hover:border-cyan-400/40 hover:text-white"
            >
              <span>{reference.label}</span>
              <ExternalLink className="h-4 w-4 flex-shrink-0 text-gray-500" />
            </a>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <ArrowRight className="h-3.5 w-3.5" />
          <span>For platform guides, see</span>
          <a href="https://documentation.landsurv.ai" className="font-semibold text-cyan-300 hover:text-cyan-200">
            documentation.landsurv.ai
          </a>
          <span>·</span>
          <span>Release history at</span>
          <a href="https://release.landsurv.ai" className="font-semibold text-cyan-300 hover:text-cyan-200">
            release.landsurv.ai
          </a>
        </div>
      </section>
    </PublicSubdomainShell>
  );
}

export default ProjectionsSubdomainPage;
