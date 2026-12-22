/**
 * LandSurv.ai Tutorial Registry
 * Single source of truth for the Tutorials & Guides library.
 *
 * Data only: no React, no UI, no side effects. The documentation article and the
 * in-app A2UI reader both render these records so step prose never drifts.
 */

export type TutorialId =
  | 'steep-slopes-from-points'
  | 'points-import-create-manage'
  | 'process-a-deed'
  | 'fema-flood-lines';

export type TutorialSvgFigureId =
  | 'surface-sources'
  | 'slope-bands'
  | 'point-import-flow'
  | 'point-add-paths'
  | 'point-list-controls'
  | 'fema-aoi-scope'
  | 'fema-layer-map';

export type TutorialScreenshotFigureId =
  | 'deed-intake'
  | 'deed-summary'
  | 'deed-calls'
  | 'deed-drafted'
  | 'points-list'
  | 'points-table'
  | 'points-add-point'
  | 'steep-slope-panel'
  | 'steep-slope-run'
  | 'steep-slope-last-run'
  | 'steep-slope-report'
  | 'fema-aoi'
  | 'fema-panel'
  | 'fema-results'
  | 'fema-report';

export type TutorialFigureId = TutorialSvgFigureId | TutorialScreenshotFigureId;

export type TutorialTone = 'info' | 'tip' | 'warning';

export interface TutorialCallout {
  tone: TutorialTone;
  title: string;
  text: string;
}

export interface TutorialStep {
  /** Stable anchor id, e.g. "build-the-surface". */
  id: string;
  title: string;
  /** One sentence used by the reader and step index. */
  summary: string;
  /** Ordered prose paragraphs. UI labels are wrapped in backticks. */
  body: string[];
  /** Exact UI path in order, e.g. ["Steep Slope Agent", "TIN Source"]. */
  uiPath?: string[];
  /** What the reader should see when the step succeeded. */
  expected?: string;
  callout?: TutorialCallout;
  figureIds?: TutorialFigureId[];
}

export interface TutorialFigure {
  id: TutorialFigureId;
  title: string;
  caption: string;
  /** Full alternative text, consumed as the SVG <desc> or the image alt. */
  alt: string;
  /** When set, renders a real UI screenshot instead of a hand-authored SVG. */
  src?: string;
}

export interface TutorialPrerequisite {
  label: string;
  detail?: string;
}

export interface TutorialTroubleshootingItem {
  symptom: string;
  likelyCause: string;
  fix: string;
}

export interface TutorialComingSoon {
  id: string;
  title: string;
  description: string;
  category: 'Terrain' | 'Boundary' | 'CAD';
}

export interface Tutorial {
  id: TutorialId;
  /** Article id in DOC_ARTICLES; the ?doc= value. */
  docSlug: string;
  title: string;
  eyebrow: string;
  summary: string;
  audience: string;
  difficulty: 'Introductory' | 'Intermediate' | 'Advanced';
  timeMinutes: number;
  /** App version this content was verified against. */
  testedOnVersion: string;
  /** ISO date (YYYY-MM-DD) of the last human review. */
  reviewedAt: string;
  tags: string[];
  prerequisites: TutorialPrerequisite[];
  /** What the reader will have at the end. */
  outcome: string[];
  steps: TutorialStep[];
  figures: TutorialFigure[];
  troubleshooting: TutorialTroubleshootingItem[];
  comingSoon: TutorialComingSoon[];
  relatedDocs: string[];
}

