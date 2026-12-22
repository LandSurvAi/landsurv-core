import {
  ArcRotateCamera,
  Camera,
  Color3,
  DirectionalLight,
  DynamicTexture,
  HemisphericLight,
  ImageProcessingConfiguration,
  Mesh,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
  Viewport,
} from '@babylonjs/core';

export type ViewCubePrincipalFace = 'top' | 'bottom' | 'front' | 'right' | 'back' | 'left';

export type ViewCubeEdgeZone =
  | 'top-front'
  | 'top-right'
  | 'top-back'
  | 'top-left'
  | 'bottom-front'
  | 'bottom-right'
  | 'bottom-back'
  | 'bottom-left'
  | 'front-right'
  | 'right-back'
  | 'back-left'
  | 'left-front';

export type ViewCubeCornerZone =
  | 'top-front-right'
  | 'top-right-back'
  | 'top-back-left'
  | 'top-left-front'
  | 'bottom-front-right'
  | 'bottom-right-back'
  | 'bottom-back-left'
  | 'bottom-left-front';

export type ViewCubeZone = ViewCubePrincipalFace | ViewCubeEdgeZone | ViewCubeCornerZone;

/** Legacy alias preserved for callers referencing ViewCube3DFace. */
export type ViewCube3DFace = ViewCubeZone;

export type ViewProjectionMode = 'perspective' | 'orthographic' | 'perspective-ortho-faces';

export const HOME_VIEW_ZONE: ViewCubeCornerZone = 'top-front-right';

/** Dedicated layer bit (outside Babylon's default 0x0FFFFFFF mask) for the gizmo pass. */
export const VIEW_CUBE_LAYER_MASK = 0x10000000;

/** Screen-space placement (CSS pixels) of the ViewCube viewport in the top-right corner. */
export const VIEW_CUBE_BOX_SIZE_PX = 120;

/**
 * Control-dock geometry. The cube sits in the middle of a symmetric ring:
 * a camera row above, a menu rail on the left, a sky rail on the right, and a
 * roll/focus row below. Buttons never overlap the cube or each other.
 */
export const VIEW_CUBE_DOCK_SIDE_RAIL_PX = 48;
export const VIEW_CUBE_DOCK_ROW_PX = 28;
export const VIEW_CUBE_DOCK_GAP_PX = 12;
export const VIEW_CUBE_DOCK_TOP_OFFSET_PX = 12;
export const VIEW_CUBE_DOCK_RIGHT_OFFSET_PX = 12;
export const VIEW_CUBE_DOCK_WIDTH_PX =
  VIEW_CUBE_DOCK_SIDE_RAIL_PX * 2 + VIEW_CUBE_DOCK_GAP_PX * 2 + VIEW_CUBE_BOX_SIZE_PX;
export const VIEW_CUBE_DOCK_HEIGHT_PX =
  VIEW_CUBE_DOCK_ROW_PX * 2 + VIEW_CUBE_DOCK_GAP_PX * 2 + VIEW_CUBE_BOX_SIZE_PX;
/** Exact viewport origin of the cube inside the dock, from the scene's top-right corner. */
export const VIEW_CUBE_TOP_OFFSET_PX =
  VIEW_CUBE_DOCK_TOP_OFFSET_PX + VIEW_CUBE_DOCK_ROW_PX + VIEW_CUBE_DOCK_GAP_PX;
export const VIEW_CUBE_RIGHT_OFFSET_PX =
  VIEW_CUBE_DOCK_RIGHT_OFFSET_PX + VIEW_CUBE_DOCK_SIDE_RAIL_PX + VIEW_CUBE_DOCK_GAP_PX;

export interface ViewCubeZoneSpec {
  id: ViewCubeZone;
  kind: 'face' | 'edge' | 'corner';
  sx: -1 | 0 | 1;
  sy: -1 | 0 | 1;
  sz: -1 | 0 | 1;
  label?: string;
  title: string;
}

