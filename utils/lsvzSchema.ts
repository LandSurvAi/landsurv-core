/**
 * Single source of truth for the .lsvz manifest schema documentation.
 *
 * HOW THIS STAYS IN SYNC WITH THE REAL SessionState
 * --------------------------------------------------
 * The `LSVZ_SCHEMA` constant below is checked at compile time against the
 * real `SessionState` type via a `satisfies` clause: every key listed here
 * must be a real key of SessionState, and every key of SessionState (minus
 * the ones declared internal in `INTERNAL_KEYS`) must appear here. If a
 * developer adds a new field to SessionState without documenting it, the
 * TypeScript build fails in this file — they can't silently grow the .lsvz
 * scope without acknowledging it in the public spec.
 *
 * The LsvzDocumentationContent component renders this schema directly, so
 * the documentation page, the lsvz.landsurv.ai landing, and any AI assistant
 * citing it all see the same up-to-date field list.
 */

import type { SessionState } from '../types';

// .lsvz spec version — bump on backwards-incompatible manifest/schema
// changes, and update LSVZ_SPEC_RELEASE to the publication date (ISO 8601).
// Additive fields under existing groups DO NOT require a bump because the
// schema is compile-time-checked against SessionState and rendered live. A new
// top-level group or a semantic contract change is a minor-version release.
export const LSVZ_SPEC_VERSION = '1.6';
export const LSVZ_SPEC_RELEASE = '2026-12-06';

// Fields that are saved for restore-on-load but aren't part of the publicly
// documented .lsvz schema (chat histories listed separately to keep the
// schema readable). If you add a private field, add it here too.
type InternalKeys = never;

/** Grouping used to render the docs into readable sections. */
export type LsvzGroupId =
  | 'top'
  | 'context'
  | 'files'
  | 'geometry'
  | 'mapping'
  | 'stakeout'
  | 'pdf'
  | 'cacp'
  | 'fieldbook'
  | 'redline'
  | 'chat'
  | 'training'
  | 'scene'
  | 'ui';

export interface LsvzField<K extends keyof SessionState = keyof SessionState> {
  /** Key of SessionState. */
  key: K;
  /** One-line human description. */
  description: string;
  /** Example value string shown in the example manifest. */
  example: string;
}

export interface LsvzGroup {
  id: LsvzGroupId;
  title: string;
  description: string;
  fields: readonly LsvzField[];
}