export const TUTORIALS: Tutorial[] = [
  {
    id: 'steep-slopes-from-points',
    docSlug: 'steep-slopes-tutorial',
    title: 'Generate Steep Slopes from Survey Points',
    eyebrow: 'Terrain · Slope Analysis',
    summary:
      'Build a TIN surface from survey shots, classify it into 0–15%, 15–30%, and 30%+ slope bands, and review the area breakdown.',
    audience: 'Practicing surveyors and civil engineers',
    difficulty: 'Intermediate',
    timeMinutes: 7,
    testedOnVersion: '26.11.28',
    reviewedAt: '2026-11-28',
    tags: ['steep slope', 'TIN', 'surface', 'slope bands', 'grading', 'terrain', 'percent slope'],
    prerequisites: [
      {
        label: 'Points with elevations',
        detail:
          'At least three points with a Z value; 20 or more well-distributed shots are recommended. Points without elevations cannot triangulate meaningfully.',
      },
      {
        label: 'A project coordinate system',
        detail:
          'Recommended for the slope math. Required later if the surface is overlaid on imagery or exported to CAD in a real CRS.',
      },
      {
        label: 'A loaded project',
        detail: 'Points can come from the Point Editor, a point file, or the canvas.',
      },
    ],
    outcome: [
      'A TIN surface that covers the project footprint.',
      'Three slope bands drawn on the canvas in distinct colors and CAD layers.',
      'A Last Run summary with kept triangles and connected components per band.',
      'A report row in the Steep Slope Report with the same band definitions.',
    ],
    steps: [
      {
        id: 'confirm-elevations',
        title: 'Confirm the points carry elevations',
        summary: 'A surface can only be as good as the Z values behind it.',
        body: [
          'Load or inspect the point set. In the Point Editor, confirm the Elevation column is populated for the shots that cover the area of interest. Points with no Z produce a flat surface or drop out of the triangulation entirely.',
          'Delaunay triangulation fills the convex hull of the points. Sparse or clustered shots produce long, misleading triangles at the edges, which later read as false steep ground.',
        ],
        uiPath: ['Point Editor', 'point list', 'Elevation column'],
        expected:
          'At least three points with finite elevations, and a footprint that covers the area you care about.',
        callout: {
          tone: 'tip',
          title: 'Check coverage, not just count',
          text: 'A hundred shots along one traverse will not describe a hillside. Look at the point pattern on the canvas before trusting the bands.',
        },
        figureIds: ['surface-sources'],
      },
      {
        id: 'open-steep-slope-agent',
        title: 'Open the Steep Slope Agent',
        summary: 'The agent raises the Steep Slope Tools panel for the run settings.',
        body: [
          'Choose Slope Analysis from the Welcome quick choices, or open the Steep Slope Agent from the agent rail. The Steep Slope Tools panel opens automatically while the agent is active.',
          'If no surface exists yet, the panel shows the "No TIN surface loaded" empty state. The next step fixes that.',
        ],
        uiPath: ['Welcome', 'Slope Analysis'],
        expected:
          'The panel shows TIN Source, Run Settings, Slope Bands (ranges), and the Run Steep Slope Analysis action.',
        callout: {
          tone: 'info',
          title: 'Empty state is normal',
          text: 'The panel does not create a surface on open. It waits for a surface source, which keeps the analysis explicit.',
        },
      },
      {
        id: 'build-the-surface',
        title: 'Create the surface from the points',
        summary: 'The fast path builds a Survey Points TIN from the current point set.',
        body: [
          'The Steep Slope panel exposes a Survey Points TIN built from the current points. That is the fast path and the one this guide uses; the same surface is available to Auto Draft and the TIN tools.',
          'Two explicit alternatives exist. The contour route generates contours from the points, then runs Create TIN from Contours in the Contour panel or the TIN Surfaces surface, which puts band edges on the contour lines and asks which closed inclusion boundary or AOI should contain the surface. The import route uses TIN Surfaces → Import .AIT / LandXML. LandXML is the handoff for a surface built in Civil 3D, Carlson, or another package; binary vendor `.tin` files are not read. Ai-TIN (.ait) is LandSurv.ai’s proprietary mesh format; LandXML is the open handoff.',
        ],
        uiPath: ['Steep Slope Tools', 'TIN Source', 'Loaded TIN Surface', 'Survey Points TIN'],
        expected:
          'The surface appears in the dropdown with vertex and triangle counts, and can be shown or hidden on the canvas.',
        callout: {
          tone: 'info',
          title: 'Free CAD can build this surface',
          text: 'TIN creation is included in Free CAD. AI chat is metered separately: 20 free prompts are included, then you can add your own AI provider key in Settings → API Keys.',
        },
        figureIds: ['steep-slope-panel'],
      },
      {
        id: 'select-the-tin',
        title: 'Select and inspect the surface',
        summary: 'Pick the surface and confirm the mesh covers the project area.',
        body: [
          'Choose the surface from the Loaded TIN Surface dropdown. Check the vertex count and triangle count, then use Show surface and Hide surface to confirm the mesh sits over the points and does not trail long slivers outside the area of interest.',
          'If the points spill past the parcel or disturbance limit, clip the surface with an inclusion boundary before running the analysis. A surface created from contours is already contained to one closed inclusion boundary or AOI; when several exist, the TIN tool asks which one to use.',
        ],
        uiPath: ['TIN Source', 'Loaded TIN Surface', 'surface row', 'Show surface'],
        expected:
          'The wireframe or shaded surface matches the point footprint, with no long triangles outside the area of interest.',
        callout: {
          tone: 'tip',
          title: 'Clip before you classify',
          text: 'An inclusion boundary removes edge triangles that would otherwise report as steep ground you never surveyed.',
        },
      },
      {
        id: 'set-minimum-span',
        title: 'Set the minimum continuous span',
        summary: 'Filter steep regions that are too short to be real features.',
        body: [
          'Minimum Continuous Span (ft) defaults to 6. Connected steep regions shorter than this span are filtered out so isolated triangles do not clutter the result. Raise it to suppress noise; lower it to retain small features.',
          'This is a geometry filter, not a regulatory threshold. Do not present the value as a jurisdictional rule.',
        ],
        uiPath: ['Run Settings', 'Minimum Continuous Span (ft)'],
        expected:
          'A span value that matches the project noise tolerance. Six feet is a sensible default for typical topographic shots.',
      },
      {
        id: 'define-slope-bands',
        title: 'Define the slope bands',
        summary: 'Three bands are enough to separate usable, constrained, and steep ground.',
        body: [
          'The default bands are 0–15% (SS_0_15, green), 15–30% (SS_15_30, amber), and 30% and above (SS_30_PLUS, red). Bands can be added, removed, recolored, and renamed, and each carries its own CAD layer name.',
          'Bands are evaluated independently: a connected region is grouped within a single band, and small outliers are filtered per band. The gentlest band with a minimum of 0 is treated as background terrain and is never subject to outlier removal.',
        ],
        uiPath: ['Slope Bands (ranges)', 'Min%', 'Max%', 'Layer', 'Color', '+ Add'],
        expected:
          'No overlapping ranges, an open-ended last band where needed, and layer names that match the CAD standard the reader will publish to.',
        callout: {
          tone: 'tip',
          title: 'Layer names are the hand-off contract',
          text: 'SS_0_15, SS_15_30, and SS_30_PLUS are what the CAD publish step expects. Rename them only when the project standard requires it.',
        },
        figureIds: ['slope-bands'],
      },
      {
        id: 'run-the-analysis',
        title: 'Run the analysis',
        summary: 'The run reports what it analyzed, kept, and filtered.',
        body: [
          'Choose Run Steep Slope Analysis. The panel reports analyzed, kept, and filtered triangle counts, the connected component count, and kept triangles per band.',
          'Show / Hide Steep Slope Geometry controls the rendered bands. Clear Rendered Geometry removes them without deleting the run or its report row.',
        ],
        uiPath: ['Run Steep Slope Analysis', 'Last Run', 'Show / Hide Steep Slope Geometry'],
        expected:
          'Colored band geometry on the canvas and a Last Run summary with nonzero kept triangles in at least one band.',
        callout: {
          tone: 'warning',
          title: 'Everything filtered is a settings problem',
          text: 'If every triangle is filtered, the span is too large or the bands miss the observed slopes. Widen the bands or lower the span before assuming the surface is wrong.',
        },
        figureIds: ['steep-slope-run'],
      },
      {
        id: 'read-the-report',
        title: 'Read the report and hand off',
        summary: 'The report records the run; the band layers become the CAD publish targets.',
        body: [
          'Choose View Full Report to open the Steep Slope Report with the surface-specific run history. Review the band breakdown and export the text report if the project needs a record.',
          'If the run is going to CAD, the band layer names become the publish targets, and the DXF export can render the filled triangles as solid, hatch, or native hatch.',
          'Re-running with a different span or band set adds a new row; it does not overwrite the previous report row. Name the run deliberately if the project keeps multiple iterations.',
        ],
        uiPath: ['Last Run', 'View Full Report', 'Steep Slope Report', 'Export TXT'],
        expected:
          'A report row for the run with the same band definitions used in step 6, and geometry that stays visible until cleared.',
        figureIds: ['steep-slope-last-run', 'steep-slope-report'],
      },
    ],
    figures: [
      {
        id: 'surface-sources',
        title: 'Three ways to a TIN surface',
        caption:
          'Survey points build a Survey Points TIN directly; contours and prepared surface files take an explicit route through TIN Surfaces.',
        alt:
          'Diagram showing three surface sources — survey points, contours, and an imported .tin or LandXML file — converging on TIN Surfaces, with the survey-points path building a Survey Points TIN.',
      },
      {
        id: 'steep-slope-panel',
        title: 'The Steep Slope Tools panel',
        caption:
          'Real interface screenshot: Survey Points TIN selected, a 6 ft minimum span, and the three default slope bands.',
        alt:
          'Steep Slope Tools panel with Survey Points TIN (96 tris) and 63 vertices selected, a minimum continuous span of 6 feet, and bands SS_0_15, SS_15_30, and SS_30_PLUS with their colors.',
        src: '/tutorials/steep-slope/steep-slope-panel.png',
      },
      {
        id: 'slope-bands',
        title: 'How percent slope is banded',
        caption:
          'Percent slope is rise divided by run, times 100. The default bands split at 15% and 30%.',
        alt:
          'Terrain cross-section with three colored slope bands labeled 0 to 15 percent, 15 to 30 percent, and 30 percent and above, plus the formula rise divided by run times 100.',
      },
      {
        id: 'steep-slope-run',
        title: 'Bands rendered on the canvas',
        caption:
          'Real interface screenshot: 96 triangles analyzed and kept, with the 0–15%, 15–30%, and 30%+ bands drawn over the Cedar Hollow hillside.',
        alt:
          'Canvas showing green, amber, and red slope bands across a survey point grid, with the Steep Slope panel reporting 96 analyzed and 96 kept triangles.',
        src: '/tutorials/steep-slope/steep-slope-run.png',
      },
      {
        id: 'steep-slope-last-run',
        title: 'Last Run and band totals',
        caption:
          'Real interface screenshot: the Last Run summary with kept triangles per band and the View Full Report action.',
        alt:
          'Steep Slope panel showing Last Run with 96 analyzed, 96 kept, 0 filtered, 5 components, and 40, 40, and 16 triangles in the three bands.',
        src: '/tutorials/steep-slope/steep-slope-last-run.png',
      },
      {
        id: 'steep-slope-report',
        title: 'Steep Slope Report',
        caption:
          'Real interface screenshot: the report row for the run, with per-band triangles, plan area, acres, and average slope.',
        alt:
          'Steep Slope Reports page with one run row, 96 analyzed and 96 kept triangles, a slope band table with plan areas and acres, and TXT and CSV export buttons.',
        src: '/tutorials/steep-slope/steep-slope-report.png',
      },
    ],
    troubleshooting: [
      {
        symptom: 'The panel says "No TIN surface loaded"',
        likelyCause: 'There is no point-built or imported surface in the project.',
        fix: 'Load points with elevations and build the Survey Points TIN, or import an .ait or LandXML surface.',
      },
      {
        symptom: 'Run Steep Slope Analysis is disabled',
        likelyCause: 'No surface is selected, or no valid surface exists.',
        fix: 'Pick a row in Loaded TIN Surface and repair any points without elevations.',
      },
      {
        symptom: 'Zero segments are rendered',
        likelyCause: 'The bands miss the observed slopes, or the minimum span filters everything.',
        fix: 'Check the min and max ranges, lower Minimum Continuous Span, then inspect the surface.',
      },
      {
        symptom: 'Bands sit off the contour lines',
        likelyCause: 'An imported TIN keeps its own mesh, which does not follow the contours.',
        fix: 'Build the TIN from contour generation instead of importing the mesh.',
      },
      {
        symptom: 'The Steep Slope Agent asks for an API key',
        likelyCause: 'The 20 free AI prompts are used up.',
        fix: 'Add your own AI provider key in Settings → API Keys. Surface creation and slope analysis do not require a key.',
      },
      {
        symptom: 'Steep area disappears after raising the span',
        likelyCause: 'The connected regions are shorter than the span.',
        fix: 'Lower the span, or split the band definitions if the project requires finer categories.',
      },
    ],
    comingSoon: [
      {
        id: 'batch-deed-intake',
        title: 'Batch Deed Intake',
        description: 'Queue a folder of deeds and work the resulting boundary files in one pass.',
        category: 'Boundary',
      },
      {
        id: 'contours-from-points',
        title: 'Contours from Points',
        description: 'Generate, label, and clean contour generations from survey shots.',
        category: 'Terrain',
      },
      {
        id: 'civil3d-live-sync',
        title: 'Civil 3D Live Sync',
        description: 'Pair the connector and round-trip linework between LandSurv.ai and Civil 3D.',
        category: 'CAD',
      },
    ],
    relatedDocs: ['data-visibility-guide'],
  },
  {
    id: 'points-import-create-manage',
    docSlug: 'survey-points-tutorial',
    title: 'Import, Create, and Manage Survey Points',
    eyebrow: 'Points · Point Editor',
    summary:
      'Load a CSV or TXT point file, key in new points or pick them on the canvas, then save and organize everything into clean point lists.',
    audience: 'Surveyors, field crews, and CAD technicians',
    difficulty: 'Introductory',
    timeMinutes: 9,
    testedOnVersion: '26.11.28',
    reviewedAt: '2026-11-28',
    tags: [
      'points',
      'point editor',
      'csv',
      'txt',
      'pnezd',
      'point list',
      'add point',
      'plus code',
      'latitude longitude',
      'canvas point',
      'survey points',
    ],
    prerequisites: [
      {
        label: 'A point file or known coordinates',
        detail:
          'CSV or TXT with P,N,E,Z,D rows, or headers such as Point, Northing, Easting, Elevation, Description. Manual entry accepts northing/easting, decimal latitude/longitude, or a Google Plus Code.',
      },
      {
        label: 'A project coordinate system',
        detail:
          'Required for Lat/Lon and Plus Code conversion. Northing/easting values already in project units can be imported without a projection.',
      },
      {
        label: 'A project to keep the lists',
        detail: 'Point lists live in the current project; save the .lsvz file to keep them with the drawing.',
      },
    ],
    outcome: [
      'The imported points on the canvas and in a point list.',
      'New points created by form, Add Point surface, or canvas picker.',
      'Named lists with the right visibility and agent-context settings.',
      'A PNEZD, headed PNEZD, or full CSV export of the project points.',
    ],
    steps: [
      {
        id: 'open-point-editor',
        title: 'Open the Point Editor',
        summary: 'One agent owns the intake and the point workspace.',
        body: [
          'Choose Point Editor from the Welcome quick choices, or pick it from the agent rail. With no points in the session, the Point Editor intake opens with Drop point files or a folder here, Choose files, Choose folder, and Start empty session.',
          'If the project already has points, the Point Editor skips the intake and opens Point Workspace directly. All tools in the Point Workspace header opens the Point Tools hub, which repeats every entry point: Capture & Import, Add Point, Point List, Point Labeling, and Point Workspace.',
        ],
        uiPath: ['Welcome', 'Point Editor'],
        expected:
          'The Point Editor intake on an empty project, or Point Workspace with the current lists when points already exist.',
        callout: {
          tone: 'info',
          title: 'Two doors, one workspace',
          text: 'The intake only appears for the first load. Once points exist, Point Editor lands in Point Workspace; use All tools for Capture & Import, Add Point, and Point List.',
        },
      },
      {
        id: 'import-points',
        title: 'Import a point file',
        summary: 'Drop a CSV or TXT file, or let the workspace create a named list from it.',
        body: [
          'On the intake, drag one or more .csv or .txt files onto Drop point files or a folder here, or use Choose files / Choose folder. Folder drops include subfolders. Headed CSV is matched automatically; unheaded rows use P,N,E,Z,D (Point, Northing, Easting, Elevation, Description).',
          'Files dropped at intake land together in Unsaved Points, not in a named list. Review them, then name and save the list in step 6. To make the file its own list immediately, use Point Workspace → Import instead: that route creates a new visible list named after the file, with the extension removed.',
          'Duplicate point numbers already on the canvas are skipped, never overwritten. The intake route also zooms the canvas to the new points and reports the count in a Points loaded notification.',
        ],
        uiPath: ['Point Editor', 'Drop point files or a folder here', 'Choose files'],
        expected:
          'The canvas shows the imported points; Point Workspace shows them in Unsaved Points (intake) or in a new list named after the file (header Import).',
        callout: {
          tone: 'tip',
          title: 'Pick the route by naming intent',
          text: 'Intake puts every dropped file into one Unsaved Points pile that you name later. Header Import makes one list per file, named automatically.',
        },
        figureIds: ['point-import-flow', 'points-list'],
      },
      {
        id: 'verify-import',
        title: 'Check counts, duplicates, and visibility',
        summary: 'Confirm the file landed once, with the point numbers you expect.',
        body: [
          'The Point Workspace header reports total, unsaved, visible, and duplicate PN counts. Search matches point number, description, northing, easting, or elevation. Use Filter by point list to isolate the new list, or choose Unsaved only.',
          'Duplicates only shows point numbers that appear in more than one list. Import skips duplicates against the whole project, so a nonzero duplicate count usually means the same PN already existed elsewhere, not that the import double-loaded.',
          'Show all and Hide all change canvas visibility for every list; the eye on a single list does the same for that list. Hiding never deletes records or removes them from the export.',
        ],
        uiPath: ['Point Workspace', 'search', 'Filter by point list', 'Duplicates only', 'Show all'],
        expected:
          'Counts match the source file (minus intentionally skipped duplicates), and the new list is visible.',
        callout: {
          tone: 'info',
          title: 'Visibility is not deletion',
          text: 'Hiding a list only removes its points from the canvas. The records stay in the project and still export.',
        },
        figureIds: ['points-table'],
      },
      {
        id: 'add-point-form',
        title: 'Create a point from the form',
        summary: 'Key coordinates, a latitude/longitude pair, or a Plus Code.',
        body: [
          'In Point Workspace, use New point. PN is prefilled with the next available CACP number. In N/E mode enter Northing, Easting, Elevation, and Description; the description chips (CALC, PROP, MON, FND_IP, EP, BLDG) fill common codes.',
          'Lat/Lon accepts decimal latitude and longitude, or paste a Google Maps link and choose Parse Link; Convert & Add Point projects the pair into the project coordinate system. Plus Code resolves a full code, or a short code when the project has a location or GPS fix.',
          'Add Point writes the point to Unsaved Points and resets the form with the next number. The same form is available as the Add Point surface from All tools → Add Point, where the action is Add Point to Project.',
        ],
        uiPath: ['Point Workspace', 'New point', 'N/E / Lat/Lon / Plus Code', 'Add Point'],
        expected:
          'The new point appears in Unsaved Points and on the canvas; the next PN is ready.',
        callout: {
          tone: 'tip',
          title: 'Set the projection first',
          text: 'Lat/Lon and Plus Code conversion need a project coordinate system. PNEZD coordinates already in project units do not.',
        },
        figureIds: ['point-add-paths', 'points-add-point'],
      },
      {
        id: 'add-on-canvas',
        title: 'Pick points on the canvas',
        summary: 'Arm the Point tool and click the ground; Esc ends the run.',
        body: [
          'Choose Point (P) on the canvas toolbar. The command bar shows ADD POINT with the next CACP number and the click/Esc hint. Click the canvas to drop a point; keep clicking for more; press Esc to finish.',
          'To carry values from the form, open Point Tools → Add Point, fill Point #, Elev (Z), and Description, then choose Pick on Canvas (Osnap Active). Each click stores a point with those values.',
          'Canvas-picked points land in Unsaved Points like keyed points, so save or merge them before starting a new project.',
        ],
        uiPath: ['Canvas toolbar', 'Point (P)'],
        expected:
          'Points appear where clicked, numbered in sequence, and collect in Unsaved Points.',
        callout: {
          tone: 'tip',
          title: 'Stop the command',
          text: 'Esc ends live placement. The next click returns to normal selection instead of dropping another point.',
        },
      },
      {
        id: 'save-unsaved-points',
        title: 'Save or merge the unsaved points',
        summary: 'Turn the working pile into a named, permanent point list.',
        body: [
          'The unsaved banner shows the count. Type a name in the Name... field and choose Save to create a new list. Name it for the source or phase, such as TOPO_2026-11-28 or CONTROL.',
          'To add the points to an existing list, pick the target in the dropdown and choose Merge. Merge skips point numbers already present in that list, so it never overwrites.',
          'The unsaved count returns to zero and the list appears in the Points section with an eye, a context chip, and a delete control.',
        ],
        uiPath: ['Point Workspace', 'Unsaved Points', 'Name', 'Save'],
        expected:
          'Zero unsaved points; the points are in the named list and still visible on the canvas.',
        callout: {
          tone: 'info',
          title: 'Save versus Merge',
          text: 'Save creates a new list. Merge appends to an existing list and drops duplicate point numbers. Both empty the working pile.',
        },
      },
      {
        id: 'organize-lists',
        title: 'Organize, rename, and scope the lists',
        summary: 'Keep the list tree readable and keep irrelevant points out of agent context.',
        body: [
          'Click a list header to expand it. The eye toggles canvas visibility; the chip toggles whether the list is included in agent context; the eraser deletes the list after a second click confirms.',
          'Double-click the list name to rename it, then press Enter or click away. Use Show all / Hide all for the whole project, and Filter by point list to work on one list at a time.',
          'Inside an expanded list, the column headers sort by PN, Northing, Easting, Elev, or Desc, and Columns hides or shows fields. The row actions are Zoom, Stakeout, Photo, and Delete (click twice).',
        ],
        uiPath: ['Point Workspace', 'list header', 'eye / chip / eraser', 'list name (double-click)', 'Columns'],
        expected:
          'Named lists that match the project, only the needed lists visible, and agent context limited to the lists that matter.',
        callout: {
          tone: 'info',
          title: 'Context is not visibility',
          text: 'The chip controls what the agent reads; the eye controls what the canvas draws. A list can be visible and excluded from context, or hidden and still included.',
        },
        figureIds: ['point-list-controls'],
      },
      {
        id: 'export-points',
        title: 'Export or hand off the points',
        summary: 'Write PNEZD or CSV, or jump to a single point.',
        body: [
          'Choose the export format in the Point Workspace header: PNEZD (Point, Northing, Easting, Elevation, Description), PNEZD + Header, or Full CSV, which adds list name and photo count. Export writes all points in the project.',
          'For one point, expand its list and use Zoom, Stakeout, Photo, or Delete. Point Tools → Point List → Open sheet gives a searchable spreadsheet; Open list gives the same records as text.',
          'List visibility and agent context do not change the export. Every point record is included.',
        ],
        uiPath: ['Point Workspace', 'Export format', 'Export'],
        expected:
          'A file with the selected columns, and point actions that do not change the list structure.',
        callout: {
          tone: 'tip',
          title: 'Check the format before export',
          text: 'PNEZD is the default hand-off. Use PNEZD + Header when the receiving tool expects named columns, and Full CSV when the list name and photo count matter.',
        },
      },
    ],
    figures: [
      {
        id: 'points-list',
        title: 'A point list created from the import',
        caption:
          'Real interface screenshot: the imported cedar-hollow-topo list with 63 points, alongside total, unsaved, and visible counts.',
        alt:
          'Point Workspace header reporting 63 total, 0 unsaved, and 63 visible points above the cedar-hollow-topo list with 63 points.',
        src: '/tutorials/points/points-list.png',
      },
      {
        id: 'points-table',
        title: 'Expanded point table',
        caption:
          'Real interface screenshot: the expanded cedar-hollow-topo list with PN, coordinates, elevation, description, and row actions.',
        alt:
          'Expanded point list table with point numbers starting at 1001, northing and easting coordinates, elevations, TOPO descriptions, and row actions.',
        src: '/tutorials/points/points-table.png',
      },
      {
        id: 'points-add-point',
        title: 'New point form',
        caption:
          'Real interface screenshot: the New point form filled with the next point number, northing, easting, elevation, and a MON description.',
        alt:
          'New point form with PN 1075, northing 5210, easting 10250, elevation 131.20, MON description, and an Add Point button.',
        src: '/tutorials/points/points-add-point.png',
      },
      {
        id: 'point-import-flow',
        title: 'Two import routes, one workspace',
        caption:
          'Intake drops files into Unsaved Points for you to name; header Import creates a list named after the file.',
        alt:
          'Diagram showing point files entering the Point Editor intake, landing in Unsaved Points where they are saved or merged into a list, and a second route through Point Workspace Import that creates a list named after the file.',
      },
      {
        id: 'point-add-paths',
        title: 'Three ways to add a point',
        caption:
          'The New point form, the Add Point surface, and the canvas Point tool all feed the same CACP-numbered point store.',
        alt:
          'Diagram showing three point creation paths — the New point form with northing/easting, latitude/longitude, or Plus Code; the Add Point surface with Pick on Canvas; and the canvas Point tool — all landing in Unsaved Points and then a saved list.',
      },
      {
        id: 'point-list-controls',
        title: 'List controls and the unsaved banner',
        caption:
          'The eye controls canvas visibility, the chip controls agent context, and double-clicking the name renames the list.',
        alt:
          'Stylized Point Workspace list header with total, unsaved, duplicate, and visible counts; an eye, context chip, and delete control; and an unsaved points banner with Name, Save, Merge, and a target-list dropdown.',
      },
    ],
    troubleshooting: [
      {
        symptom: 'Import fails with "Could not parse any points"',
        likelyCause: 'The rows are not P,N,E,Z,D and the headers were not recognized.',
        fix: 'Use headed CSV (Point, Northing, Easting, Elevation, Description) or unheaded P,N,E,Z,D rows.',
      },
      {
        symptom: 'All points are already on the canvas',
        likelyCause: 'Every point number in the file exists in another list.',
        fix: 'Import skips duplicates. Renumber the source file, or delete or rename the conflicting points before importing.',
      },
      {
        symptom: 'The imported file did not become its own list',
        likelyCause: 'Intake routes dropped files into Unsaved Points by design.',
        fix: 'Name and Save the working pile, or use Point Workspace → Import instead of the intake.',
      },
      {
        symptom: 'Add Point rejects the point',
        likelyCause: 'Missing point number, invalid northing/easting, or no projection for Lat/Lon or Plus Code.',
        fix: 'Fill PN and numeric Northing/Easting, use Use CACP Next, and set a project coordinate system before converting geographic coordinates.',
      },
      {
        symptom: 'A Plus Code will not resolve',
        likelyCause: 'A short code has no project location or GPS fix, or no projection is set.',
        fix: 'Enter the full Plus Code, set a project location or GPS fix, and set the project coordinate system.',
      },
      {
        symptom: 'The Point tool keeps dropping points',
        likelyCause: 'Live placement is still armed.',
        fix: 'Press Esc to end the command.',
      },
      {
        symptom: 'A list is missing from the canvas',
        likelyCause: 'The list is hidden, or the current filter excludes it.',
        fix: 'Turn the list eye back on, choose Show all, and set Filter by point list to All lists.',
      },
      {
        symptom: 'Unsaved points disappeared',
        likelyCause: 'A new project or session reset cleared the working list.',
        fix: 'Save or Merge the unsaved points before starting a new project.',
      },
    ],
    comingSoon: [
      {
        id: 'batch-deed-intake',
        title: 'Batch Deed Intake',
        description: 'Queue a folder of deeds and work the resulting boundary files in one pass.',
        category: 'Boundary',
      },
      {
        id: 'contours-from-points',
        title: 'Contours from Points',
        description: 'Generate, label, and clean contour generations from survey shots.',
        category: 'Terrain',
      },
      {
        id: 'civil3d-live-sync',
        title: 'Civil 3D Live Sync',
        description: 'Pair the connector and round-trip linework between LandSurv.ai and Civil 3D.',
        category: 'CAD',
      },
    ],
    relatedDocs: ['point-editor-guide', 'data-visibility-guide'],
  },
  {
    id: 'process-a-deed',
    docSlug: 'deed-processing-tutorial',
    title: 'Process a Deed into a Boundary',
    eyebrow: 'Boundary · Deed Reading',
    summary:
      'Turn a metes-and-bounds legal description or deed PDF into a reviewed boundary with closure checks and CAD-ready linework.',
    audience: 'Surveyors, title researchers, and CAD technicians',
    difficulty: 'Intermediate',
    timeMinutes: 10,
    testedOnVersion: '26.11.28',
    reviewedAt: '2026-11-28',
    tags: [
      'deed',
      'legal description',
      'metes and bounds',
      'boundary',
      'parcel',
      'closure',
      'pdf',
      'ocr',
      'deed reader',
      'task recipe',
    ],
    prerequisites: [
      {
        label: 'A deed or legal description',
        detail:
          'Paste the text, or upload a PDF, scan, or photo. Scans and images run through OCR before the description is parsed.',
      },
      {
        label: 'A project coordinate system (recommended)',
        detail:
          'Set it before drafting if the boundary must land in a real-world CRS or line up with GIS and survey data.',
      },
      {
        label: 'A known Point of Beginning (optional)',
        detail:
          'If the deed does not give coordinates, the plot starts from a local point. Set a real POB in Alignment tools before survey use.',
      },
    ],
    outcome: [
      'A boundary file with the deed metadata, one description, and a reviewed table of bearings and distances.',
      'Calculated area, precision ratio, and linear misclosure for the traverse.',
      'CAD-ready linework with point labels and bearing/distance annotation.',
      'A saved boundary file, plus optional closure report and written legal description.',
    ],
    steps: [
      {
        id: 'open-the-boundary-agent',
        title: 'Open the Boundary Agent',
        summary: 'Start the deed workflow from Welcome or from the agent rail.',
        body: [
          'Choose `Plot Deeds` from the Welcome quick choices, or select `Boundary Agent` in the agent rail. The agent opens over the canvas and Quick Thought asks for a deed.',
          'The intake offers `Upload deed files`, `Paste deed`, `Batch folder`, `Blank boundary`, and `GIS parcel`. Use `Paste deed` for a legal description you already have as text, or `Upload deed files` for a PDF or image.',
          'Work in the project that will hold the boundary. The new boundary file is added to that project and stays there when the agent closes.',
        ],
        uiPath: ['Welcome', 'Plot Deeds'],
        expected: 'The Boundary Agent opens with Quick Thought showing the deed intake choices.',
      },
      {
        id: 'supply-the-deed',
        title: 'Paste or upload the deed',
        summary: 'Give the agent the full legal description, not a summary of it.',
        body: [
          'Paste the complete legal description, starting at the Point of Beginning and ending with the final call back to the POB. Keep every `THENCE`, bearing, distance, and curve note; trimming the last call is the most common reason a boundary will not close.',
          'For a PDF, scan, or photo, use `Upload deed files`. The app extracts the text, or runs OCR for an image, before sending the description to the agent. A multi-page PDF prompts you to pick the page that holds the description.',
          'One document can contain more than one tract. The summary lists each description separately, and each one becomes its own boundary file.',
        ],
        figureIds: ['deed-intake'],
        expected: 'The pasted description is ready in the deed field, or the uploaded file appears in the deed list.',
      },
      {
        id: 'review-the-deed-summary',
        title: 'Review the deed summary',
        summary: 'Check the parties, parcel identifiers, acreage, and description before trusting the calls.',
        body: [
          'The Lite Scan pass pulls out the grantor, grantee, parcel ID, book and page, stated acreage, and each description. The summary panel shows that metadata beside a short excerpt of the deed text.',
          'The summary is an AI reading of the document, not a title opinion. Compare the parcel number, acreage, and description against the source deed before you rely on them. Use the edit control if a field is wrong.',
          'With a single description, the agent starts extracting calls automatically. With multiple descriptions, select the pending rows and choose `Process selected`; each selected description is processed into its own boundary file.',
        ],
        figureIds: ['deed-summary'],
        expected: 'The deed summary shows the expected parties and parcel data, and one or more descriptions are listed with a Ready or Processing state.',
      },
      {
        id: 'extract-the-calls',
        title: 'Extract bearings and distances',
        summary: 'Let the parser build the calls table, then confirm the call count.',
        body: [
          'The extraction step converts each course into a call: a bearing, a distance, and the `From` and `To` point numbers. Progress appears in the Boundary File panel while the calls table says `Extracting boundary calls from deed`.',
          'When extraction finishes, the panel reports the call count and enables `Draft to CAD`. Compare that count with the number of courses in the deed; a missing or merged call will show up here first.',
          'If the confidence badge drops to a review state, open the table and use `Investigate` to compare the extracted calls with the deed text.',
        ],
        expected: 'The Boundary File panel shows the file name and a call count that matches the deed.',
      },
      {
        id: 'review-and-correct-the-calls',
        title: 'Review and correct the calls',
        summary: 'Use the calls table to fix reversals, typos, and curve data.',
        body: [
          'The table lists `Bearing (N/S · DMS · E/W)`, `Distance (ft)`, `From`, `To`, and a status check for every call. A green check means both the bearing and distance parse; `brg?` or `dist?` means the row is incomplete.',
          'Click the chevron at the left of a row to mark it as a curve and enter the curve direction, radius, arc length, chord bearing, chord distance, and tangent bearing. Straight calls can be edited directly in the bearing and distance fields; press Enter or leave the field to commit.',
          'Use `Add Call Row` to insert a missing course and the trash control to delete a duplicate. `Investigate` compares the current calls with the deed and proposes fixes when it finds a mismatch.',
          'The confidence badge describes how well the parser read the calls. It is not a survey tolerance and does not replace checking the deed.',
        ],
        figureIds: ['deed-calls'],
        expected: 'Every call has a green check, the point numbers run in order, and the table matches the deed course by course.',
        callout: {
          tone: 'warning',
          title: 'Correct the deed, not the closure',
          text: 'Do not bend a distance or bearing just to make the traverse close. Find the missing or misread call first.',
        },
      },
      {
        id: 'check-closure-and-area',
        title: 'Check the area and closure',
        summary: 'Read the closure card before drafting anything to CAD.',
        body: [
          'The closure card reports `Calculated Area`, `Precision Ratio`, and `Linear Misclosure`. A small misclosure means the calls return near the POB; a large one means a call is missing, duplicated, or mistyped.',
          'Compare the calculated area with the acreage in the deed. A difference can come from excluded areas, a curve entered as a chord, or a description that does not close.',
          'Choose `Closure Report` for a printable summary of the traverse, or `Write Legal` to generate a metes-and-bounds description from the current calls. Review either output before delivering it.',
        ],
        expected: 'Area and misclosure are in an acceptable range for the deed, or the remaining difference is understood and documented.',
      },
      {
        id: 'draft-the-boundary-to-cad',
        title: 'Draft the boundary to CAD',
        summary: 'Turn the reviewed traverse into linework, labels, and annotations.',
        body: [
          'Use the eye control in the Boundary File panel to hide the live preview if it is in the way. Then choose `Draft to CAD`.',
          'The draft commits the boundary linework to the drawing, with point labels and bearing/distance labels. The boundary file stays in the panel, so you can keep editing and draft again if the calls change.',
          'For a multi-tract document, process and review each file, then use `Draft All` when every tract is ready.',
        ],
        figureIds: ['deed-drafted'],
        expected: 'The boundary appears as CAD linework with point numbers and call labels, matching the reviewed table.',
      },
      {
        id: 'save-and-hand-off',
        title: 'Save, rename, and hand off',
        summary: 'Keep the boundary file and its closure evidence with the project.',
        body: [
          'Choose `Save` to write the boundary file to the project, then `Rename` it to the parcel or file number your team uses. A saved boundary can be reopened from the File Manager without re-parsing the deed.',
          'The panel also offers `Import` for a call table or CSV and `Hide` to remove the overlay from the canvas. Save the project when the linework and labels are final.',
          'Keep the closure report or written legal description with the project record when the deliverable requires an audit trail.',
        ],
        expected: 'The boundary is saved under a recognizable name and the project holds the drafted linework.',
      },
    ],
    figures: [
      {
        id: 'deed-intake',
        src: '/tutorials/deed/deed-intake.png',
        title: 'Paste a legal description',
        caption:
          'Real interface screenshot: the Quick Thought deed intake with a fictional Glimmerwood deed pasted into the description field.',
        alt: 'Quick Thought panel headed Paste Legal Description, showing a fictional deed of conveyance for the Glimmerwood parcel and a Process description button.',
      },
      {
        id: 'deed-summary',
        src: '/tutorials/deed/deed-summary.png',
        title: 'Deed summary while calls extract',
        caption:
          'Real interface screenshot: the Boundary Agent summary for the fictional Glimmerwood parcel while the calls table extracts bearings and distances.',
        alt: 'Boundary Agent with a Deed Summary panel showing grantor Thaddeus Stonecroft, grantee Seraphina Willowdale, parcel GL-318, book 42 page 118, and 1.377 acres; the calls table is extracting.',
      },
      {
        id: 'deed-calls',
        src: '/tutorials/deed/deed-calls.png',
        title: 'Review the parsed calls',
        caption:
          'Real interface screenshot: four boundary calls for the fictional Glimmerwood parcel, with the preview drawn on the canvas and Draft to CAD available.',
        alt: 'Boundary File panel listing Glimmerwood Parcel with four calls, bearing and distance rows, a high confidence badge, and the boundary preview on the canvas.',
      },
      {
        id: 'deed-drafted',
        src: '/tutorials/deed/deed-drafted.png',
        title: 'Drafted boundary linework',
        caption:
          'Real interface screenshot: the fictional Glimmerwood boundary after Draft to CAD, with point labels and bearing and distance labels on the canvas.',
        alt: 'CAD canvas showing a drafted rectangular boundary with labeled points and bearing and distance annotation along each line.',
      },
    ],
    troubleshooting: [
      {
        symptom: 'The summary finds no description or the parse fails',
        likelyCause: 'The pasted text is too short, or the uploaded scan is unreadable.',
        fix: 'Paste the full metes-and-bounds text, or re-upload a clearer scan. If a summary exists but is incomplete, use Parse Full Deed Now; with no summary yet, use Parse Deed (skip summary).',
      },
      {
        symptom: 'A bearing or distance is reversed or wrong',
        likelyCause: 'The parser misread the course, or the deed text itself is ambiguous.',
        fix: 'Correct the field against the source deed, or use Investigate to compare the call with the description.',
      },
      {
        symptom: 'Linear misclosure is large',
        likelyCause: 'A call is missing, duplicated, entered as the wrong type, or the description does not close.',
        fix: 'Compare the call count and each bearing against the deed. Check curves before changing distances, and confirm the final call returns to the POB.',
      },
      {
        symptom: 'Draft to CAD is unavailable',
        likelyCause: 'No boundary file is selected, or the calls are not valid enough to plot.',
        fix: 'Select the boundary file, clear the brg? and dist? rows, and try Draft to CAD again.',
      },
      {
        symptom: 'The boundary is in the wrong location',
        likelyCause: 'The POB or project coordinate system does not match the deed.',
        fix: 'Set the POB in Alignment tools and set the project coordinate system before drafting again.',
      },
      {
        symptom: 'The agent stops on a quota or key error',
        likelyCause: 'The free AI prompt allowance or the free deed allowance is used up.',
        fix: 'Add your own AI provider key in Settings → API Keys for chat, and check the deed counter in the Boundary File panel for the remaining free deeds.',
      },
    ],
    comingSoon: [
      {
        id: 'batch-deed-intake',
        title: 'Batch Deed Intake',
        description: 'Queue a folder of deeds and work the resulting boundary files in one pass.',
        category: 'Boundary',
      },
      {
        id: 'contours-from-points',
        title: 'Contours from Points',
        description: 'Generate, label, and clean contour generations from survey shots.',
        category: 'Terrain',
      },
      {
        id: 'civil3d-live-sync',
        title: 'Civil 3D Live Sync',
        description: 'Pair the connector and round-trip linework between LandSurv.ai and Civil 3D.',
        category: 'CAD',
      },
    ],
    relatedDocs: ['boundary-agent-guide', 'data-visibility-guide'],
  },
  {
    id: 'fema-flood-lines',
    docSlug: 'fema-flood-lines-tutorial',
    title: 'Bring In FEMA Flood Lines',
    eyebrow: 'Flood · FEMA NFHL',
    summary:
      'Hold an AOI, fetch the FEMA National Flood Hazard Layer flood zones and Base Flood Elevation lines, review the zone inventory, then hatch and report the result.',
    audience: 'Surveyors, civil engineers, and site planners',
    difficulty: 'Intermediate',
    timeMinutes: 8,
    testedOnVersion: '26.11.29',
    reviewedAt: '2026-11-29',
    tags: [
      'fema',
      'nfhl',
      'flood zone',
      'floodplain',
      'bfe',
      'aoi',
      'inclusion boundary',
      'flood zone agent',
      'firm panel',
      'gis',
      'task recipe',
    ],
    prerequisites: [
      {
        label: 'A held AOI or a closed inclusion boundary',
        detail:
          'The AOI is the query envelope and the clip mask. Without one, switch to AI Description, which geocodes a place but does not clip the result to the project.',
      },
      {
        label: 'A project coordinate system',
        detail:
          'FEMA returns geometry in the service projection, which LandSurv reprojects into the project EPSG. Address AOIs also refuse to run until a CRS is set.',
      },
      {
        label: 'A project inside FEMA NFHL coverage',
        detail:
          'The National Flood Hazard Layer covers the United States, its territories, and participating communities. Areas outside that coverage return no polygons.',
      },
      {
        label: 'A connection to the FEMA lookup',
        detail:
          'The query runs through the LandSurv proxy. The Flood Zone Agent is included in Free CAD; the FEMA lookup itself is not an AI prompt.',
      },
    ],
    outcome: [
      'A held AOI that defines the flood query and clips the returned polygons.',
      'FEMA flood-zone linework on one FEMA-FLOOD-<ZONE> CAD layer per zone code.',
      'Optional BFE lines on FEMA-BFE and the rest of the NFHL stack on FEMA-NFHL-* layers.',
      'Zone counts, BFE datum, FIRM panel and jurisdiction inventory, a written flood-zone report, and plan-sheet notes.',
    ],
    steps: [
      {
        id: 'define-the-aoi',
        title: 'Hold the area of interest first',
        summary: 'The AOI becomes both the query envelope and the clip mask for the FEMA result.',
        body: [
          'Open the Area of Interest surface, then choose Draw AOI and trace a closed boundary on the canvas. The held card reports the source, segment count, and enclosed area, which is how you confirm the mask is the size you intended.',
          'Three other routes produce the same held mask: Use on a named inclusion boundary, Use on a recorded deed boundary, or type an Address or place and choose Create AOI. The address route geocodes through Census/OSM, builds an envelope, and requires a project coordinate system.',
          'A held AOI takes precedence over the inclusion boundary for flood, parcels, soils, contours, and TIN. Keep it held while you fetch; Release returns the drawing to normal inclusion clipping.',
        ],
        uiPath: ['Area of Interest', 'Draw AOI'],
        expected:
          'The AOI surface shows a Held badge, the AOI name, its source, and an enclosed area in square feet and acres.',
        callout: {
          tone: 'tip',
          title: 'Draw the scope, not the parcel',
          text: 'The AOI does not have to follow the property line, but every returned polygon is trimmed to it. Draw it to cover the ground you are studying, with a little room around the edges.',
        },
        figureIds: ['fema-aoi', 'fema-aoi-scope'],
      },
      {
        id: 'open-the-flood-agent',
        title: 'Open the Flood Zone Agent',
        summary: 'One panel owns the FEMA query, the layer options, the results, and the report.',
        body: [
          'Choose Flood Zone Agent on the Welcome screen and use the Flood Area quick action, or select the agent from the agent rail. The panel opens over the canvas with the FEMA National Flood Hazard Layer source badge.',
          'If the panel shows a Linked generation block, the project already has a flood fetch. That block is provenance, not a cache: the next fetch replaces the FEMA-* linework instead of adding a second set.',
        ],
        uiPath: ['Welcome', 'Flood Zone Agent', 'Flood Area'],
        expected: 'The panel shows AI Description and Inclusion Area modes, the query controls, and the Fetch action.',
        callout: {
          tone: 'info',
          title: 'The fetch is not a chat prompt',
          text: 'FEMA NFHL is a public GIS lookup through the LandSurv proxy. Free CAD includes the Flood Zone Agent; only AI chat inference is metered separately.',
        },
      },
      {
        id: 'choose-the-scope',
        title: 'Choose the query scope',
        summary: 'Inclusion Area clips to your AOI; AI Description geocodes a place and returns a wider, unclipped area.',
        body: [
          'Choose Inclusion Area. A green check reports Using inclusion boundary (N segments) on the canvas as the query bbox, and an Inclusion Boundary selector appears. Leave it on All inclusion lines to use every inclusion segment, or pick a named boundary.',
          'A held AOI overrides that selector. The dropdown lists named inclusion boundaries only, so the held AOI can be the real clip mask while the selector still reads All inclusion lines or another name. Confirm the Held badge before you trust the scope.',
          'Switch to AI Description when no boundary is available. Type a municipality, address, or place; it is geocoded through OpenStreetMap Nominatim and a minimum area of roughly 11 km is queried so small lookups still return surrounding zones. This route does not clip to the project.',
        ],
        uiPath: ['Inclusion Area', 'Inclusion Boundary', 'Manage…'],
        expected:
          'The green boundary check is present for Inclusion Area, or a text area description is filled for AI Description.',
        callout: {
          tone: 'warning',
          title: 'A description is a locator, not a boundary',
          text: 'A geocoded envelope is not a survey limit. Flood zones returned this way are not trimmed to the project and may extend far past the parcel.',
        },
      },
      {
        id: 'choose-what-comes-with-the-fetch',
        title: 'Choose what comes back',
        summary: 'Flood zones are always fetched; BFEs and the rest of the NFHL stack are choices.',
        body: [
          'Under Before I fetch — what do you want with it?, Base Flood Elevation (BFE) lines is on by default. BFE linework is dashed, carries elevation callouts, lands on FEMA-BFE, and comes from a second FEMA service, so it can be slower or unavailable for a panel.',
          'Additional FEMA reference layers is off by default. Turn it on to fetch the wider NFHL stack: FIRM panels, political jurisdictions, cross-sections, LOMRs and LOMAs, water, levees, structures, and the other reference layers. Each lands on its own FEMA-NFHL-* CAD layer.',
          'FEMA zone callouts is on by default and adds centroid labels such as FEMA ZONE AE / BFE 12.5 FT. The callouts rebuild live when the hatch controls change.',
          'The action label follows the choices: Fetch Flood Zones, Fetch Flood Zones + BFEs, or Fetch Full FEMA NFHL Map.',
        ],
        uiPath: [
          'Before I fetch',
          'Base Flood Elevation (BFE) lines',
          'Additional FEMA reference layers',
          'FEMA zone callouts',
        ],
        expected: 'The button label matches the selected options, and Fetch is enabled.',
        callout: {
          tone: 'tip',
          title: 'A BFE is not guaranteed',
          text: 'Not every effective FIRM panel carries a static BFE. If the BFE service fails, the flood zones still arrive and the panel reports the BFE error separately.',
        },
        figureIds: ['fema-panel'],
      },
      {
        id: 'fetch-the-lines',
        title: 'Fetch the flood lines',
        summary: 'One action queries NFHL, reprojects the geometry, clips it, and draws the layers.',
        body: [
          'Choose the Fetch action. The panel reports Fetching FEMA NFHL… while the query returns flood-hazard polygons, BFE lines, and any reference layers you asked for.',
          'Polygon rings become CAD linework tagged as flood, one layer per zone code: FEMA-FLOOD-AE, FEMA-FLOOD-AE-FLOODWAY, FEMA-FLOOD-X, FEMA-FLOOD-X-SHADED, FEMA-FLOOD-VE, and so on. Where an AOI or inclusion boundary is active, the polygons are clipped before they are drawn.',
          'The fetch replaces rather than appends: linework on any FEMA-* layer from the previous fetch is removed first. Save or export an earlier set if two dates both matter.',
          'If the service hits its transfer limit, the panel warns that only a partial set was returned and suggests a smaller inclusion boundary. The lines that did arrive stay on the canvas.',
        ],
        uiPath: ['Fetch Flood Zones + BFEs'],
        expected:
          'Flood-zone linework appears on the FEMA-FLOOD-* layers, and the panel reports how many polygons were added.',
        callout: {
          tone: 'warning',
          title: 'NFHL is a screening layer',
          text: 'FEMA positional accuracy is commonly 10 to 50 feet or worse relative to survey control. Use it for planning and exhibits, verify against the effective FIRM panel, and never present it as a surveyed flood boundary or a flood determination.',
        },
      },
      {
        id: 'read-the-results',
        title: 'Read the flood-zone summary',
        summary: 'The result block tells you what arrived, by zone code, before you style anything.',
        body: [
          'The result header reports how many polygons were added. Below it, each zone code is listed with its plain-language meaning and a count: AE for the 1% annual chance area with a BFE, X for minimal risk, X-SHADED for the 0.2% annual chance area, VE for coastal high hazard, and so on.',
          'BFE lines reports the line count and datum. NFHL layers, FIRM panels, Jurisdictions, Cross-sections, and LOMRs / LOMAs report the regulatory inventory. Expand FEMA data inventory to see every NFHL layer queried, its feature count, and any layer that failed without stopping the fetch.',
          'Clear flood areas removes the fetched linework, hatches, callouts, and the linked generation in one action. It does not touch points, parcels, contours, or other agents’ geometry.',
        ],
        uiPath: ['Flood Zone Agent', 'N polygons added', 'FEMA data inventory'],
        expected:
          'At least one zone code with a nonzero count, plus the BFE and inventory rows you expect for the panel.',
        callout: {
          tone: 'tip',
          title: 'A zero is information',
          text: 'If the area is outside the mapped floodplain, the fetch returns no polygons. Confirm the AOI is inside NFHL coverage and actually overlaps the hazard area before assuming the request failed.',
        },
        figureIds: ['fema-results'],
      },
      {
        id: 'style-hatch-and-clip',
        title: 'Hatch, label, and clip the floodplain',
        summary: 'Area Hatching & Labels rebuilds the fill and callouts without another fetch.',
        body: [
          'Area Hatching & Labels applies live to the fetched areas. Hatch toggles the fill, Pattern offers Auto — by FEMA zone / soil texture plus the FEMA hatch library, and Spacing, Angle, Color, and Opacity control the render. Show zone callouts toggles the centroid annotations.',
          'The hatch, boundary lines, and label share the same FEMA-FLOOD-<ZONE> layer, so Data Visibility can hide or restyle one zone without touching the others. The linked generation records the query, BFE choice, clipping state, and result counts; double-clicking the block returns to the tool that built it.',
          'If the floodplain runs past the project, hold a tighter AOI and fetch again. Clipping happens before the lines are drawn, so a smaller AOI both trims the geometry and reduces the chance of hitting the service transfer limit.',
        ],
        uiPath: ['Area Hatching & Labels', 'Pattern', 'Show zone callouts', 'Data Visibility'],
        expected:
          'Colored or hatched flood zones on the canvas with readable zone and BFE callouts, and only the FEMA layers you want visible.',
        callout: {
          tone: 'info',
          title: 'Hiding is not deleting',
          text: 'Data Visibility and the layer manager only change what is drawn. The FEMA linework, hatch, and labels stay in the project until Clear flood areas is used.',
        },
        figureIds: ['fema-layer-map'],
      },
      {
        id: 'report-and-hand-off',
        title: 'Report, annotate the sheet, and hand off',
        summary: 'Turn the fetched zones into a record and CAD-ready layers.',
        body: [
          'Choose Flood report to preview the plain-text FEMA Flood Zone Report. It lists the source, polygon and BFE counts, then a zone summary with polygon counts, acreage, SFHA flag, and static BFE range per zone and subtype. Copy or Download writes the report; it is a screening record, not a flood determination.',
          'Notes → plan sheet appends a compact flood-notes block to the active paperspace sheet titleblock. Get FIRMETTE PDF downloads the FIRMETTE-style map for the fetched area into the File Manager, and View FIRMETTE reopens the stored image.',
          'For CAD, the layer names are the deliverable: FEMA-FLOOD-<ZONE> per flood zone, FEMA-BFE for elevation lines, and FEMA-NFHL-* for reference layers. Export DXF or publish the sheet with those layers, and keep the AOI name in the project record so the extent of the exhibit is reproducible.',
        ],
        uiPath: ['Want me to take it further?', 'Flood report', 'Notes → plan sheet', 'Get FIRMETTE PDF'],
        expected:
          'A report row with the same zone counts shown on the canvas, sheet notes with the source and panel metadata, and a CAD export whose FEMA layers match the panel.',
        callout: {
          tone: 'tip',
          title: 'Keep the AOI with the exhibit',
          text: 'The same NFHL query with a different AOI is a different exhibit. Record the AOI name, fetch date, BFE choice, and reference-layer selection with the report or sheet.',
        },
        figureIds: ['fema-report'],
      },
    ],
    figures: [
      {
        id: 'fema-aoi',
        src: '/tutorials/fema/fema-aoi.png',
        title: 'A held AOI ready for the fetch',
        caption:
          'Interface screenshot: the Area of Interest surface with Cedar Hollow AOI held, its drawn footprint, enclosed area, projection, and the other ways to create an AOI.',
        alt: 'Area of Interest surface showing a held Cedar Hollow AOI with a 5-segment footprint, 1,284,000 square feet and 29.48 acres, projection PA South EPSG:2272, Draw AOI, address lookup, inclusion and deed boundary lists, and the release control.',
      },
      {
        id: 'fema-panel',
        src: '/tutorials/fema/fema-panel.png',
        title: 'Scope and FEMA options before the fetch',
        caption:
          'Interface screenshot: Inclusion Area selected, the Cedar Hollow tract boundary check, BFE lines and zone callouts on, and the wider NFHL stack off.',
        alt: 'Flood Zone Agent panel with Inclusion Area selected, the Cedar Hollow tract inclusion boundary, the green boundary-segments check, Base Flood Elevation lines and FEMA zone callouts enabled, additional FEMA reference layers disabled, and a Fetch Flood Zones plus BFEs button.',
      },
      {
        id: 'fema-results',
        src: '/tutorials/fema/fema-results.png',
        title: 'Fetched zone counts and NFHL inventory',
        caption:
          'Interface screenshot: eight polygons added across X, AE, and X-SHADED, five BFE lines on NAVD88, and the FIRM panel and jurisdiction inventory.',
        alt: 'Flood Zone Agent result block reporting 8 polygons added with X, AE, and X-SHADED counts, 5 BFE lines on NAVD88, 5 NFHL layers, one FIRM panel, one jurisdiction, two cross-sections, one LOMR, and the follow-up actions.',
      },
      {
        id: 'fema-report',
        src: '/tutorials/fema/fema-report.png',
        title: 'The FEMA Flood Zone Report',
        caption:
          'Interface screenshot: the report preview with zone, acreage, SFHA flag, and static BFE rows, ready to copy or download.',
        alt: 'Flood zone report preview headed FEMA Flood Zone Report, listing 8 polygons, 5 BFE lines on NAVD88, and zone summary rows for AE, AE floodway, and X with acreage, SFHA flags, and static BFE values.',
      },
      {
        id: 'fema-aoi-scope',
        title: 'The AOI is the query and the clip',
        caption:
          'A held AOI sets the query envelope and trims the returned polygons. The description route queries a geocoded envelope with no project clip.',
        alt: 'Diagram showing a held AOI or inclusion boundary feeding a clipped NFHL query that returns flood zones and BFE lines, beside an AI Description route that geocodes a wider envelope and returns unclipped zones.',
      },
      {
        id: 'fema-layer-map',
        title: 'What lands on the canvas',
        caption:
          'One CAD layer per flood zone, plus FEMA-BFE for elevation lines and FEMA-NFHL-* for the optional reference stack.',
        alt: 'Diagram mapping the NFHL response to CAD layers: flood zones to FEMA-FLOOD-AE, FEMA-FLOOD-X, and other zone layers; BFE lines to FEMA-BFE; reference layers, hatches, and callouts to FEMA-NFHL layers and the linked generation.',
      },
    ],
    troubleshooting: [
      {
        symptom: 'The panel says "No inclusion lines drawn"',
        likelyCause: 'The project has no AOI or inclusion linework to query.',
        fix: 'Draw and close an AOI, or switch to AI Description and type the area you want to search.',
      },
      {
        symptom: 'FEMA NFHL returned no flood-hazard polygons for that area',
        likelyCause: 'The area is outside NFHL coverage, or the clip boundary misses the mapped hazard.',
        fix: 'Confirm the AOI is in the United States and overlaps the mapped floodplain, then move or widen it and fetch again.',
      },
      {
        symptom: 'No FEMA flood-hazard polygons intersect the active inclusion boundary',
        likelyCause: 'The AOI is valid but does not overlap a mapped flood zone.',
        fix: 'Query with AI Description to see the surrounding zones, or release the AOI and fetch a larger area.',
      },
      {
        symptom: 'Only part of the floodplain arrived, or a transfer-limit warning appears',
        likelyCause: 'The query returned more features than the service will transfer in one request.',
        fix: 'Tighten the AOI or the inclusion boundary and fetch again. The partial set stays on the canvas until the next fetch replaces it.',
      },
      {
        symptom: 'BFE lines are missing',
        likelyCause: 'The BFE service was unavailable for that panel, or the area has no static BFE.',
        fix: 'Read the BFE row in the result block, then use Add BFE lines to this area when it is offered. Otherwise rely on the static BFE in the zone attributes.',
      },
      {
        symptom: 'Set a project projection before creating an address AOI',
        likelyCause: 'Address AOIs must be projected into the project coordinate system.',
        fix: 'Set the project CRS in the AOI surface, then create the address AOI again.',
      },
      {
        symptom: 'FEMA lines are in the wrong place',
        likelyCause: 'No project coordinate system is set, or the wrong one is.',
        fix: 'Set the correct CRS before the fetch, clear the flood areas, and fetch again.',
      },
      {
        symptom: 'An earlier flood fetch disappeared',
        likelyCause: 'Each fetch replaces every FEMA-* layer by design rather than appending.',
        fix: 'Export or save the earlier set before running the next fetch.',
      },
    ],
    comingSoon: [
      {
        id: 'batch-deed-intake',
        title: 'Batch Deed Intake',
        description: 'Queue a folder of deeds and work the resulting boundary files in one pass.',
        category: 'Boundary',
      },
      {
        id: 'contours-from-points',
        title: 'Contours from Points',
        description: 'Generate, label, and clean contour generations from survey shots.',
        category: 'Terrain',
      },
      {
        id: 'civil3d-live-sync',
        title: 'Civil 3D Live Sync',
        description: 'Pair the connector and round-trip linework between LandSurv.ai and Civil 3D.',
        category: 'CAD',
      },
    ],
    relatedDocs: ['aoi-overview', 'data-visibility-guide'],
  },
];

export function getTutorial(id: TutorialId): Tutorial | undefined {
  return TUTORIALS.find(tutorial => tutorial.id === id);
}

export function getTutorialByDocSlug(slug: string): Tutorial | undefined {
  return TUTORIALS.find(tutorial => tutorial.docSlug === slug);
}

/** Flattened text for docs search; no HTML, no JSX. */
export function tutorialSearchText(tutorial: Tutorial): string {
  const parts: string[] = [
    tutorial.title,
    tutorial.summary,
    tutorial.eyebrow,
    tutorial.audience,
    ...tutorial.tags,
    ...tutorial.prerequisites.flatMap(item => [item.label, item.detail ?? '']),
    ...tutorial.outcome,
    ...tutorial.steps.flatMap(step => [
      step.title,
      step.summary,
      ...step.body,
      ...(step.uiPath ?? []),
      step.expected ?? '',
      step.callout?.title ?? '',
      step.callout?.text ?? '',
    ]),
    ...tutorial.figures.map(figure => `${figure.title} ${figure.caption}`),
  ];
  return parts.join(' ').toLowerCase();
}