export const VIEW_CUBE_ZONES: readonly ViewCubeZoneSpec[] = [
  // 6 Principal Faces (+X East/Right, +Y Up/Top, +Z North/Back, -Z South/Front)
  { id: 'top', kind: 'face', sx: 0, sy: 1, sz: 0, label: 'TOP', title: 'Top view' },
  { id: 'bottom', kind: 'face', sx: 0, sy: -1, sz: 0, label: 'BOTTOM', title: 'Bottom view' },
  { id: 'front', kind: 'face', sx: 0, sy: 0, sz: -1, label: 'FRONT', title: 'Front (South) elevation' },
  { id: 'right', kind: 'face', sx: 1, sy: 0, sz: 0, label: 'RIGHT', title: 'Right (East) elevation' },
  { id: 'back', kind: 'face', sx: 0, sy: 0, sz: 1, label: 'BACK', title: 'Back (North) elevation' },
  { id: 'left', kind: 'face', sx: -1, sy: 0, sz: 0, label: 'LEFT', title: 'Left (West) elevation' },

  // 12 Chamfered Edges
  { id: 'top-front', kind: 'edge', sx: 0, sy: 1, sz: -1, title: 'Top-Front edge' },
  { id: 'top-right', kind: 'edge', sx: 1, sy: 1, sz: 0, title: 'Top-Right edge' },
  { id: 'top-back', kind: 'edge', sx: 0, sy: 1, sz: 1, title: 'Top-Back edge' },
  { id: 'top-left', kind: 'edge', sx: -1, sy: 1, sz: 0, title: 'Top-Left edge' },
  { id: 'bottom-front', kind: 'edge', sx: 0, sy: -1, sz: -1, title: 'Bottom-Front edge' },
  { id: 'bottom-right', kind: 'edge', sx: 1, sy: -1, sz: 0, title: 'Bottom-Right edge' },
  { id: 'bottom-back', kind: 'edge', sx: 0, sy: -1, sz: 1, title: 'Bottom-Back edge' },
  { id: 'bottom-left', kind: 'edge', sx: -1, sy: -1, sz: 0, title: 'Bottom-Left edge' },
  { id: 'front-right', kind: 'edge', sx: 1, sy: 0, sz: -1, title: 'Front-Right edge' },
  { id: 'right-back', kind: 'edge', sx: 1, sy: 0, sz: 1, title: 'Right-Back edge' },
  { id: 'back-left', kind: 'edge', sx: -1, sy: 0, sz: 1, title: 'Back-Left edge' },
  { id: 'left-front', kind: 'edge', sx: -1, sy: 0, sz: -1, title: 'Left-Front edge' },

  // 8 Chamfered Corners
  { id: 'top-front-right', kind: 'corner', sx: 1, sy: 1, sz: -1, title: 'Home isometric (Top-Front-Right)' },
  { id: 'top-right-back', kind: 'corner', sx: 1, sy: 1, sz: 1, title: 'Top-Right-Back isometric' },
  { id: 'top-back-left', kind: 'corner', sx: -1, sy: 1, sz: 1, title: 'Top-Back-Left isometric' },
  { id: 'top-left-front', kind: 'corner', sx: -1, sy: 1, sz: -1, title: 'Top-Left-Front isometric' },
  { id: 'bottom-front-right', kind: 'corner', sx: 1, sy: -1, sz: -1, title: 'Bottom-Front-Right isometric' },
  { id: 'bottom-right-back', kind: 'corner', sx: 1, sy: -1, sz: 1, title: 'Bottom-Right-Back isometric' },
  { id: 'bottom-back-left', kind: 'corner', sx: -1, sy: -1, sz: 1, title: 'Bottom-Back-Left isometric' },
  { id: 'bottom-left-front', kind: 'corner', sx: -1, sy: -1, sz: -1, title: 'Bottom-Left-Front isometric' },
];

const ZONE_BY_ID = new Map<ViewCubeZone, ViewCubeZoneSpec>(
  VIEW_CUBE_ZONES.map(spec => [spec.id, spec]),
);

export const VIEW_CUBE_POLAR_EPSILON = 0.0005;

export function getViewCubeZoneSpec(zone: ViewCubeZone): ViewCubeZoneSpec {
  return ZONE_BY_ID.get(zone) ?? ZONE_BY_ID.get(HOME_VIEW_ZONE)!;
}

export function isPrincipalViewCubeFace(zone: ViewCubeZone | null | undefined): zone is ViewCubePrincipalFace {
  if (!zone) return false;
  return ZONE_BY_ID.get(zone)?.kind === 'face';
}

/**
 * Snaps an arbitrary camera alpha to the nearest 90° principal quadrant,
 * breaking exact 45° ties (such as Home ISO at -π/4) toward -π/2 (North-up).
 */
export function snapQuadrantAlpha(alpha: number): number {
  const halfPi = Math.PI / 2;
  const normalized = Math.atan2(Math.sin(alpha), Math.cos(alpha));
  const index = Math.floor((normalized + Math.PI / 4 - 1e-6) / halfPi);
  const snapped = index * halfPi;
  return Math.atan2(Math.sin(snapped), Math.cos(snapped));
}