// ----------------------------------------------------------------------------
// THE SCHEMA  (edit this when SessionState changes)
// ----------------------------------------------------------------------------
export const LSVZ_SCHEMA = [
  {
    id: 'top',
    title: 'Top-level metadata',
    description: 'Always present at the root of manifest.json.',
    fields: [
      { key: 'version',  description: 'App version string that wrote the file (date-based YY.MM.DD.xx since v26.x).',
        example: '"26.12.18.01"' },
      { key: 'savedAt',  description: 'ISO timestamp of when the .lsvz was packaged.',
        example: '"2026-11-12T15:30:00.000Z"' },
      { key: 'sessionMetadata', description: 'Optional save provenance metadata: author, note, exportFileName, exportedByAgent, and filename segment toggles.',
        example: '{ "author": "Jane Doe", "note": "60% QA package", "exportFileName": "landsurvai_session.lsvz" }' },
    ],
  },
  {
    id: 'context',
    title: 'User & project context',
    description: 'Per-user preferences and the high-level job metadata.',
    fields: [
      { key: 'settings', description: 'App settings: theme, projection (state/zone/EPSG), selectable linear units, point labeling style, CACP notification toggles, NTRIP credentials, cut-sheet defaults, etc.',
        example: '{ "theme": "dark", "projection": { "state":"...", "epsg":"..." }, "pointLabeling": { "style":"numeric", "prefix":"", "nextNumber":1 }, "ntrip": { ... } }' },
      { key: 'jobInfo',  description: 'Job header: name, number, client, surveyor, datum, etc.',
        example: '{ "jobName":"...", "jobNo":"...", "client":"...", "surveyor":"..." }' },
    ],
  },
  {
    id: 'files',
    title: 'Source & generated files',
    description: 'Original uploads and anything the agents produced. Binary content is base64-encoded inline (small files) or referenced as a sibling entry in the ZIP (large files).',
    fields: [
      { key: 'rawFile',         description: 'Surveyor RAW file.',                                   example: '{ "name":"job123.raw", "content":"..." }' },
      { key: 'deedFile',        description: 'Single deed PDF.',                                     example: '{ "name":"parcel_a.pdf", "content":"..." }' },
      { key: 'planFiles',       description: 'Civil-plan PDF set.',                                  example: '[ { "name":"C-101.pdf", "content":"..." } ]' },
      { key: 'dxfFile',         description: 'Uploaded DXF.',                                        example: '{ "name":"topo.dxf", "content":"..." }' },
      { key: 'clFile',          description: 'Centerline .cl file.',                                 example: '{ "name":"alignment.cl", "content":"..." }' },
      { key: 'gisFile',         description: 'GIS upload (GeoJSON / shapefile bundle).',             example: '{ "name":"parcels.geojson", "content":"..." }' },
      { key: 'imageFiles',      description: 'Site photos with tags.',                               example: '[ { "name":"IMG_01.jpg", "fileData":"...", "tags":["control_point"] } ]' },
      { key: 'pdfViewerFiles',  description: 'Arbitrary PDFs opened in the PDF viewer.',             example: '[ { "name":"reference.pdf", "content":"..." } ]' },
      { key: 'generatedFiles',  description: 'Anything an agent produced (DXF export, report, etc.).', example: '[ ... ]' },
      { key: 'floodFirmette',   description: 'Cached FEMA FIRMETTE image for the last flood query area. Stores the NFHL MapServer export URL, WGS84 bbox, fetch timestamp, and optionally a base64 PNG data URL for offline use.',
        example: '{ "url":"https://hazards.fema.gov/.../export?bbox=...", "bbox":"-80.1,25.4,-80.0,25.5", "fetchedAt":"2026-05-19T...", "imageDataUrl":"data:image/png;base64,..." }' },
      { key: 'standardsComplianceControlFile',  description: 'Primary control/reference standard PDF for Standards Compliance auditing (legacy single-file field).', example: '{ "name":"cad_standards.pdf", "content":"..." }' },
      { key: 'standardsComplianceControlFiles', description: 'Array of reference/control standard PDFs used by the Standards Compliance Agent.', example: '[ { "name":"cad_standards.pdf", "content":"..." } ]' },
      { key: 'standardsComplianceSubjectFile',  description: 'Subject drawing/plan PDF audited by the Standards Compliance Agent.', example: '{ "name":"sheet_c101.pdf", "content":"..." }' },
    ],
  },
  {
    id: 'geometry',
    title: 'Geometry & drafting',
    description: 'Everything that lives on the drawing canvas.',
    fields: [
      { key: 'pointLists',        description: 'All point lists, one per source (uploaded, deed-derived, generated, etc.).',  example: '[ ... ]' },
      { key: 'lines',             description: 'SurveyLines — boundary, contour, flood, parcel, road, etc.',                  example: '[ ... ]' },
      { key: 'centerlines',       description: 'Horizontal alignments with PIs and curves.',                                  example: '[ ... ]' },
      { key: 'timeline',          description: 'Feature timeline and sketch groups. Stores one baseline canvas snapshot plus per-feature entity deltas; in-memory per-step snapshots are not written. Optional for older files.', example: '{ "schemaVersion":1, "baselineSnapshot":{ ... }, "features":[ { "id":"tl-...", "kind":"sketch", "label":"Sketch 1", "deltas":[ ... ] } ], "cursorFeatureId":"tl-...", "sketchCounter":1 }' },
      { key: 'boundaryFiles',     description: 'Saved deed parcels with bearings/distances, POB info, parcel/owner metadata, per-tract canvas bearing-label mode (`bearingLabelMode`: deed / rotated / both), drawn point/line ids, and post-Draft transform snapshot (`bakedTransform`) so amber-overlay edits round-trip correctly across saves.', example: '[ ... ]' },
      { key: 'deedBatchJob',      description: 'Multi-deed batch-processing job: per-file status pipeline (queued → extracting → summarizing → summarized → parsed → matched → aligned → completed), deed summaries, top parcel-match results, alignment decisions, and pre-align transform snapshots so batch workflows resume across save/load.',
        example: '{ "id":"batch-1", "label":"...", "status":"running", "files":[ ... ], "totalFiles":4, "processedFiles":2, "failedFiles":0 }' },
      { key: 'closureReports',    description: 'COGO closure reports keyed to boundary files.',                               example: '[ ... ]' },
      { key: 'contourLabels',     description: 'User-placed contour elevation labels.',                                       example: '[ ... ]' },
      { key: 'contourGenerations', description: 'Named ContourGeneration objects (v26.05.19.3). Each stores IsoPaths (mathematical representation of contour polylines), generation settings, display options, and optional ESRI blend state. Supports multiple generations simultaneously, auto-regeneration when survey points change, and ESRI/State blend for inside/outside inclusion boundary.',
        example: '[ { "id":"gen-1", "name":"Survey 2ft (Gen 1)", "createdAt":"...", "lastGeneratedAt":"...", "settings":{...}, "activeInclusionBoundaryId":null, "pointCount":142, "isoPaths":[{"elevation":100,"isMajor":true,"vertices":[...]}], "labels":[...], "visible":true, "esriBlendEnabled":false } ]' },
      { key: 'generationBlocks', description: 'Non-destructive provenance blocks for FEMA and SSURGO output (v26.11.08). Each stores the query mode/description/bbox, clipping and BFE options, result counts, and member line/area ids so double-clicking generated linework reopens the source tool and its parameters without exploding or editing geometry. Contours continue to use contourGenerations.',
        example: '[ { "id":"fema-...", "kind":"flood", "name":"FEMA Flood — ...", "createdAt":"...", "parameters":[...], "query":{ "mode":"inclusion", "bbox":[...], "clippedToBoundary":true }, "lineIds":[...], "areaIds":[...] } ]' },
      { key: 'tinSurfaces',       description: 'Triangulated Irregular Networks derived from contours / points.',             example: '[ ... ]' },
      { key: 'steepSlopeRuns',    description: 'Saved steep-slope analysis runs keyed to TIN surfaces: run settings, per-triangle slope-band assignments, connected-component summaries (elevation span, linear span, kept flag), and analyzed/kept/removed triangle counts.',
        example: '[ { "id":"run-1", "name":"25% Ordinance", "createdAt":"...", "settings":{...}, "sourceTinId":"tin-1", "analyzedTriangleCount":1204, "keptTriangleCount":211, "removedTriangleCount":993, "components":[...], "triangles":[...] } ]' },
      { key: 'roadCorridors',     description: 'Saved Roading Agent road models: mode ("road-model" | legacy "existing-synthesis" | "corridor-design"), required linked centerlineId baseline, RoadTypicalSection parameters (lane count/width, crown %, curb & gutter, sidewalk, ROW width, station interval, design grade %), parametric associationIds owned by the model, cul-de-sac/fillet radii, and generated point/line ids. Associated linework is regenerated when the baseline changes.',
        example: '[ { "id":"road-1", "name":"Main St Road Model", "mode":"road-model", "centerlineId":"cl-1", "typicalSection":{"laneCount":2,"laneWidthFt":12,"crownSlopePct":2,"includeCurbAndGutter":true,"curbWidthFt":0.5,"gutterWidthFt":1.5,"includeSidewalk":true,"sidewalkWidthFt":5,"sidewalkOffsetFt":4,"rowWidthFt":50,"stationIntervalFt":50}, "associationIds":["assoc-cl-..."], "drawnPointIds":[], "drawnLineIds":[], "createdAt":"...", "updatedAt":"..." } ]' },
      { key: 'roadObjects',       description: 'First-class road objects: deterministic id, baseline id/name/begin station/signature, linked road-model id, typical-section snapshot, linework ids, elevation-source preferences, existing and design profiles (absolute-station samples with source/gaps), one cross-section set (interval + critical stations, ground + design template + utility hooks), typed consumer links, station/offset attachments, status/issues, and the input signature of the last extraction.',
        example: '[ { "id":"roadobj-cl-1", "schemaVersion":1, "name":"Main St", "baselineId":"cl-1", "baselineName":"Main St CL", "roadModelId":"road-model-...", "status":"live", "existingProfile":{...}, "designProfile":{...}, "crossSections":{...}, "links":[...], "attachments":[...] } ]' },
      { key: 'roadAcceptanceRecords', description: 'Per-turn road acceptance audit history for the Civil Drafter and Roading Agent: pass-1 corridor summary, derived per-corridor tolerances, each turn\'s gate count/score/coverage/width drift/verdict, critic verdict, frame labels (never image bytes), committed turn, verified flag and remaining red-gate defects. Capped at the newest 20 runs.',
        example: '[ { "id":"ra-2026-11-12T18-42-10Z", "createdAt":1700000000000, "agent":"CIVIL_DRAFTER", "requestText":"draw the roads", "passOne":{ "corridors":1, "sections":21, "totalLengthFt":135, "medianWidthFt":30.4 }, "tolerances":[ { "corridorId":"R1", "widthTolFt":2.1, "gapTolFt":15, "endpointTolFt":10 } ], "turns":[ { "turn":1, "source":"initial", "gatesPassed":7, "gatesApplicable":10, "score":72 } ], "committedTurn":2, "verified":true, "remainingDefects":[] } ]' },
      { key: 'streetLabels',      description: 'Street-name text labels aligned to road bearings, derived from OpenStreetMap/Google road geometry within the inclusion boundary. Each stores world x/y, name text, and rotation angle.',
        example: '[ { "x":1000.0, "y":2000.0, "text":"Main Street", "angle":12.5 } ]' },
      { key: 'parcelLabels',      description: 'GIS parcel centroid labels rendered as styled "N/F [OWNER]" annotation text (not survey points). Each carries parcel id, owner of record, deed book/page, block/unit, and world position/rotation.',
        example: '[ { "id":"pl-1", "x":1000.0, "y":2000.0, "angle":0, "parcelId":"12-34-567", "owner":"SMITH, J", "deedBook":"1234", "deedPage":"56" } ]' },
      { key: 'parcels',           description: 'First-class Parcel records. Each record combines the parcel boundary (rings, centroid, area, canvas line ids) with ownership, legal description, assessed/market/taxable values, taxes, latest sale and sale history, characteristics, the complete raw attributes from the parcel GIS layer, joined CAMA/assessor attributes, and provenance for every source (parcel-gis | assessor | scout | deed | user). This is the authoritative object LSAI queries for landowner lists and parcel-data summaries; it is not just linework.',
        example: '[ { "id":"parcel-montco-pa-3", "parcelId":"160013876004", "owner":"N/F ELITE HOME RESTORATION & MANAGEMENT", "boundary":{ "rings":[ { "vertices":[ {"x":1000,"y":2000}, {"x":1100,"y":2000}, {"x":1100,"y":2100} ] } ], "centroid":{"x":1050,"y":2050}, "areaSqUnits":10000 }, "ownerInfo":{ "name":"N/F ELITE HOME RESTORATION & MANAGEMENT", "mailingAddress":"..." }, "legal":{ "description":"LOT 12 BLOCK 4", "lot":"12", "block":"4", "subdivision":"...", "acreage":0.23 }, "values":{ "assessed":182400, "market":210000, "currency":"USD" }, "taxes":{ "annual":4821.22, "year":2026, "status":"current" }, "latestSale":{ "date":"2023-05-12", "price":195000 }, "attributes":{ "TAXPIN":"160013876004", "OWNER1":"ELITE HOME RESTORATION & MANAGEMENT" }, "enrichmentAttributes":{ "ASSESSED_VALUE":182400, "ANNUAL_TAX":4821.22 }, "sources":[ { "kind":"parcel-gis", "label":"Montgomery County, PA", "url":"https://gis.montcopa.org/...", "fetchedAt":"2026-11-18T..." }, { "kind":"scout", "label":"County CAMA", "url":"https://...", "fetchedAt":"2026-11-18T..." } ], "fetchedAt":"2026-11-18T...", "history":[ { "type":"sale", "date":"2023-05-12", "price":195000 } ] } ]' },
      { key: 'areaLabels',        description: 'Centroid annotations for FEMA flood zones and SSURGO soil map units, including their generation block id so the source fetch can be reopened.',
        example: '[ { "id":"fema-flood-label-1", "generationId":"fema-...", "x":1000.0, "y":2000.0, "angle":0, "lines":["FEMA ZONE AE"], "category":"flood-zones", "source":"fema-flood" } ]' },
      { key: 'floodAreas',        description: 'Closed FEMA NFHL polygons retained for live hatch/annotation rebuilding. Each area carries its source generation block id and attributes (zone, BFE, SFHA).',
        example: '[ { "id":"fema-area-1", "generationId":"fema-...", "source":"fema-flood", "layer":"FEMA-FLOOD-AE", "loops":[...], "centroid":{...}, "labelLines":[...], "attributes":{...} } ]' },
      { key: 'soilAreas',         description: 'Closed SSURGO soil map-unit polygons retained for live hatch/annotation rebuilding. Each area carries its source generation block id and attributes (mukey, musym, muname).',
        example: '[ { "id":"ssurgo-area-1", "generationId":"soils-...", "source":"ssurgo-soils", "layer":"SOILS-HgB", "loops":[...], "centroid":{...}, "labelLines":[...], "attributes":{...} } ]' },
      { key: 'annotationTextStyles', description: 'Named annotation text styles used by generated labels and manual canvas text: font family, height, width factor, oblique, case, line spacing, color, and Leroy size.',
        example: '[ { "id":"style-1", "name":"Annotative Standard", "fontFamily":"Arial", "bold":false, "italic":false, "height":0.1, "widthFactor":1, "oblique":0, "textCase":"original", "lineSpacing":1.2 } ]' },
      { key: 'activeAnnotationTextStyle', description: 'Name of the annotation text style applied to newly placed canvas text.', example: '"Annotative Standard"' },
      { key: 'markupPen', description: 'Unsent Markup Pen ink only. World-coordinate strokes drawn to explain a drafting request; never CAD geometry, never exported, and cleared after a completed agent turn.', example: '{ "strokes":[ { "id":"ink-1", "kind":"freehand", "semantic":"change", "color":"#F43F5E", "points":[{"easting":100,"northing":200}], "bounds":{...}, "length":42.1 } ], "tool":"pen", "semantic":"change", "armed":false }' },
      { key: 'textAnnotations', description: 'First-class canvas text entities (manual notes and generated point labels), including position, rotation, style, category, leader, masking, and visibility.',
        example: '[ { "id":"text-1", "text":"NOTE", "x":1000.0, "y":2000.0, "angle":0, "categoryId":"manual-text" } ]' },
      { key: 'annotationCategories', description: 'Per-category annotation rendering styles (boundary, callout, roads, contour-labels, property-owners, plus user-defined ids): font family, color, scale, bold/italic, text case, line spacing, visibility, existing-feature italic/scale overrides, and optional shared CAD Manager text style binding.',
        example: '[ { "id":"roads", "label":"Roads", "scale":1.0, "color":"#60a5fa", "fontFamily":"Arial", "bold":true, "italic":false, "visible":true, "existingItalic":true, "existingScale":0.25 } ]' },
      { key: 'draftingStyleLibrary', description: 'Drafting Style Library — user-trained Civil Drafter conventions, one entry per feature type (roads, buildings, utilities, …). Each stores a free-text convention description (verbatim-injected into the Civil Drafter system prompt), optional example DXF content with extracted layers, per-layer annotations, and reference images.',
        example: '[ { "id":"dsl-1", "name":"Roads & Pavement", "featureType":"road", "userDescription":"...", "dxfFileName":"example.dxf", "dxfLayers":[...], "createdAt":"...", "updatedAt":"..." } ]' },
      { key: 'cadManagerState',   description: 'CAD Manager state — loaded CAD standard definition (codes, layers, linetypes, symbols) and user-confirmed field-to-finish code aliases persisted with the session.',
        example: '{ "standard": { "name":"Survey Standard", "version":"1.0", "codes":[...] }, "confirmedAliases": [ ... ] }' },
      { key: 'inclusionBoundaries', description: 'Named inclusion-polyline groups managed by the Inclusion Boundary Manager. Each binds a user-facing name to a unique polylineId that every constituent SurveyLine carries; agents (Contour, Flood) use these to narrow `type:"inclusion"` lines to one boundary.', example: '[ { "id":"shrinkwrap_1700000000000_ab12c", "name":"Shrinkwrap 1", "polylineId":"shrinkwrap_1700000000000_ab12c" } ]' },
      { key: 'activeInclusionBoundaryId', description: 'Id of the currently-active inclusion boundary (the default boundary peer agents consume).', example: '"shrinkwrap_1700000000000_ab12c"' },
      { key: 'aoiBoundaries', description: 'Held Areas of Interest managed by the canvas AOI menu. Each AOI copies inclusion semantics (an aoi_-prefixed polyline group of inclusion-typed SurveyLines) but is held separately; while active it overrides the inclusion boundary for parcel/soil/contour clipping and sets the Visual QA extent. Source is drawn, inclusion, boundary, or address.',
        example: '[ { "id":"aoi_1700000000000_ab12c", "name":"Project AOI", "polylineId":"aoi_1700000000000_ab12c", "source":"address", "address":"123 Main St, Norristown, PA", "bboxWgs84":[-75.36,40.11,-75.35,40.12] } ]' },
      { key: 'activeAoiBoundaryId', description: 'Id of the currently-held Area of Interest. An active AOI overrides the active inclusion boundary for clipping and Visual QA extent until released.', example: '"aoi_1700000000000_ab12c"' },
      { key: 'dimensions',        description: 'Annotation dimensions placed on the canvas.',                                  example: '[ ... ]' },
      { key: 'hatches',           description: 'First-class CAD hatch entities (outer boundary loops + island holes, ACAD/FEMA/custom PAT pattern name, scale, angle, color, opacity, layer, and areaSqFt) placed via the H quick key, HATCH command, A2UI Hatch Studio, or CACP skills. Hatches generated from a Calc take-off additionally carry calcId and calcAreaId and must be edited through their Calc.', example: '[ { "id":"hatch-1", "patternName":"AR-CONC", "scale":1, "angleDeg":0, "opacity":0.45, "layer":"V-SITE-PAVE", "loops":[{"vertices":[{"x":100,"y":100},{"x":150,"y":100},{"x":150,"y":150}]}], "areaSqFt":1250 } ]' },
      { key: 'calcObjects',       description: 'Saved Calc area take-offs: named collections of measured areas with category, colour, notes, canvas visibility, hatch pattern/scale/angle/opacity, and each area\'s outer ring, island holes, perimeter, vertex count, and source line ids. Each Calc generates one CALC-TAKEOFF CanvasHatch per area, linked by calcId/calcAreaId. Calc data is pushed to Sheet View as a paper-space area table.',
        example: '[ { "id":"calc-1", "name":"Impervious area 1", "category":"impervious", "color":"#38bdf8", "visible":true, "hatchPattern":"ANSI31", "hatchScale":1, "hatchAngle":0, "hatchOpacity":0.38, "areas":[ { "id":"area-1", "label":"Closed polyline 1", "areaSqFt":10000, "perimeterFt":400, "vertexCount":4, "holeCount":0, "lineIds":["l1","l2"], "ring":[{"x":0,"y":0},{"x":100,"y":0},{"x":100,"y":100},{"x":0,"y":100}] } ] } ]' },
      { key: 'rasterUnderlays',   description: 'Imported image / PDF plan underlays rendered beneath linework. Each entry stores the rasterized data URL, source PDF page index, opacity/visible/locked flags, the similarity transform (origin, drawing-units-per-pixel, rotation), and up to two image-to-project anchor pairs used to fit scale and rotation.', example: '[ { "id":"underlay-1", "name":"C-101.pdf", "kind":"pdf", "dataUrl":"data:image/png;base64,...", "imageWidth":2400, "imageHeight":1600, "pageNumber":1, "opacity":0.85, "visible":true, "locked":false, "transform":{"originEasting":1000,"originNorthing":2000,"scale":0.25,"rotationDeg":12.5}, "anchors":[{"imageX":100,"imageY":200,"pointNumber":"101","easting":1050,"northing":1900}] } ]' },
      { key: 'customSymbols',     description: 'User-defined point symbol library.',                                          example: '[ ... ]' },
      { key: 'customAnnotations', description: 'User-defined annotation rules (e.g. description prefix → symbol).',           example: '[ ... ]' },
      { key: 'annotationScale',   description: 'Global annotation scale multiplier.',                                          example: '1.0' },
    ],
  },
  {
    id: 'mapping',
    title: 'Mapping / GIS overlays',
    description: 'GIS features and the WMS / offline-map layer state.',
    fields: [
      { key: 'gisFeatures',     description: 'GeoJSON-like features loaded from gisFile and live GIS queries.', example: '[ ... ]' },
      { key: 'wmsServices',     description: 'Registered WMS endpoints.',                                       example: '[ ... ]' },
      { key: 'activeWmsLayers', description: 'Which WMS layers are toggled on, with opacity/order.',            example: '[ ... ]' },
      { key: 'offlineMapAreas', description: 'Cached map tile bounding boxes for offline use.',                 example: '[ ... ]' },
      { key: 'soilMapUnits',    description: 'SSURGO soil map units persisted by the Soils Agent (USDA NRCS): mukey, symbol, name, farmland class, hydrologic group, drainage class, taxonomic order, representative slope, and acreage.',
        example: '[ { "mukey":"123456", "musym":"HgB", "muname":"Hagerstown silt loam, 3 to 8 percent slopes", "hydgrpdcd":"B", "drclassdcd":"Well drained", "slope_r":5, "acres":12.4 } ]' },
    ],
  },
  {
    id: 'stakeout',
    title: 'Stakeout & profiles',
    description: 'Cut-sheet rows for GPS Stakeout and elevation-profile data.',
    fields: [
      { key: 'cutSheetData', description: 'Stakeout rows (target N/E/Z, design, current, deltas).', example: '[ ... ]' },
      { key: 'cutSheetInfo', description: 'Cut-sheet header (project, datum, station bounds).',     example: '{ ... }' },
      { key: 'profileData',  description: 'Elevation samples along the active profile.',            example: '[ ... ]' },
      { key: 'profileInfo',  description: 'Profile metadata — start station, length, source line.', example: '{ ... }' },
    ],
  },
  {
    id: 'pdf',
    title: 'PDF annotations & standards compliance',
    description: 'Highlights and markup placed on viewer PDFs plus Standards Compliance audit configuration and reports.',
    fields: [
      { key: 'pdfHighlights', description: 'Persistent highlights on pdfViewerFiles (pageIndex, rects, color, note).', example: '[ ... ]' },
      { key: 'standardsComplianceSourceMode', description: 'Selected source mode for Standards Compliance audits ("ask-each-run" | "cad-manager" | "control-pdf" | "combined").', example: '"combined"' },
      { key: 'standardsComplianceChecks', description: 'Active checklist toggles for Standards Compliance auditing (layer naming, title block, north arrow, scale bar, closure, etc.).', example: '{ "layerNaming": true, "titleBlock": true }' },
      { key: 'standardsComplianceLastReport', description: 'Most recent structured StandardsComplianceReport generated in the session.', example: '{ "reportId":"...", "passed":true, "summary":"...", "issues":[] }' },
    ],
  },
  {
    id: 'cacp',
    title: 'CACP — cross-agent collaboration',
    description: 'Shared state used by the Cross-Agent Communication Protocol so independent agents can coordinate without losing context.',
    fields: [
      { key: 'cacpReservations', description: 'Active point-number block reservations issued by PointAgent.',          example: '[ { "reservationId":"...", "numbers":["101","102"], "owner":"BOUNDARY", "createdAt":1700000000000 } ]' },
      { key: 'knowledgeFacts',   description: 'Project Knowledge Base — structured facts shared across agents (zoning, ROW widths, parcel ids, deed quotes, ...). Zoning Agent auto-pins facts from live ordinance research; the host application restricts retrieval to permissive sources only, so every fact carries a publicly-accessible source URL.',
        example: '[ { "id":"...", "category":"zoning.requirements", "subject":"Lehi|Utah|UT|R1-10", "predicate":"setbackFront", "value":25, "units":"ft", "source":"https://lehi-ut.gov/zoning/r1-10", "confidence":0.95, "timestamp":1700000000000 } ]' },
      { key: 'descriptionKeys', description: 'VLM → Civil 3D layer-code registry. Maps predicted features (oak tree, monument, etc.) to CAD Description Key assignments. Loaded on app/plugin startup to ensure consistent drafting standards across field and desktop.',
        example: '{ "last_updated":"2026-08-21T...Z", "version":"1.0.0", "keys":{ "DK-VEG-001":{ "id":"DK-VEG-001", "name":"Tree, Oak, 12in", "feature_type":"tree", "cad_layer":"V-VEG-TREE", "match_criteria":{"genus":"Quercus","caliper_min":10,"caliper_max":14} } } }' },
      { key: 'keyframeCache', description: 'Cached egocentric keyframes from CACP Events (base64 PNG data URLs). Each entry includes the originating event_id for audit trail and visual verification when reviewing CAD-executed drawings.',
        example: '[ { "event_id":"uuid-...", "timestamp":"2026-08-21T14:32:45.000Z", "data_url":"data:image/png;base64,..." } ]' },
    ],
  },
  {
    id: 'fieldbook',
    title: 'Fieldbook',
    description: 'Free-form site notes plus the running fieldbook log.',
    fields: [
      { key: 'fieldbookNotes', description: 'Free-form Markdown notes for the project.', example: '"..."' },
    ],
  },
  {
    id: 'redline',
    title: 'Redline Agent',
    description: 'Marked-up plan runs: sheet registrations, annotation inventory, numbered worklist, decisions, revision assignment, and local metrics. Source PDFs stay in the project PDF store; the run references them by file name.',
    fields: [
      { key: 'redlineRuns', description: 'One entry per uploaded redline package. Includes sheets (with two-point calibration), markups, worklist items and their statuses, the revision block, warnings, and metrics.',
        example: '[ { "id":"rdl-...", "mode":"fast", "sheets":[ ... ], "markups":[ ... ], "items":[ { "number":"R-03-014", "reviewerText":["REMOVE FENCE"], "status":"applied" } ], "revision":{ "assignedRevision":3 }, "metrics":{ "itemsProposed":18 } } ]' },
    ],
  },
  {
    id: 'chat',
    title: 'Per-agent chat histories',
    description: 'Every conversation with every agent is preserved verbatim so reopening the .lsvz restores the full context — including AI rationale and tool calls. One array per agent.',
    fields: [
      { key: 'fieldbookChatHistory',     description: 'Fieldbook agent conversation.',          example: '[ ... ]' },
      { key: 'rawChatHistory',           description: 'RAW Crawler conversation.',               example: '[ ... ]' },
      { key: 'deedChatHistory',          description: 'Boundary / Deed agent conversation.',     example: '[ ... ]' },
      { key: 'civilDrafterChatHistory',  description: 'Civil Drafter conversation.',             example: '[ ... ]' },
      { key: 'dxfChatHistory',           description: 'DXF Analyzer conversation.',              example: '[ ... ]' },
      { key: 'stationingChatHistory',    description: 'Stationing & Centerline conversation.',   example: '[ ... ]' },
      { key: 'pointEditorChatHistory',   description: 'Point Editor conversation.',              example: '[ ... ]' },
      { key: 'gpsStakeoutChatHistory',   description: 'GPS Stakeout conversation.',              example: '[ ... ]' },
      { key: 'planExpertChatHistory',    description: 'Civil Plan Expert conversation.',         example: '[ ... ]' },
      { key: 'imageAnalyzerChatHistory', description: 'Image Analyzer conversation.',            example: '[ ... ]' },
      { key: 'gisChatHistory',           description: 'GIS Agent conversation.',                 example: '[ ... ]' },
      { key: 'contouringChatHistory',    description: 'Contouring Agent conversation.',          example: '[ ... ]' },
      { key: 'steepSlopeChatHistory',    description: 'Steep Slope Agent conversation.',         example: '[ ... ]' },
      { key: 'soilsChatHistory',         description: 'Soils Agent conversation.',               example: '[ ... ]' },
      { key: 'structuresChatHistory',    description: 'Structures Agent conversation.',          example: '[ ... ]' },
      { key: 'roadingChatHistory',       description: 'Roading Agent conversation.',             example: '[ ... ]' },
      { key: 'redlineChatHistory',       description: 'Redline Agent conversation.',             example: '[ ... ]' },
      { key: 'standardsComplianceChatHistory', description: 'Standards Compliance Agent conversation.', example: '[ ... ]' },
      { key: 'profileChatHistory',       description: 'Profile & Cross Section conversation.',   example: '[ ... ]' },
      { key: 'cogoChatHistory',          description: 'COGO conversation.',                      example: '[ ... ]' },
      { key: 'rinexChatHistory',         description: 'RINEX / GNSS conversation.',              example: '[ ... ]' },
      { key: 'zoningChatHistory',        description: 'Zoning Agent conversation.',              example: '[ ... ]' },
      { key: 'lsvzChatHistory',          description: 'Meta LSVZ-aware LSAI conversation.', example: '[ ... ]' },
    ],
  },
  {
    id: 'training',
    title: 'Embedded training (optional)',
    description: 'Screen-captured sessions that replay with zero inference and zero live network. The index lives in the manifest; each bundle lives under training/<recordingId>/ inside the ZIP. Older archives omit this field and open normally; playback never autostarts.',
    fields: [
      { key: 'training', description: 'Optional embedded training index: recording id, title, duration, status, media flags, manifest path, and defaultRecordingId. The project opens normally with a Training badge; recipients need no DevOps access, studio access, or recorder key to watch.',
        example: '{ "schemaVersion":1, "defaultRecordingId":"rec-abc123", "recordings":[ { "id":"rec-abc123", "title":"Boundary workflow", "durationMs":420000, "editedDurationMs":380000, "status":"edited", "manifestPath":"training/rec-abc123/manifest.json" } ] }' },
    ],
  },
  {
    id: 'scene',
    title: '3D scene & reference context',
    description: 'Raw Replay environment settings plus third-party 3D reference context. Context is OpenStreetMap + USGS 3DEP data, not survey truth: it is badged, attributed, accuracy-warned, and excluded from area/volume/QA and default exports.',
    fields: [
      { key: 'sceneContext', description: 'Embedded 3D reference context. The full document is stored in the sibling ZIP entry `scene-context.json`; the manifest holds a small ref (path, bytes, SHA-256 checksum, bounds, CRS hash). On load the entry is verified and rehydrated to the in-memory document. Missing or corrupt entries become null with a warning and never fail the project open.',
        example: '{ "schemaVersion":1, "path":"scene-context.json", "provider":"osm-3dep", "fetchedAt":"2026-12-06T15:04:05.000Z", "bytes":1248367, "checksum":"sha256:…", "boundsWgs84":[-75.166,39.9515,-75.161,39.955], "crsHash":"9c1e…" }' },
      { key: 'sceneEnvironment', description: 'Raw Replay display preferences restored with the project: quality preset (performance / balanced / high / ultra), context layer visibility (buildings, roads, water, trees, terrain), and procedural audio levels (enabled, master, ambience, wildlife).',
        example: '{ "qualityPreset":"balanced", "contextLayers":{ "buildings":true, "roads":true, "water":true, "barriers":true, "trees":true, "terrain":true }, "audio":{ "enabled":true, "master":0.35, "ambience":0.55, "wildlife":0.45 } }' },
    ],
  },
  {
    id: 'ui',
    title: 'UI restoration',
    description: 'Pane layout, active agent, fullscreen flags, scale sliders, and point-layer styling so the .lsvz reopens looking like it did when saved.',
    fields: [
      { key: 'uiState', description: 'Active agent/model/panel, fullscreen flags, scales, point-layer visibility & colors, label & centerline toggles, canvas viewport transform (scale/pan), resumable Point Editor and Image & PDF Underlay workflow progress, plus Boundary Agent UI (`activeBoundaryFileId` and `parcelLabelFormatter` field include/exclude and prefix controls).',
        example: '{ "activeAgent":"...", "activeModel":"gemini-3.7-flash", "activeVisualPanel":"...", "isChatPanelVisible":true, "attributeScale":1, "lineLabelScale":1, "dimensionScale":1, "symbolScale":1, "pointLayers":{ "pointNumber":{"visible":true,"color":"#fff"}, "description":{"visible":true,"color":"#fff"}, "elevation":{"visible":true,"color":"#fff"} }, "activeTextEditorFile":null, "linesVisible":true, "centerlinesVisible":true, "activeBoundaryFileId":"bf-tract-2", "parcelLabelFormatter":{ ... }, "canvasTransform":{ "scale":1.5, "offsetX":200, "offsetY":-150 } }' },
    ],
  },
] as const satisfies readonly LsvzGroup[];