/**
 * Resolves exact Babylon ArcRotateCamera (alpha, beta) angles for any of the 26
 * ViewCube zones. Side faces sit strictly horizontal (beta = π/2); top and
 * bottom sit at the vertical poles while preserving the nearest 90° azimuth.
 */
export function resolveViewCubeAngles(
  zone: ViewCubeZone,
  currentAlpha = -Math.PI / 2,
): { alpha: number; beta: number } {
  const spec = getViewCubeZoneSpec(zone);
  if (spec.sx === 0 && spec.sz === 0) {
    return {
      alpha: snapQuadrantAlpha(currentAlpha),
      beta: spec.sy > 0 ? VIEW_CUBE_POLAR_EPSILON : Math.PI - VIEW_CUBE_POLAR_EPSILON,
    };
  }
  const len = Math.hypot(spec.sx, spec.sy, spec.sz);
  const ny = spec.sy / len;
  return {
    alpha: Math.atan2(spec.sz, spec.sx),
    beta: Math.acos(Math.min(1, Math.max(-1, ny))),
  };
}

/**
 * Fusion 360 projection policy:
 * - 'orthographic': every face, edge, corner, and free orbit stays orthographic.
 * - 'perspective': every face, edge, corner, and free orbit stays perspective.
 * - 'perspective-ortho-faces': 6 principal faces use orthographic; edges, corners, and orbit use perspective.
 */
export function resolveProjectionForZone(
  mode: ViewProjectionMode,
  zone: ViewCubeZone | 'orbit',
): 'perspective' | 'orthographic' {
  if (mode === 'orthographic') return 'orthographic';
  if (mode === 'perspective') return 'perspective';
  if (zone !== 'orbit' && isPrincipalViewCubeFace(zone)) return 'orthographic';
  return 'perspective';
}

/**
 * Detects whether the camera's current (alpha, beta) aligns within tolerance
 * to any of the 26 ViewCube zones.
 */
export function detectAlignedViewCubeZone(
  alpha: number,
  beta: number,
  toleranceRad = 0.065,
): ViewCubeZone | null {
  const sinB = Math.sin(beta);
  const cosB = Math.cos(beta);
  const dirX = Math.cos(alpha) * sinB;
  const dirY = cosB;
  const dirZ = Math.sin(alpha) * sinB;
  const minDot = Math.cos(toleranceRad);

  let bestZone: ViewCubeZone | null = null;
  let bestDot = minDot;
  for (const spec of VIEW_CUBE_ZONES) {
    const len = Math.hypot(spec.sx, spec.sy, spec.sz);
    const dot = (dirX * spec.sx + dirY * spec.sy + dirZ * spec.sz) / len;
    if (dot >= bestDot) {
      bestDot = dot;
      bestZone = spec.id;
    }
  }
  return bestZone;
}

const sideFaceForAlpha = (alpha: number): ViewCubePrincipalFace => {
  const q = snapQuadrantAlpha(alpha);
  if (Math.abs(q) < 0.1) return 'right';
  if (Math.abs(q - Math.PI / 2) < 0.1) return 'back';
  if (Math.abs(q + Math.PI / 2) < 0.1) return 'front';
  return 'left';
};

/**
 * Computes the adjacent principal face when clicking one of the 4 orthogonal
 * Fusion 360 step triangles surrounding the ViewCube.
 */
export function stepPrincipalFace(
  direction: 'up' | 'down' | 'left' | 'right',
  alpha: number,
  beta: number,
): { alpha: number; beta: number; zone: ViewCubePrincipalFace } {
  const qAlpha = snapQuadrantAlpha(alpha);
  const nearTop = beta < Math.PI / 4;
  const nearBottom = beta > (3 * Math.PI) / 4;

  if (nearTop) {
    const nextAlpha = direction === 'down'
      ? qAlpha
      : direction === 'up'
        ? Math.atan2(Math.sin(qAlpha + Math.PI), Math.cos(qAlpha + Math.PI))
        : direction === 'right'
          ? Math.atan2(Math.sin(qAlpha + Math.PI / 2), Math.cos(qAlpha + Math.PI / 2))
          : Math.atan2(Math.sin(qAlpha - Math.PI / 2), Math.cos(qAlpha - Math.PI / 2));
    return { alpha: nextAlpha, beta: Math.PI / 2, zone: sideFaceForAlpha(nextAlpha) };
  }

  if (nearBottom) {
    const nextAlpha = direction === 'up'
      ? qAlpha
      : direction === 'down'
        ? Math.atan2(Math.sin(qAlpha + Math.PI), Math.cos(qAlpha + Math.PI))
        : direction === 'right'
          ? Math.atan2(Math.sin(qAlpha + Math.PI / 2), Math.cos(qAlpha + Math.PI / 2))
          : Math.atan2(Math.sin(qAlpha - Math.PI / 2), Math.cos(qAlpha - Math.PI / 2));
    return { alpha: nextAlpha, beta: Math.PI / 2, zone: sideFaceForAlpha(nextAlpha) };
  }

  if (direction === 'up') {
    return { alpha: qAlpha, beta: VIEW_CUBE_POLAR_EPSILON, zone: 'top' };
  }
  if (direction === 'down') {
    return { alpha: qAlpha, beta: Math.PI - VIEW_CUBE_POLAR_EPSILON, zone: 'bottom' };
  }
  const nextAlpha = direction === 'right'
    ? Math.atan2(Math.sin(qAlpha + Math.PI / 2), Math.cos(qAlpha + Math.PI / 2))
    : Math.atan2(Math.sin(qAlpha - Math.PI / 2), Math.cos(qAlpha - Math.PI / 2));
  return { alpha: nextAlpha, beta: Math.PI / 2, zone: sideFaceForAlpha(nextAlpha) };
}

export interface ViewCube3DRig {
  root: TransformNode;
  gizmoCamera: ArcRotateCamera;
  update: (
    camera: ArcRotateCamera,
    eye: Vector3,
    viewportWidth: number,
    viewportHeight: number,
  ) => void;
  pickZone: (screenX: number, screenY: number, viewportWidth: number, viewportHeight: number) => ViewCubeZone | undefined;
  setHoveredZone: (zone: ViewCubeZone | null) => void;
  setActiveFace: (face: ViewCubeZone | null) => void;
  dispose: () => void;
}

const CUBE_HALF_EXTENT = 0.5;
const CUBE_FACE_HALF = 0.335;

const FACE_BASIS: Record<
  ViewCubePrincipalFace,
  { normal: Vector3; right: Vector3; up: Vector3; label: string }
> = {
  front: {
    normal: new Vector3(0, 0, -1),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
    label: 'FRONT',
  },
  right: {
    normal: new Vector3(1, 0, 0),
    right: new Vector3(0, 0, 1),
    up: new Vector3(0, 1, 0),
    label: 'RIGHT',
  },
  back: {
    normal: new Vector3(0, 0, 1),
    right: new Vector3(-1, 0, 0),
    up: new Vector3(0, 1, 0),
    label: 'BACK',
  },
  left: {
    normal: new Vector3(-1, 0, 0),
    right: new Vector3(0, 0, -1),
    up: new Vector3(0, 1, 0),
    label: 'LEFT',
  },
  top: {
    normal: new Vector3(0, 1, 0),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 0, 1),
    label: 'TOP',
  },
  bottom: {
    normal: new Vector3(0, -1, 0),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 0, -1),
    label: 'BOTTOM',
  },
};