// ----------------------------------------------------------------------------
// COMPILE-TIME EXHAUSTIVENESS CHECK
// ----------------------------------------------------------------------------
// Build a union of every documented key. If `SessionState` grows a new field
// and a developer forgets to add it here, the type below will not include the
// new key — and the `_DocumentedKeysMustCoverSessionState` assertion below
// will fail to compile until they add it. This is the "auto-update link".
type DocumentedKey = (typeof LSVZ_SCHEMA)[number]['fields'][number]['key'];

type MissingFromDocs = Exclude<keyof SessionState, DocumentedKey | InternalKeys>;
type ExtraInDocs    = Exclude<DocumentedKey, keyof SessionState>;

// These type aliases are intentionally never used at runtime — they exist
// purely so `tsc` enforces that the docs stay in sync with the type.
// `AssertNever` only accepts `never`: if SessionState gains a key that isn't
// documented above (or the docs list a key that doesn't exist), the offending
// key names appear in the compile error. If either assertion errors, see the
// comments at the top of this file.
// NOTE: do NOT "fix" a failure here with an `as never` cast on a value —
// that silently disables the check (which is exactly how the schema drifted
// out of sync once before). Document the field instead.
type AssertNever<T extends never> = T;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _DocumentedKeysMustCoverSessionState = AssertNever<MissingFromDocs>;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _DocsMustNotInventKeys = AssertNever<ExtraInDocs>;

// ----------------------------------------------------------------------------
// HELPERS
// ----------------------------------------------------------------------------

/** Build a pretty-printed JSON example of the manifest using all documented fields. */
export function renderExampleManifest(currentAppVersion: string): string {
  const lines: string[] = ['{'];
  LSVZ_SCHEMA.forEach((group, gi) => {
    if (gi > 0) lines.push('');
    lines.push(`  // ─── ${group.title} ─`.padEnd(76, '─'));
    group.fields.forEach((f, i) => {
      const exampleValue =
        f.key === 'version' ? `"${currentAppVersion}"` : f.example;
      const isLast = gi === LSVZ_SCHEMA.length - 1 && i === group.fields.length - 1;
      lines.push(`  "${String(f.key)}": ${exampleValue}${isLast ? '' : ','}`);
    });
  });
  lines.push('}');
  return lines.join('\n');
}

/** Count of distinct top-level keys documented (handy for header copy). */
export function lsvzFieldCount(): number {
  return LSVZ_SCHEMA.reduce((n, g) => n + g.fields.length, 0);
}