const createPrincipalFaceTexture = (
  scene: Scene,
  face: ViewCubePrincipalFace,
): DynamicTexture => {
  const { label } = FACE_BASIS[face];
  const size = 512;
  const texture = new DynamicTexture(
    `raw-replay-view-cube-${face}-tex`,
    { width: size, height: size },
    scene,
    true,
  );
  try {
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D | null;
    if (ctx && typeof ctx.fillRect === 'function') {
      const grad = typeof ctx.createLinearGradient === 'function'
        ? ctx.createLinearGradient(0, 0, size, size)
        : null;
      if (grad) {
        grad.addColorStop(0, '#2c3644');
        grad.addColorStop(0.55, '#222b37');
        grad.addColorStop(1, '#1a222d');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = '#232c38';
      }
      ctx.fillRect(0, 0, size, size);

      // Machined dark-graphite outer seam + subtle inner bevel highlight
      ctx.strokeStyle = '#0c1118';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, size - 10, size - 10);

      ctx.strokeStyle = 'rgba(203, 213, 225, 0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, size - 28, size - 28);

      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = label.length >= 6 ? 72 : label.length >= 5 ? 80 : 90;
      ctx.font = `700 ${fontSize}px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(label, size / 2, size / 2 + 2);
      texture.update();
    }
  } catch {
    // Headless test engines have no 2D canvas; meshes remain valid.
  }
  texture.hasAlpha = false;
  return texture;
};

const createBevelTexture = (
  scene: Scene,
  kind: 'edge' | 'corner',
): DynamicTexture => {
  const size = 128;
  const texture = new DynamicTexture(
    `raw-replay-view-cube-${kind}-bevel-tex`,
    { width: size, height: size },
    scene,
    true,
  );
  try {
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D | null;
    if (ctx && typeof ctx.fillRect === 'function') {
      ctx.fillStyle = kind === 'edge' ? '#2b3543' : '#313c4b';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#0c1118';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, size - 8, size - 8);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, size - 20, size - 20);
      texture.update();
    }
  } catch {
    // Headless fallback
  }
  texture.hasAlpha = false;
  return texture;
};

const createCompassDiscTexture = (scene: Scene): DynamicTexture => {
  const size = 512;
  const texture = new DynamicTexture(
    'raw-replay-view-cube-compass-tex',
    { width: size, height: size },
    scene,
    true,
  );
  try {
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D | null;
    if (ctx && typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const outerR = 244;
      const innerR = 178;

      // Annulus body
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 22, 32, 0.90)';
      ctx.fill();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR - 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, innerR + 1.5, 0, Math.PI * 2);
      ctx.stroke();

      // Degree ticks (every 15°, skipping cardinal label windows)
      for (let deg = 0; deg < 360; deg += 15) {
        if (deg % 90 === 0) continue;
        const rad = (deg * Math.PI) / 180;
        const major = deg % 45 === 0;
        const r0 = outerR - (major ? 16 : 10);
        const r1 = outerR - 3;
        ctx.strokeStyle = major ? 'rgba(203, 213, 225, 0.52)' : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = major ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
        ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
        ctx.stroke();
      }

      // North pointer notch at top of texture (maps to +Z North on the horizontal disc)
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.moveTo(cx, cy - outerR - 6);
      ctx.lineTo(cx - 10, cy - outerR + 10);
      ctx.lineTo(cx + 10, cy - outerR + 10);
      ctx.closePath();
      ctx.fill();

      // Cardinal letters around the ring: N (+Z, top), E (+X, right), S (-Z, bottom), W (-X, left)
      const labelR = (outerR + innerR) / 2;
      const cardinals: Array<{ text: string; x: number; y: number; color: string }> = [
        { text: 'N', x: cx, y: cy - labelR + 2, color: '#fca5a5' },
        { text: 'E', x: cx + labelR, y: cy + 1, color: '#e2e8f0' },
        { text: 'S', x: cx, y: cy + labelR + 1, color: '#cbd5e1' },
        { text: 'W', x: cx - labelR, y: cy + 1, color: '#e2e8f0' },
      ];
      ctx.font = '700 42px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const item of cardinals) {
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, item.x, item.y);
      }
      ctx.restore();
      texture.update();
    }
  } catch {
    // Headless fallback
  }
  texture.hasAlpha = true;
  return texture;
};

const buildQuadMesh = (
  scene: Scene,
  name: string,
  v0: Vector3,
  v1: Vector3,
  v2: Vector3,
  v3: Vector3,
  normal: Vector3,
): Mesh => {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = [
    v0.x, v0.y, v0.z,
    v1.x, v1.y, v1.z,
    v2.x, v2.y, v2.z,
    v3.x, v3.y, v3.z,
  ];
  data.normals = [
    normal.x, normal.y, normal.z,
    normal.x, normal.y, normal.z,
    normal.x, normal.y, normal.z,
    normal.x, normal.y, normal.z,
  ];
  data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
  data.indices = [0, 1, 2, 0, 2, 3];
  data.applyToMesh(mesh);
  return mesh;
};

const buildTriangleMesh = (
  scene: Scene,
  name: string,
  v0: Vector3,
  v1: Vector3,
  v2: Vector3,
  normal: Vector3,
): Mesh => {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = [
    v0.x, v0.y, v0.z,
    v1.x, v1.y, v1.z,
    v2.x, v2.y, v2.z,
  ];
  data.normals = [
    normal.x, normal.y, normal.z,
    normal.x, normal.y, normal.z,
    normal.x, normal.y, normal.z,
  ];
  data.uvs = [0.1, 0.1, 0.9, 0.1, 0.5, 0.9];
  data.indices = [0, 1, 2];
  data.applyToMesh(mesh);
  return mesh;
};

const edgeVertices = (spec: ViewCubeZoneSpec): [Vector3, Vector3, Vector3, Vector3] => {
  const H = CUBE_HALF_EXTENT;
  const a = CUBE_FACE_HALF;
  if (spec.sx === 0) {
    // Free axis X in [-a, +a]; active axes Y (sy) and Z (sz)
    return [
      new Vector3(-a, spec.sy * H, spec.sz * a),
      new Vector3(a, spec.sy * H, spec.sz * a),
      new Vector3(a, spec.sy * a, spec.sz * H),
      new Vector3(-a, spec.sy * a, spec.sz * H),
    ];
  }
  if (spec.sy === 0) {
    // Free axis Y in [-a, +a]; active axes X (sx) and Z (sz)
    return [
      new Vector3(spec.sx * H, -a, spec.sz * a),
      new Vector3(spec.sx * a, -a, spec.sz * H),
      new Vector3(spec.sx * a, a, spec.sz * H),
      new Vector3(spec.sx * H, a, spec.sz * a),
    ];
  }
  // Free axis Z in [-a, +a]; active axes X (sx) and Y (sy)
  return [
    new Vector3(spec.sx * H, spec.sy * a, -a),
    new Vector3(spec.sx * H, spec.sy * a, a),
    new Vector3(spec.sx * a, spec.sy * H, a),
    new Vector3(spec.sx * a, spec.sy * H, -a),
  ];
};

const cornerVertices = (spec: ViewCubeZoneSpec): [Vector3, Vector3, Vector3] => {
  const H = CUBE_HALF_EXTENT;
  const a = CUBE_FACE_HALF;
  return [
    new Vector3(spec.sx * H, spec.sy * a, spec.sz * a),
    new Vector3(spec.sx * a, spec.sy * H, spec.sz * a),
    new Vector3(spec.sx * a, spec.sy * a, spec.sz * H),
  ];
};

/**
 * Fusion 360-grade chamfered 3D ViewCube rendered through an isolated secondary
 * viewport camera with 26 pickable zones (6 faces, 12 edges, 8 corners) and a
 * base cardinal compass ring.
 */
export const createViewCube3D = (scene: Scene): ViewCube3DRig => {
  const mainCamera = scene.activeCamera;
  const root = new TransformNode('raw-replay-view-cube-3d', scene);

  // Exclude main scene lights from illuminating the ViewCube layer, and create
  // dedicated neutral studio lights so the cube looks crisp day or night.
  scene.lights.forEach(light => {
    light.excludeWithLayerMask |= VIEW_CUBE_LAYER_MASK;
  });

  const cubeHemi = new HemisphericLight('raw-replay-view-cube-hemi', new Vector3(0.25, 1, -0.35), scene);
  cubeHemi.intensity = 0.85;
  cubeHemi.diffuse = new Color3(0.96, 0.98, 1.0);
  cubeHemi.groundColor = new Color3(0.46, 0.50, 0.56);
  cubeHemi.specular = Color3.Black();
  cubeHemi.includeOnlyWithLayerMask = VIEW_CUBE_LAYER_MASK;

  const cubeKey = new DirectionalLight('raw-replay-view-cube-key', new Vector3(-0.42, -0.72, 0.55), scene);
  cubeKey.intensity = 0.62;
  cubeKey.diffuse = new Color3(1, 1, 1);
  cubeKey.specular = new Color3(0.18, 0.22, 0.26);
  cubeKey.includeOnlyWithLayerMask = VIEW_CUBE_LAYER_MASK;

  // Dedicated gizmo camera in the top-right corner with mild CAD perspective
  // so the cube never warps from wide-angle edge distortion or ortho switches.
  const gizmoCamera = new ArcRotateCamera(
    'raw-replay-view-cube-camera',
    -Math.PI / 4,
    0.9553,
    3.55,
    Vector3.Zero(),
    scene,
  );
  gizmoCamera.mode = Camera.PERSPECTIVE_CAMERA;
  gizmoCamera.fov = 0.52;
  gizmoCamera.minZ = 0.1;
  gizmoCamera.maxZ = 20;
  gizmoCamera.layerMask = VIEW_CUBE_LAYER_MASK;
  gizmoCamera.viewport = new Viewport(0.84, 0.82, 0.15, 0.15);
  gizmoCamera.inputs.clear();

  if (mainCamera) {
    scene.activeCameras = [mainCamera, gizmoCamera];
    scene.cameraToUseForPointers = mainCamera;
  }

  // Keep scene.getTransformMatrix() and scene.activeCamera locked to the main
  // camera after the ViewCube sub-camera pass so HTML callouts and 3D snapping
  // always project through the survey camera.
  const afterCamObserver = scene.onAfterCameraRenderObservable.add(renderedCamera => {
    if (renderedCamera === gizmoCamera && mainCamera) {
      scene.activeCamera = mainCamera;
      scene.setTransformMatrix(mainCamera.getViewMatrix(), mainCamera.getProjectionMatrix());
    }
  });

  // Bypass filmic scene tonemapping on the UI gizmo so colors stay exact.
  const uiImageProcessing = new ImageProcessingConfiguration();
  uiImageProcessing.toneMappingEnabled = false;
  uiImageProcessing.exposure = 1;
  uiImageProcessing.contrast = 1;

  const edgeSharedTex = createBevelTexture(scene, 'edge');
  const cornerSharedTex = createBevelTexture(scene, 'corner');
  const zoneMaterials = new Map<ViewCubeZone, StandardMaterial>();
  const disposableTextures: DynamicTexture[] = [edgeSharedTex, cornerSharedTex];

  for (const spec of VIEW_CUBE_ZONES) {
    const normal = new Vector3(spec.sx, spec.sy, spec.sz).normalize();
    let mesh: Mesh;
    let tex: DynamicTexture;

    if (spec.kind === 'face') {
      const faceId = spec.id as ViewCubePrincipalFace;
      const basis = FACE_BASIS[faceId];
      const H = CUBE_HALF_EXTENT;
      const a = CUBE_FACE_HALF;
      const center = basis.normal.scale(H);
      const rVec = basis.right.scale(a);
      const uVec = basis.up.scale(a);
      const v0 = center.subtract(rVec).subtract(uVec);
      const v1 = center.add(rVec).subtract(uVec);
      const v2 = center.add(rVec).add(uVec);
      const v3 = center.subtract(rVec).add(uVec);
      mesh = buildQuadMesh(scene, `raw-replay-view-cube-${spec.id}`, v0, v1, v2, v3, basis.normal);
      tex = createPrincipalFaceTexture(scene, faceId);
      disposableTextures.push(tex);
    } else if (spec.kind === 'edge') {
      const [v0, v1, v2, v3] = edgeVertices(spec);
      mesh = buildQuadMesh(scene, `raw-replay-view-cube-${spec.id}`, v0, v1, v2, v3, normal);
      tex = edgeSharedTex;
    } else {
      const [v0, v1, v2] = cornerVertices(spec);
      mesh = buildTriangleMesh(scene, `raw-replay-view-cube-${spec.id}`, v0, v1, v2, normal);
      tex = cornerSharedTex;
    }

    const material = new StandardMaterial(`raw-replay-view-cube-${spec.id}-mat`, scene);
    material.diffuseTexture = tex;
    material.diffuseColor = Color3.White();
    material.ambientColor = Color3.Black();
    material.emissiveColor = Color3.Black();
    material.specularColor = new Color3(0.08, 0.1, 0.12);
    material.specularPower = 32;
    material.backFaceCulling = false;
    material.fogEnabled = false;
    material.imageProcessingConfiguration = uiImageProcessing;

    mesh.parent = root;
    mesh.material = material;
    mesh.layerMask = VIEW_CUBE_LAYER_MASK;
    mesh.isPickable = true;
    mesh.metadata = {
      ...(mesh.metadata ?? {}),
      rawReplayViewCubeZone: spec.id,
      rawReplayViewCubeFace: spec.id,
    };
    zoneMaterials.set(spec.id, material);
  }

  // Base cardinal compass disc sitting cleanly beneath the cube (-Y)
  const compassTex = createCompassDiscTexture(scene);
  disposableTextures.push(compassTex);
  const compassMat = new StandardMaterial('raw-replay-view-cube-compass-mat', scene);
  compassMat.diffuseTexture = compassTex;
  compassMat.opacityTexture = compassTex;
  compassMat.diffuseColor = Color3.White();
  compassMat.ambientColor = Color3.Black();
  compassMat.emissiveColor = new Color3(0.18, 0.22, 0.28);
  compassMat.specularColor = Color3.Black();
  compassMat.backFaceCulling = false;
  compassMat.fogEnabled = false;
  compassMat.imageProcessingConfiguration = uiImageProcessing;

  const compassDisc = buildQuadMesh(
    scene,
    'raw-replay-view-cube-compass-disc',
    new Vector3(-0.88, -0.56, -0.88),
    new Vector3(0.88, -0.56, -0.88),
    new Vector3(0.88, -0.56, 0.88),
    new Vector3(-0.88, -0.56, 0.88),
    new Vector3(0, 1, 0),
  );
  compassDisc.parent = root;
  compassDisc.material = compassMat;
  compassDisc.layerMask = VIEW_CUBE_LAYER_MASK;
  compassDisc.isPickable = false;

  let activeZone: ViewCubeZone | null = null;
  let hoveredZone: ViewCubeZone | null = null;

  const syncMaterialHighlights = () => {
    zoneMaterials.forEach((material, zoneId) => {
      const isHovered = zoneId === hoveredZone;
      const isActive = zoneId === activeZone;
      if (isHovered) {
        material.diffuseColor = new Color3(1.18, 1.24, 1.32);
        material.emissiveColor = new Color3(0.16, 0.28, 0.42);
      } else if (isActive) {
        material.diffuseColor = new Color3(1.06, 1.1, 1.16);
        material.emissiveColor = new Color3(0.07, 0.13, 0.20);
      } else {
        material.diffuseColor = Color3.White();
        material.emissiveColor = Color3.Black();
      }
    });
  };

  const isInsideScreenBox = (
    screenX: number,
    screenY: number,
    viewportWidth: number,
    viewportHeight: number,
  ): boolean => {
    if (viewportWidth <= 0 || viewportHeight <= 0) return false;
    const left = viewportWidth - VIEW_CUBE_RIGHT_OFFSET_PX - VIEW_CUBE_BOX_SIZE_PX;
    const right = viewportWidth - VIEW_CUBE_RIGHT_OFFSET_PX;
    const top = VIEW_CUBE_TOP_OFFSET_PX;
    const bottom = VIEW_CUBE_TOP_OFFSET_PX + VIEW_CUBE_BOX_SIZE_PX;
    return screenX >= left && screenX <= right && screenY >= top && screenY <= bottom;
  };

  return {
    root,
    gizmoCamera,
    update: (camera, _eye, viewportWidth, viewportHeight) => {
      const width = Math.max(2, viewportWidth);
      const height = Math.max(2, viewportHeight);
      const vpW = Math.min(0.9, VIEW_CUBE_BOX_SIZE_PX / width);
      const vpH = Math.min(0.9, VIEW_CUBE_BOX_SIZE_PX / height);
      const vpX = Math.max(0, 1 - (VIEW_CUBE_RIGHT_OFFSET_PX + VIEW_CUBE_BOX_SIZE_PX) / width);
      const vpY = Math.max(0, 1 - (VIEW_CUBE_TOP_OFFSET_PX + VIEW_CUBE_BOX_SIZE_PX) / height);

      gizmoCamera.viewport.x = vpX;
      gizmoCamera.viewport.y = vpY;
      gizmoCamera.viewport.width = vpW;
      gizmoCamera.viewport.height = vpH;
      gizmoCamera.alpha = camera.alpha;
      gizmoCamera.beta = Math.min(Math.PI - VIEW_CUBE_POLAR_EPSILON, Math.max(VIEW_CUBE_POLAR_EPSILON, camera.beta));
      gizmoCamera.radius = 3.55;

      // Keep newly added dynamic lights excluded from the UI gizmo layer.
      for (let i = 0; i < scene.lights.length; i++) {
        const light = scene.lights[i];
        if (light !== cubeHemi && light !== cubeKey) {
          light.excludeWithLayerMask |= VIEW_CUBE_LAYER_MASK;
        }
      }
    },
    pickZone: (screenX, screenY, viewportWidth, viewportHeight) => {
      if (!isInsideScreenBox(screenX, screenY, viewportWidth, viewportHeight)) {
        return undefined;
      }
      const pick = scene.pick(
        screenX,
        screenY,
        mesh => mesh.isPickable && mesh.layerMask === VIEW_CUBE_LAYER_MASK && typeof mesh.metadata?.rawReplayViewCubeZone === 'string',
        false,
        gizmoCamera,
      );
      return pick?.hit
        ? (pick.pickedMesh?.metadata?.rawReplayViewCubeZone as ViewCubeZone | undefined)
        : undefined;
    },
    setHoveredZone: zone => {
      if (hoveredZone === zone) return;
      hoveredZone = zone;
      syncMaterialHighlights();
    },
    setActiveFace: zone => {
      if (activeZone === zone) return;
      activeZone = zone;
      syncMaterialHighlights();
    },
    dispose: () => {
      scene.onAfterCameraRenderObservable.remove(afterCamObserver);
      if (mainCamera && scene.activeCameras) {
        scene.activeCameras = [mainCamera];
      }
      gizmoCamera.dispose();
      cubeHemi.dispose();
      cubeKey.dispose();
      zoneMaterials.forEach(mat => mat.dispose(false, false));
      compassMat.dispose(false, false);
      disposableTextures.forEach(tex => tex.dispose());
      root.dispose();
    },
  };
};

