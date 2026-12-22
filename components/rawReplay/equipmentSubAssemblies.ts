import {
  Color3,
  Material,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import {
  createLandSurvTabletScreenMaterial,
  getSurveyMaterialKit,
  type LandSurvCollectorMode,
} from './equipmentMaterials';

export const TRIPOD_DESIGN_APEX_M = 1.28;

/**
 * Aligns a cylinder between two 3D points `from` and `to` under `parent`.
 */
export function createAlignedStrut(
  scene: Scene,
  parent: TransformNode,
  name: string,
  from: Vector3,
  to: Vector3,
  diameterTop: number,
  diameterBottom: number,
  material: Material,
  tessellation = 14,
): Mesh {
  const delta = to.subtract(from);
  const length = Math.max(0.001, delta.length());
  const mesh = MeshBuilder.CreateCylinder(
    name,
    {
      height: length,
      diameterTop,
      diameterBottom,
      tessellation,
    },
    scene,
  );
  mesh.parent = parent;
  mesh.position = Vector3.Center(from, to);
  mesh.rotationQuaternion = null;
  mesh.alignWithNormal(delta.scale(1 / length));
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

export function makeGlowMaterial(
  scene: Scene,
  name: string,
  hex: string,
  alpha = 1,
): StandardMaterial {
  const existing = scene.getMaterialByName(name);
  if (existing && existing instanceof StandardMaterial) return existing;
  const mat = new StandardMaterial(name, scene);
  const col = Color3.FromHexString(hex);
  mat.diffuseColor = col;
  mat.emissiveColor = col;
  mat.specularColor = Color3.Black();
  mat.disableLighting = true;
  mat.alpha = alpha;
  return mat;
}

/**
 * Builds a heavy-duty robotic total station / GNSS base survey tripod in metres
 * (standing head deck height = `TRIPOD_DESIGN_APEX_M` = 1.28 m, foot tips at y = 0).
 *
 * Authentic survey tripod anatomy:
 * - Flat triangular-lobed cast-aluminum head plate with 5/8"-11 brass bell-nut & laser plumb
 * - 3 legs, each with **2 parallel upper fiberglass/hardwood poles** + mid-span cross-bridge
 * - Die-cast lower yoke collar with **quick-release cam lever** + secondary **knurled wing screw**
 * - Center telescoping inner extension pole sliding out between the 2 upper poles
 * - Cast-aluminum **step-in boot spur stirrup** + long **sharp pointed hardened-steel spike**
 */
export function buildHeavyDutySurveyTripod(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
  includeLaserPlumb = true,
): TransformNode {
  const legsGroup = new TransformNode(`${prefix}-tripod-legs`, scene);
  legsGroup.parent = parent;

  const kit = getSurveyMaterialKit(scene);
  const redLaserMat = makeGlowMaterial(scene, `${prefix}-plumb-laser-mat`, '#ef4444', 0.62);

  const apexY = TRIPOD_DESIGN_APEX_M;

  // ── Flat Triangular-Lobed Machined Tripod Head Deck ────────────────────────
  const headDeck = MeshBuilder.CreateCylinder(
    `${prefix}-tripod-head-plate`,
    {
      height: 0.022,
      diameterTop: 0.168,
      diameterBottom: 0.174,
      tessellation: 32,
    },
    scene,
  );
  headDeck.parent = legsGroup;
  headDeck.position.y = apexY - 0.011;
  headDeck.material = kit.safetyYellowCoat;
  headDeck.isPickable = false;

  const machinedPad = MeshBuilder.CreateCylinder(
    `${prefix}-tripod-machined-pad`,
    {
      height: 0.004,
      diameter: 0.154,
      tessellation: 32,
    },
    scene,
  );
  machinedPad.parent = legsGroup;
  machinedPad.position.y = apexY - 0.001;
  machinedPad.material = kit.machinedAluminum;
  machinedPad.isPickable = false;

  const centerBoreRing = MeshBuilder.CreateTorus(
    `${prefix}-tripod-bore-ring`,
    {
      diameter: 0.068,
      thickness: 0.006,
      tessellation: 28,
    },
    scene,
  );
  centerBoreRing.parent = legsGroup;
  centerBoreRing.position.y = apexY;
  centerBoreRing.material = kit.castAnthracite;
  centerBoreRing.isPickable = false;

  // Under-deck 5/8"-11 knurled brass fixing bell-nut & plumb hook cylinder
  const bellNut = MeshBuilder.CreateCylinder(
    `${prefix}-tripod-bell-nut`,
    {
      height: 0.056,
      diameterTop: 0.036,
      diameterBottom: 0.044,
      tessellation: 18,
    },
    scene,
  );
  bellNut.parent = legsGroup;
  bellNut.position.y = apexY - 0.046;
  bellNut.material = kit.knurledBlackAnodized;
  bellNut.isPickable = false;

  const brassThreadStud = MeshBuilder.CreateCylinder(
    `${prefix}-tripod-center-stud`,
    {
      height: 0.042,
      diameter: 0.016,
      tessellation: 14,
    },
    scene,
  );
  brassThreadStud.parent = legsGroup;
  brassThreadStud.position.y = apexY - 0.018;
  brassThreadStud.material = kit.brassHardware;
  brassThreadStud.isPickable = false;

  if (includeLaserPlumb) {
    const plumbBeam = MeshBuilder.CreateCylinder(
      `${prefix}-plumb-beam`,
      {
        height: apexY - 0.06,
        diameter: 0.0045,
        tessellation: 8,
      },
      scene,
    );
    plumbBeam.parent = legsGroup;
    plumbBeam.position.y = (apexY - 0.05) * 0.5;
    plumbBeam.material = redLaserMat;
    plumbBeam.isPickable = false;

    const laserDot = MeshBuilder.CreateCylinder(
      `${prefix}-plumb-dot`,
      {
        height: 0.003,
        diameter: 0.018,
        tessellation: 14,
      },
      scene,
    );
    laserDot.parent = legsGroup;
    laserDot.position.y = 0.011;
    laserDot.material = redLaserMat;
    laserDot.isPickable = false;
  }

  // Brass survey control monument disk on ground at (0, 0, 0)
  const monument = MeshBuilder.CreateCylinder(
    `${prefix}-monument-disk`,
    {
      height: 0.009,
      diameterTop: 0.088,
      diameterBottom: 0.096,
      tessellation: 24,
    },
    scene,
  );
  monument.parent = legsGroup;
  monument.position.y = 0.0045;
  monument.material = kit.brassHardware;
  monument.isPickable = false;

  // ── 3 Articulated Dual-Pole Legs with Quick-Release Clamps & Pointy Feet ──
  const footRadius = 0.68;
  const hingeRadius = 0.088;
  const hingeY = apexY - 0.026;

  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.48;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    // Outward radial & lateral tangent unit vectors in XZ plane
    const uR = new Vector3(cosA, 0, sinA);
    const uT = new Vector3(-sinA, 0, cosA);

    const footTip = uR.scale(footRadius); // (x, 0, z) exact ground contact
    const hingeCenter = uR.scale(hingeRadius).add(new Vector3(0, hingeY, 0));
    const legVec = hingeCenter.subtract(footTip);
    const legLen = legVec.length();
    const legDir = legVec.scale(1 / legLen); // unit vector up along leg
    // Outward normal perpendicular to leg in the vertical radial plane (Babylon left-handed Cross)
    const legOutNormal = Vector3.Cross(legDir, uT).normalize();

    const pointAlongLeg = (s: number, lateralOffset = 0, normalOffset = 0): Vector3 =>
      footTip
        .add(legVec.scale(s))
        .add(uT.scale(lateralOffset))
        .add(legOutNormal.scale(normalOffset));

    // Top clevis hinge lobe under tripod head plate + stainless hinge axle pin
    const hingeLobe = MeshBuilder.CreateBox(
      `${prefix}-leg-hinge-lobe-${i}`,
      {
        width: 0.098,
        height: 0.030,
        depth: 0.046,
      },
      scene,
    );
    hingeLobe.parent = legsGroup;
    hingeLobe.position = uR.scale(hingeRadius - 0.006).add(new Vector3(0, apexY - 0.020, 0));
    hingeLobe.rotation.y = -angle + Math.PI / 2;
    hingeLobe.material = kit.castAnthracite;
    hingeLobe.isPickable = false;

    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-hinge-pin-${i}`,
      hingeCenter.add(uT.scale(-0.054)),
      hingeCenter.add(uT.scale(0.054)),
      0.011,
      0.011,
      kit.hardenedSteel,
      14,
    );

    // 1. Sharp Pointed Hardened-Steel Conical Spike Foot (s = 0.000 .. 0.092)
    const spikeTop = pointAlongLeg(0.092);
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-spike-${i}`,
      footTip,
      spikeTop,
      0.027,
      0.0025, // razor-sharp steel point at ground contact
      kit.hardenedSteel,
      16,
    );

    // Machined steel bevel shoulder ring above spike
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-spike-collar-${i}`,
      pointAlongLeg(0.088),
      pointAlongLeg(0.104),
      0.033,
      0.028,
      kit.machinedAluminum,
      16,
    );

    // 2. Cast-Aluminum Foot Stirrup / Step-In Boot Spur (s = 0.100 .. 0.172)
    const shoeSocket = createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-foot-casting-${i}`,
      pointAlongLeg(0.100),
      pointAlongLeg(0.172),
      0.038,
      0.033,
      kit.castAnthracite,
      16,
    );
    shoeSocket.isPickable = false;

    // Asymmetric step-in boot spur projecting outward so the surveyor can stomp the spike in
    const spurStart = pointAlongLeg(0.145, 0, 0.012);
    const spurEnd = pointAlongLeg(0.156, 0, 0.068);
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-foot-spur-${i}`,
      spurStart,
      spurEnd,
      0.018,
      0.024,
      kit.safetyOrangeCoat,
      12,
    );
    // Ribbed step tread pad on top of boot spur
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-spur-tread-${i}`,
      spurStart.add(new Vector3(0, 0.008, 0)),
      spurEnd.add(new Vector3(0, 0.008, 0)),
      0.014,
      0.016,
      kit.rubberGrip,
      10,
    );

    // 3. Center Telescoping Inner Extension Pole (s = 0.162 .. 0.565)
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-inner-pole-${i}`,
      pointAlongLeg(0.162),
      pointAlongLeg(0.565),
      0.027,
      0.026,
      kit.machinedAluminum,
      16,
    );
    // High-vis yellow center pole cladding sleeve
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-inner-sleeve-${i}`,
      pointAlongLeg(0.185),
      pointAlongLeg(0.410),
      0.0285,
      0.0285,
      kit.safetyYellowCoat,
      16,
    );

    // 4. Die-Cast Lower Yoke & Dual Quick-Release Clamp Assembly (s = 0.415 .. 0.475)
    const clampCenter = pointAlongLeg(0.445);
    // Transverse clamp bridge spanning both upper side poles & center telescoping leg
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-clamp-yoke-${i}`,
      clampCenter.add(uT.scale(-0.052)),
      clampCenter.add(uT.scale(0.052)),
      0.044,
      0.044,
      kit.castAnthracite,
      16,
    );
    // Center clamping collar sleeve with orange powder-coat housing
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-clamp-collar-${i}`,
      pointAlongLeg(0.415),
      pointAlongLeg(0.476),
      0.046,
      0.043,
      kit.safetyOrangeCoat,
      16,
    );

    // Cam-lock Quick-Release Lever Paddle (signature robotic tripod quick clamp!)
    const camPivot = pointAlongLeg(0.452, -0.012, 0.026);
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-qr-cam-pin-${i}`,
      camPivot.add(uT.scale(-0.016)),
      camPivot.add(uT.scale(0.016)),
      0.014,
      0.014,
      kit.hardenedSteel,
      12,
    );
    const leverTip = pointAlongLeg(0.398, 0.024, 0.046);
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-qr-lever-${i}`,
      camPivot,
      leverTip,
      0.011,
      0.016,
      kit.safetyOrangeCoat,
      12,
    );
    // Ergonomic black rubber tip on quick-release lever
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-qr-lever-tip-${i}`,
      Vector3.Lerp(camPivot, leverTip, 0.72),
      leverTip,
      0.017,
      0.014,
      kit.rubberGrip,
      12,
    );

    // Secondary Dual-Lock Knurled Brass/Black Thumbscrew on side of clamp collar
    const screwBase = clampCenter.add(uT.scale(0.050));
    const screwHead = clampCenter.add(uT.scale(0.076));
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-clamp-screw-stem-${i}`,
      screwBase,
      screwHead,
      0.010,
      0.010,
      kit.brassHardware,
      12,
    );
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-clamp-screw-knob-${i}`,
       Vector3.Lerp(screwBase, screwHead, 0.65),
      screwHead.add(uT.scale(0.008)),
      0.028,
      0.026,
      kit.knurledBlackAnodized,
      16,
    );

    // 5. TWO Parallel Upper Leg Poles per Leg! (s = 0.440 .. 0.992)
    for (const side of [-1, 1] as const) {
      const sideTag = side < 0 ? 'L' : 'R';
      const bottomPolePt = pointAlongLeg(0.440, side * 0.036);
      const topPolePt = pointAlongLeg(0.992, side * 0.041);

      createAlignedStrut(
        scene,
        legsGroup,
        `${prefix}-leg-upper-pole-${sideTag}-${i}`,
        bottomPolePt,
        topPolePt,
        0.0235,
        0.0235,
        kit.safetyYellowCoat,
        16,
      );

      // Dark anodized upper dowel ferrule cap at the clevis hinge
      createAlignedStrut(
        scene,
        legsGroup,
        `${prefix}-leg-upper-cap-${sideTag}-${i}`,
        pointAlongLeg(0.952, side * 0.0405),
        topPolePt,
        0.026,
        0.025,
        kit.castAnthracite,
        14,
      );
    }

    // Mid-span stabilizer cross-bridge connecting the 2 upper leg poles
    createAlignedStrut(
      scene,
      legsGroup,
      `${prefix}-leg-cross-brace-${i}`,
      pointAlongLeg(0.72, -0.0385),
      pointAlongLeg(0.72, 0.0385),
      0.015,
      0.015,
      kit.castAnthracite,
      12,
    );
  }

  return legsGroup;
}

/**
 * Builds a precision 3-jaw survey tribrach (height = 0.090 m) with 3 knurled
 * leveling footscrews, locking lever, circular bullseye spirit level, and optical plummet.
 */
export function buildPrecisionTribrach(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
): TransformNode {
  const tribrachRoot = new TransformNode(`${prefix}-tribrach-root`, scene);
  tribrachRoot.parent = parent;

  const kit = getSurveyMaterialKit(scene);

  // Base footplate sitting flush on tripod head deck
  const footPlate = MeshBuilder.CreateCylinder(
    `${prefix}-tribrach-footplate`,
    {
      height: 0.014,
      diameterTop: 0.150,
      diameterBottom: 0.156,
      tessellation: 30,
    },
    scene,
  );
  footPlate.parent = tribrachRoot;
  footPlate.position.y = 0.007;
  footPlate.material = kit.castAnthracite;
  footPlate.isPickable = false;

  // 3 Knurled Leveling Footscrews at 120° intervals
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const sx = Math.cos(angle) * 0.058;
    const sz = Math.sin(angle) * 0.058;

    // Footplate lobe pad under each screw
    const lobe = MeshBuilder.CreateCylinder(
      `${prefix}-tribrach-lobe-${i}`,
      { height: 0.014, diameter: 0.040, tessellation: 16 },
      scene,
    );
    lobe.parent = tribrachRoot;
    lobe.position.set(sx, 0.007, sz);
    lobe.material = kit.castAnthracite;
    lobe.isPickable = false;

    // Stainless threaded screw stem
    const stem = MeshBuilder.CreateCylinder(
      `${prefix}-tribrach-screw-stem-${i}`,
      { height: 0.046, diameter: 0.013, tessellation: 14 },
      scene,
    );
    stem.parent = tribrachRoot;
    stem.position.set(sx, 0.030, sz);
    stem.material = kit.hardenedSteel;
    stem.isPickable = false;

    // Large diamond-knurled leveling wheel
    const wheel = MeshBuilder.CreateCylinder(
      `${prefix}-tribrach-screw-wheel-${i}`,
      { height: 0.018, diameter: 0.038, tessellation: 24 },
      scene,
    );
    wheel.parent = tribrachRoot;
    wheel.position.set(sx, 0.028, sz);
    wheel.material = kit.knurledBlackAnodized;
    wheel.isPickable = false;

    // Machined aluminum index collar on wheel
    const wheelRing = MeshBuilder.CreateCylinder(
      `${prefix}-tribrach-screw-ring-${i}`,
      { height: 0.003, diameter: 0.039, tessellation: 24 },
      scene,
    );
    wheelRing.parent = tribrachRoot;
    wheelRing.position.set(sx, 0.028, sz);
    wheelRing.material = kit.machinedAluminum;
    wheelRing.isPickable = false;

    // Upper tribrach ear above each screw
    const upperEar = MeshBuilder.CreateCylinder(
      `${prefix}-tribrach-upper-ear-${i}`,
      { height: 0.034, diameter: 0.038, tessellation: 16 },
      scene,
    );
    upperEar.parent = tribrachRoot;
    upperEar.position.set(sx, 0.066, sz);
    upperEar.material = kit.castMagnesiumDark;
    upperEar.isPickable = false;
  }

  // Upper 3-jaw tribrach body housing
  const upperBody = MeshBuilder.CreateCylinder(
    `${prefix}-tribrach-upper-body`,
    {
      height: 0.038,
      diameterTop: 0.146,
      diameterBottom: 0.150,
      tessellation: 30,
    },
    scene,
  );
  upperBody.parent = tribrachRoot;
  upperBody.position.y = 0.068;
  upperBody.material = kit.castMagnesiumDark;
  upperBody.isPickable = false;

  // Machined stainless 3-pin adapter ring at y = 0.088 m
  const adapterRing = MeshBuilder.CreateCylinder(
    `${prefix}-tribrach-adapter-ring`,
    {
      height: 0.005,
      diameter: 0.138,
      tessellation: 30,
    },
    scene,
  );
  adapterRing.parent = tribrachRoot;
  adapterRing.position.y = 0.088;
  adapterRing.material = kit.machinedAluminum;
  adapterRing.isPickable = false;

  // Side anodized locking cam lever
  const lockLever = MeshBuilder.CreateBox(
    `${prefix}-tribrach-lock-lever`,
    { width: 0.032, height: 0.009, depth: 0.014 },
    scene,
  );
  lockLever.parent = tribrachRoot;
  lockLever.position.set(0.082, 0.068, 0.01);
  lockLever.rotation.y = 0.35;
  lockLever.material = kit.safetyOrangeCoat;
  lockLever.isPickable = false;

  // Circular bullseye spirit level vial with brass bezel
  const vialBezel = MeshBuilder.CreateCylinder(
    `${prefix}-tribrach-vial-bezel`,
    { height: 0.008, diameter: 0.024, tessellation: 18 },
    scene,
  );
  vialBezel.parent = tribrachRoot;
  vialBezel.position.set(0.046, 0.088, -0.044);
  vialBezel.material = kit.brassHardware;
  vialBezel.isPickable = false;

  const vialGlass = MeshBuilder.CreateCylinder(
    `${prefix}-tribrach-vial-glass`,
    { height: 0.009, diameter: 0.019, tessellation: 18 },
    scene,
  );
  vialGlass.parent = tribrachRoot;
  vialGlass.position.set(0.046, 0.089, -0.044);
  vialGlass.material = kit.spiritBubbleVial;
  vialGlass.isPickable = false;

  // Optical plummet twist-focus eyepiece
  const plummet = createAlignedStrut(
    scene,
    tribrachRoot,
    `${prefix}-tribrach-plummet`,
    new Vector3(-0.048, 0.065, -0.048),
    new Vector3(-0.078, 0.056, -0.078),
    0.022,
    0.026,
    kit.knurledBlackAnodized,
    16,
  );
  plummet.isPickable = false;

  return tribrachRoot;
}

/**
 * Builds a watertight rounded-corner 3D prism slab in the XY plane (depth along Z,
 * centered at the origin) with crisp separate front/back cap normals and smooth
 * filleted perimeter normals — zero side-effect dependencies on ExtrudeShape!
 */
function createRoundedSlabXY(
  scene: Scene,
  name: string,
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  cornerSegments = 6,
): Mesh {
  const hw = Math.max(0.001, width * 0.5);
  const hh = Math.max(0.001, height * 0.5);
  const hz = Math.max(0.0005, depth * 0.5);
  const r = Math.min(Math.max(0.0002, cornerRadius), hw * 0.85, hh * 0.85);
  const segs = Math.max(2, cornerSegments);

  const ringPts: Array<{ x: number; y: number; nx: number; ny: number }> = [];
  const corners: Array<{ cx: number; cy: number; startA: number }> = [
    { cx: hw - r, cy: hh - r, startA: 0 },
    { cx: -hw + r, cy: hh - r, startA: Math.PI * 0.5 },
    { cx: -hw + r, cy: -hh + r, startA: Math.PI },
    { cx: hw - r, cy: -hh + r, startA: Math.PI * 1.5 },
  ];

  for (const c of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = c.startA + (i / segs) * (Math.PI * 0.5);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ringPts.push({ x: c.cx + ca * r, y: c.cy + sa * r, nx: ca, ny: sa });
    }
  }

  const n = ringPts.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 1. Front Cap (z = -hz, outward normal = (0, 0, -1))
  const frontCenterIdx = 0;
  positions.push(0, 0, -hz);
  normals.push(0, 0, -1);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < n; i++) {
    const p = ringPts[i];
    positions.push(p.x, p.y, -hz);
    normals.push(0, 0, -1);
    uvs.push(p.x / (2 * hw) + 0.5, p.y / (2 * hh) + 0.5);
  }
  for (let i = 0; i < n; i++) {
    const cur = 1 + i;
    const nxt = 1 + ((i + 1) % n);
    indices.push(frontCenterIdx, cur, nxt);
  }

  // 2. Back Cap (z = +hz, outward normal = (0, 0, +1))
  const backCenterIdx = positions.length / 3;
  positions.push(0, 0, hz);
  normals.push(0, 0, 1);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < n; i++) {
    const p = ringPts[i];
    positions.push(p.x, p.y, hz);
    normals.push(0, 0, 1);
    uvs.push(p.x / (2 * hw) + 0.5, p.y / (2 * hh) + 0.5);
  }
  for (let i = 0; i < n; i++) {
    const cur = backCenterIdx + 1 + i;
    const nxt = backCenterIdx + 1 + ((i + 1) % n);
    indices.push(backCenterIdx, nxt, cur);
  }

  // 3. Smooth Filleted Perimeter Side Band
  const sideBaseIdx = positions.length / 3;
  for (let i = 0; i <= n; i++) {
    const p = ringPts[i % n];
    const u = i / n;
    positions.push(p.x, p.y, -hz);
    normals.push(p.nx, p.ny, 0);
    uvs.push(u, 0);

    positions.push(p.x, p.y, hz);
    normals.push(p.nx, p.ny, 0);
    uvs.push(u, 1);
  }
  for (let i = 0; i < n; i++) {
    const f0 = sideBaseIdx + i * 2;
    const b0 = f0 + 1;
    const f1 = f0 + 2;
    const b1 = f0 + 3;
    indices.push(f0, b0, f1, f1, b0, b1);
  }

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.indices = indices;
  vd.applyToMesh(mesh);
  return mesh;
}

/**
 * Builds a hero-grade 10.1" widescreen Windows 11 Field Survey Tablet Data Collector
 * (modelled after Leica CS35 / Trimble T100 / Panasonic Toughbook G2,
 * ~26.8 cm × 18.2 cm × 2.0 cm) on an articulated CNC split-jaw pole claw +
 * dual-socket RAM ball arm, with sculpted rounded corners, wrap-around MIL-STD-810H
 * corner bumpers, stainless Torx bezel fasteners, front status camera/ambient sensor,
 * recessed stylus garage + tether, tactile sculpted keypad, and crisp outdoor IPS display.
 */
export function buildWindowsSurveyTabletRig(
  scene: Scene,
  parent: TransformNode,
  mode: LandSurvCollectorMode,
  prefix: string,
): TransformNode {
  const group = new TransformNode(`${prefix}-windows-tablet-rig`, scene);
  group.parent = parent;

  const kit = getSurveyMaterialKit(scene);
  const screenMat = createLandSurvTabletScreenMaterial(scene, mode);
  const powerLedMat = makeGlowMaterial(scene, `${prefix}-tablet-pwr-led`, '#22c55e');
  const cyanAccentMat = makeGlowMaterial(scene, `${prefix}-tablet-cyan-accent`, '#22d3ee');
  const radioLinkLedMat = makeGlowMaterial(scene, `${prefix}-tablet-radio-led`, '#a3e635');

  // ── 1. CNC Split-Jaw Pole Claw Quick-Clamp (centered at x=0, z=0 on pole) ──
  const clampCollar = MeshBuilder.CreateCylinder(
    `${prefix}-pole-claw-collar`,
    {
      height: 0.048,
      diameter: 0.049,
      tessellation: 32,
    },
    scene,
  );
  clampCollar.parent = group;
  clampCollar.material = kit.castAnthracite;
  clampCollar.isPickable = false;

  // Top & bottom machined anodized chamfer rings on the pole clamp
  for (const sy of [-1, 1] as const) {
    const lip = MeshBuilder.CreateTorus(
      `${prefix}-pole-claw-lip-${sy}`,
      { diameter: 0.049, thickness: 0.0035, tessellation: 28 },
      scene,
    );
    lip.parent = group;
    lip.position.y = sy * 0.023;
    lip.material = kit.machinedAluminum;
    lip.isPickable = false;
  }

  // Split-jaw clevis ears + stainless M6 socket cap bolts on -X side
  const clevisEar = MeshBuilder.CreateBox(
    `${prefix}-pole-claw-clevis`,
    { width: 0.022, height: 0.040, depth: 0.024 },
    scene,
  );
  clevisEar.parent = group;
  clevisEar.position.set(-0.026, 0, 0);
  clevisEar.material = kit.castAnthracite;
  clevisEar.isPickable = false;

  // Ergonomic fluted 5-lobe tightening hand-knob on -X side of pole clamp
  createAlignedStrut(
    scene,
    group,
    `${prefix}-pole-claw-bolt`,
    new Vector3(-0.020, 0, 0),
    new Vector3(-0.058, 0, 0),
    0.010,
    0.010,
    kit.hardenedSteel,
    16,
  );
  const clawKnob = MeshBuilder.CreateCylinder(
    `${prefix}-pole-claw-knob`,
    {
      height: 0.020,
      diameterTop: 0.038,
      diameterBottom: 0.033,
      tessellation: 24,
    },
    scene,
  );
  clawKnob.parent = group;
  clawKnob.rotation.z = Math.PI / 2;
  clawKnob.position.set(-0.056, 0, 0);
  clawKnob.material = kit.rubberGrip;
  clawKnob.isPickable = false;

  const knobCap = MeshBuilder.CreateCylinder(
    `${prefix}-pole-claw-knob-cap`,
    { height: 0.003, diameter: 0.018, tessellation: 18 },
    scene,
  );
  knobCap.parent = group;
  knobCap.rotation.z = Math.PI / 2;
  knobCap.position.set(-0.067, 0, 0);
  knobCap.material = kit.safetyOrangeCoat;
  knobCap.isPickable = false;

  // ── 2. Articulated Double-Ball RAM C-Size Mount Arm ────────────────────────
  const poleBallPos = new Vector3(0.034, 0, -0.012);
  createAlignedStrut(
    scene,
    group,
    `${prefix}-ram-pole-neck`,
    new Vector3(0.018, 0, -0.004),
    poleBallPos,
    0.014,
    0.018,
    kit.machinedAluminum,
    16,
  );
  const poleBall = MeshBuilder.CreateSphere(
    `${prefix}-ram-ball-pole`,
    { diameter: 0.030, segments: 20 },
    scene,
  );
  poleBall.parent = group;
  poleBall.position.copyFrom(poleBallPos);
  poleBall.material = kit.rubberGrip;
  poleBall.isPickable = false;

  const cradleBallPos = new Vector3(0.148, 0.032, -0.058);
  const cradleBall = MeshBuilder.CreateSphere(
    `${prefix}-ram-ball-cradle`,
    { diameter: 0.030, segments: 20 },
    scene,
  );
  cradleBall.parent = group;
  cradleBall.position.copyFrom(cradleBallPos);
  cradleBall.material = kit.rubberGrip;
  cradleBall.isPickable = false;

  // Dual-rail dogbone socket arm (two parallel cast rails + flared socket cups)
  const armDir = cradleBallPos.subtract(poleBallPos);
  const armUp = new Vector3(0, 1, 0);
  const armSide = Vector3.Cross(armDir, armUp).normalize();
  for (const railSign of [-1, 1] as const) {
    const offset = new Vector3(0, railSign * 0.0085, 0);
    createAlignedStrut(
      scene,
      group,
      `${prefix}-ram-socket-rail-${railSign}`,
      poleBallPos.add(offset),
      cradleBallPos.add(offset),
      0.012,
      0.012,
      kit.castAnthracite,
      16,
    );
  }
  for (const [tag, pt] of [['pole', poleBallPos], ['cradle', cradleBallPos]] as const) {
    const cup = MeshBuilder.CreateSphere(
      `${prefix}-ram-cup-${tag}`,
      { diameter: 0.034, segments: 18, slice: 0.65 },
      scene,
    );
    cup.parent = group;
    cup.position.copyFrom(pt);
    cup.material = kit.castAnthracite;
    cup.isPickable = false;
  }

  // Sculpted T-handle tightening knob on center of RAM socket arm
  const armMid = Vector3.Center(poleBallPos, cradleBallPos);
  createAlignedStrut(
    scene,
    group,
    `${prefix}-ram-knob-stem`,
    armMid,
    armMid.add(armSide.scale(0.024)),
    0.011,
    0.014,
    kit.hardenedSteel,
    14,
  );
  const armWing = createRoundedSlabXY(
    scene,
    `${prefix}-ram-arm-wing`,
    0.048,
    0.016,
    0.012,
    0.005,
    4,
  );
  armWing.parent = group;
  armWing.position = armMid.add(armSide.scale(0.026));
  armWing.rotation.y = 0.35;
  armWing.material = kit.knurledBlackAnodized;
  armWing.isPickable = false;

  // ── 3. Landscape 10.1" Rugged Windows Survey Tablet + Cradle ───────────────
  const tabletNode = new TransformNode(`${prefix}-tablet-chassis-node`, scene);
  tabletNode.parent = group;
  tabletNode.position.set(0.172, 0.046, -0.078);
  // Angled ergonomically upward (~42°) toward operator & 3D orbit camera
  tabletNode.rotation.y = -0.24;
  tabletNode.rotation.x = 0.74;

  const tabW = 0.268; // 26.8 cm landscape width
  const tabH = 0.182; // 18.2 cm landscape height
  const tabD = 0.020; // 2.0 cm slim rugged thickness

  // Rear spring-loaded 4-claw RAM/Seco dock spine + AMPS diamond ball flange
  const cradlePlate = createRoundedSlabXY(
    scene,
    `${prefix}-tablet-cradle-plate`,
    0.152,
    tabH + 0.012,
    0.008,
    0.014,
    5,
  );
  cradlePlate.parent = tabletNode;
  cradlePlate.position.set(0, 0, tabD * 0.5 + 0.005);
  cradlePlate.material = kit.castAnthracite;
  cradlePlate.isPickable = false;

  for (const vSign of [-1, 1] as const) {
    const claw = createRoundedSlabXY(
      scene,
      `${prefix}-tablet-cradle-claw-${vSign}`,
      0.098,
      0.014,
      tabD + 0.012,
      0.004,
      4,
    );
    claw.parent = tabletNode;
    claw.position.set(0, vSign * (tabH * 0.5 + 0.003), 0.001);
    claw.material = kit.castAnthracite;
    claw.isPickable = false;
  }

  // Rear Long-Range Spread-Spectrum Radio / 5G Modem Pack + Articulated Dipole Antenna
  const radioPack = createRoundedSlabXY(
    scene,
    `${prefix}-tablet-radio-pack`,
    0.096,
    0.122,
    0.016,
    0.012,
    5,
  );
  radioPack.parent = tabletNode;
  radioPack.position.set(0.064, 0.012, tabD * 0.5 + 0.009);
  radioPack.material = kit.castMagnesiumDark;
  radioPack.isPickable = false;

  const radioSmaCollar = MeshBuilder.CreateCylinder(
    `${prefix}-tablet-radio-sma`,
    { height: 0.010, diameter: 0.013, tessellation: 16 },
    scene,
  );
  radioSmaCollar.parent = tabletNode;
  radioSmaCollar.position.set(0.092, tabH * 0.5 - 0.004, tabD * 0.5 + 0.009);
  radioSmaCollar.material = kit.brassHardware;
  radioSmaCollar.isPickable = false;

  const radioStub = MeshBuilder.CreateCylinder(
    `${prefix}-tablet-radio-stub`,
    { height: 0.078, diameterTop: 0.0085, diameterBottom: 0.0135, tessellation: 18 },
    scene,
  );
  radioStub.parent = tabletNode;
  radioStub.position.set(0.092, tabH * 0.5 + 0.036, tabD * 0.5 + 0.009);
  radioStub.material = kit.rubberGrip;
  radioStub.isPickable = false;

  const radioTipCap = MeshBuilder.CreateSphere(
    `${prefix}-tablet-radio-tip`,
    { diameter: 0.0085, segments: 12 },
    scene,
  );
  radioTipCap.parent = tabletNode;
  radioTipCap.position.set(0.092, tabH * 0.5 + 0.075, tabD * 0.5 + 0.009);
  radioTipCap.material = kit.rubberGrip;
  radioTipCap.isPickable = false;

  // Main Sculpted Rounded-Corner Magnesium-Alloy Tablet Chassis
  const chassis = createRoundedSlabXY(
    scene,
    `${prefix}-tablet-body`,
    tabW - 0.008,
    tabH - 0.008,
    tabD,
    0.018,
    6,
  );
  chassis.parent = tabletNode;
  chassis.material = kit.castMagnesiumDark;
  chassis.isPickable = true;
  chassis.metadata = { rawReplayDataCollector: true, rawReplayDataCollectorMode: mode };

  // Precision Machined Brushed-Anodized Front Perimeter Trim Ring
  const trimRing = createRoundedSlabXY(
    scene,
    `${prefix}-tablet-trim-ring`,
    tabW - 0.014,
    tabH - 0.014,
    0.0028,
    0.015,
    6,
  );
  trimRing.parent = tabletNode;
  trimRing.position.z = -tabD * 0.5 - 0.0014;
  trimRing.material = kit.machinedAluminum;
  trimRing.isPickable = false;

  // Matte-Graphite Recessed Front Display Bezel Deck (clean 2.2 mm step in front of trim)
  const bezelFrame = createRoundedSlabXY(
    scene,
    `${prefix}-tablet-bezel-frame`,
    tabW - 0.020,
    tabH - 0.020,
    0.0032,
    0.013,
    6,
  );
  bezelFrame.parent = tabletNode;
  bezelFrame.position.z = -tabD * 0.5 - 0.0030;
  bezelFrame.material = kit.matteGraphite;
  bezelFrame.isPickable = true;
  bezelFrame.metadata = { rawReplayDataCollector: true, rawReplayDataCollectorMode: mode };

  // 4 Sculpted Contoured MIL-STD-810H TPU Corner Shock Bumpers + Stainless Torx Bosses
  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const bx = sx * (tabW * 0.5 - 0.022);
      const by = sy * (tabH * 0.5 - 0.020);
      const bumper = createRoundedSlabXY(
        scene,
        `${prefix}-tablet-bumper-${sx}-${sy}`,
        0.056,
        0.050,
        tabD + 0.008,
        0.016,
        5,
      );
      bumper.parent = tabletNode;
      bumper.position.set(bx, by, 0);
      bumper.material = kit.rubberGrip;
      bumper.isPickable = false;

      // Chamfered teal-slate corner armor insert
      const accent = createRoundedSlabXY(
        scene,
        `${prefix}-tablet-corner-accent-${sx}-${sy}`,
        0.028,
        0.006,
        tabD + 0.0095,
        0.0025,
        3,
      );
      accent.parent = tabletNode;
      accent.position.set(sx * (tabW * 0.5 - 0.022), sy * (tabH * 0.5 + 0.0025), 0);
      accent.material = kit.leicaTealSlate;
      accent.isPickable = false;

      // Exposed stainless Torx bezel fastener screw head on each corner
      const torx = MeshBuilder.CreateCylinder(
        `${prefix}-tablet-torx-${sx}-${sy}`,
        { height: 0.0018, diameter: 0.0046, tessellation: 12 },
        scene,
      );
      torx.parent = tabletNode;
      torx.rotation.x = Math.PI / 2;
      torx.position.set(sx * (tabW * 0.5 - 0.016), sy * (tabH * 0.5 - 0.014), -tabD * 0.5 - 0.0048);
      torx.material = kit.hardenedSteel;
      torx.isPickable = false;
    }
  }

  // Side ribbed elastomer grip bolsters
  for (const sx of [-1, 1] as const) {
    const rail = createRoundedSlabXY(
      scene,
      `${prefix}-tablet-side-grip-${sx}`,
      0.011,
      tabH - 0.078,
      tabD + 0.0045,
      0.004,
      4,
    );
    rail.parent = tabletNode;
    rail.position.set(sx * (tabW * 0.5 - 0.0025), 0, 0);
    rail.material = kit.rubberGrip;
    rail.isPickable = false;
  }

  // Docked Capacitive Survey Stylus with Precision Tip + Clips along top recess
  const stylusBody = MeshBuilder.CreateCylinder(
    `${prefix}-tablet-stylus`,
    { height: 0.124, diameter: 0.0076, tessellation: 18 },
    scene,
  );
  stylusBody.parent = tabletNode;
  stylusBody.rotation.z = Math.PI / 2;
  stylusBody.position.set(-0.026, tabH * 0.5 + 0.0035, -0.002);
  stylusBody.material = kit.knurledBlackAnodized;
  stylusBody.isPickable = false;

  const stylusTip = MeshBuilder.CreateCylinder(
    `${prefix}-tablet-stylus-tip`,
    { height: 0.014, diameterTop: 0.002, diameterBottom: 0.0076, tessellation: 16 },
    scene,
  );
  stylusTip.parent = tabletNode;
  stylusTip.rotation.z = -Math.PI / 2;
  stylusTip.position.set(0.043, tabH * 0.5 + 0.0035, -0.002);
  stylusTip.material = kit.machinedAluminum;
  stylusTip.isPickable = false;

  for (const clipX of [-0.062, 0.010] as const) {
    const clip = MeshBuilder.CreateBox(
      `${prefix}-tablet-stylus-clip-${clipX}`,
      { width: 0.008, height: 0.009, depth: 0.011 },
      scene,
    );
    clip.parent = tabletNode;
    clip.position.set(clipX, tabH * 0.5 + 0.002, -0.002);
    clip.material = kit.castAnthracite;
    clip.isPickable = false;
  }

  // Illuminated High-DPI "LandSurv.ai" Windows Survey Display Plane (front = -Z)
  // Positioned with clean 2.2 mm clearance in front of bezelFrame so it never Z-fights!
  const lcdW = 0.208;
  const lcdH = 0.138;
  const lcdX = -0.012;
  const lcdZ = -tabD * 0.5 - 0.0056;
  const lcdPlane = MeshBuilder.CreatePlane(
    `${prefix}-tablet-landsurv-screen`,
    { width: lcdW, height: lcdH },
    scene,
  );
  lcdPlane.parent = tabletNode;
  lcdPlane.position.set(lcdX, 0, lcdZ);
  lcdPlane.material = screenMat;
  lcdPlane.isPickable = true;
  lcdPlane.metadata = { rawReplayDataCollector: true, rawReplayDataCollectorMode: mode };

  // Anti-Glare Satin Gorilla Glass Specular Cover Layer over LCD (+1.6 mm clearance)
  const glassCover = MeshBuilder.CreatePlane(
    `${prefix}-tablet-cover-glass`,
    { width: lcdW + 0.004, height: lcdH + 0.004 },
    scene,
  );
  glassCover.parent = tabletNode;
  glassCover.position.set(lcdX, 0, lcdZ - 0.0016);
  glassCover.material = kit.screenCoverGlass;
  glassCover.isPickable = false;

  // Front top-bezel webcam lens + ambient daylight sensor dot
  const camLens = MeshBuilder.CreateCylinder(
    `${prefix}-tablet-webcam`,
    { height: 0.0015, diameter: 0.0052, tessellation: 16 },
    scene,
  );
  camLens.parent = tabletNode;
  camLens.rotation.x = Math.PI / 2;
  camLens.position.set(lcdX, tabH * 0.5 - 0.0145, -tabD * 0.5 - 0.0050);
  camLens.material = kit.objectiveLensGlass;
  camLens.isPickable = false;

  // Right-Bezel Tactile Field Keypad Pod (D-Pad / Enter Measure Key + Function Keys + Dual Status LEDs)
  const keyX = tabW * 0.5 - 0.021;
  const keyZ = -tabD * 0.5 - 0.0058;
  for (let k = 0; k < 4; k++) {
    const ky = 0.045 - k * 0.025;
    const isMeasureEnter = k === 2;
    const hwKey = createRoundedSlabXY(
      scene,
      `${prefix}-tablet-hw-key-${k}`,
      0.0155,
      isMeasureEnter ? 0.019 : 0.0155,
      0.0036,
      0.0035,
      4,
    );
    hwKey.parent = tabletNode;
    hwKey.position.set(keyX, ky, keyZ);
    hwKey.material = isMeasureEnter ? cyanAccentMat : kit.knurledBlackAnodized;
    hwKey.isPickable = false;
  }

  for (const [idx, ledMat] of [[0, powerLedMat], [1, radioLinkLedMat]] as const) {
    const led = MeshBuilder.CreateSphere(
      `${prefix}-tablet-status-led-${idx}`,
      { diameter: 0.0042, segments: 12 },
      scene,
    );
    led.parent = tabletNode;
    led.position.set(keyX - 0.0035 + idx * 0.007, -0.056, keyZ);
    led.material = ledMat;
    led.isPickable = false;
  }

  return group;
}

export interface ModernGnssHeadRig {
  headRoot: TransformNode;
  statusRingMat: StandardMaterial;
  totalHeightM: number;
}

/**
 * Builds a hero-grade IMU tilt-compensating GNSS Smart Antenna Receiver
 * (modelled after Trimble R12i / Leica GS18i, ~16.0 cm diameter × 12.0 cm height)
 * using smooth 64-segment revolved lathe profiles (`CreateLathe`) for seamless
 * automotive-grade curvature:
 *  - Precision 5/8"-11 stainless quick-release bayonet adapter + knurled collar
 *  - Sculpted die-cast magnesium lower receiver bowl with recessed fluting & NFC badge
 *  - Recessed bottom LEMO 7-pin serial/power & TNC UHF ports with dust caps
 *  - Contoured TPU equatorial shock-absorbing overmold bumper with height-mark notch
 *  - Recessed 360° RTK status light-pipe channel + curved flush membrane control keypad
 *  - Seamless aerodynamic matte-white polycarbonate radome crown + laser-etched phase medallion
 */
export function buildModernGnssSmartAntenna(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
): ModernGnssHeadRig {
  const headRoot = new TransformNode(`${prefix}-smart-antenna-head`, scene);
  headRoot.parent = parent;

  const kit = getSurveyMaterialKit(scene);
  const statusRingMat = makeGlowMaterial(scene, `${prefix}-rtk-status-led`, '#a3e635');
  const btLedMat = makeGlowMaterial(scene, `${prefix}-bt-led`, '#38bdf8');
  const satLedMat = makeGlowMaterial(scene, `${prefix}-sat-led`, '#22d3ee');
  const pwrLedMat = makeGlowMaterial(scene, `${prefix}-pwr-led`, '#4ade80');

  // ── 1. Precision 5/8"-11 Stainless Quick-Release Mount & Knurled Collar (ARP y = 0) ──
  const qrProfile = [
    new Vector3(0.000, -0.024, 0),
    new Vector3(0.019, -0.024, 0),
    new Vector3(0.021, -0.021, 0),
    new Vector3(0.021, -0.010, 0),
    new Vector3(0.027, -0.006, 0),
    new Vector3(0.029,  0.000, 0),
    new Vector3(0.044,  0.002, 0),
    new Vector3(0.000,  0.002, 0),
  ];
  const qrAdapter = MeshBuilder.CreateLathe(
    `${prefix}-qr-collar`,
    { shape: qrProfile, tessellation: 48, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  qrAdapter.parent = headRoot;
  qrAdapter.material = kit.machinedAluminum;
  qrAdapter.isPickable = false;

  const qrKnurlBand = MeshBuilder.CreateCylinder(
    `${prefix}-qr-knurl-band`,
    { height: 0.009, diameter: 0.056, tessellation: 40 },
    scene,
  );
  qrKnurlBand.parent = headRoot;
  qrKnurlBand.position.y = -0.006;
  qrKnurlBand.material = kit.knurledSteel;
  qrKnurlBand.isPickable = false;

  const qrButton = MeshBuilder.CreateCylinder(
    `${prefix}-qr-push-button`,
    { height: 0.008, diameter: 0.011, tessellation: 18 },
    scene,
  );
  qrButton.parent = headRoot;
  qrButton.rotation.z = Math.PI / 2;
  qrButton.position.set(0.029, -0.006, 0);
  qrButton.material = kit.safetyOrangeCoat;
  qrButton.isPickable = false;

  // ── 2. Seamless Revolved Cast-Magnesium Lower Receiver Bowl (y = 0.002 .. 0.058 m) ──
  const lowerBowlProfile = [
    new Vector3(0.000, 0.002, 0),
    new Vector3(0.044, 0.002, 0),
    new Vector3(0.052, 0.005, 0),
    new Vector3(0.059, 0.011, 0),
    new Vector3(0.066, 0.022, 0),
    new Vector3(0.073, 0.036, 0),
    new Vector3(0.078, 0.049, 0),
    new Vector3(0.079, 0.057, 0),
    new Vector3(0.074, 0.059, 0),
    new Vector3(0.000, 0.059, 0),
  ];
  const lowerBowl = MeshBuilder.CreateLathe(
    `${prefix}-lower-housing`,
    { shape: lowerBowlProfile, tessellation: 64, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  lowerBowl.parent = headRoot;
  lowerBowl.material = kit.leicaTealSlate;
  lowerBowl.isPickable = false;

  // Machined anthracite base trim ring + dual recessed LEMO 7-pin I/O ports underneath
  const bottomTrim = MeshBuilder.CreateTorus(
    `${prefix}-bottom-trim`,
    { diameter: 0.106, thickness: 0.005, tessellation: 44 },
    scene,
  );
  bottomTrim.parent = headRoot;
  bottomTrim.position.y = 0.006;
  bottomTrim.material = kit.castAnthracite;
  bottomTrim.isPickable = false;

  for (const portAngle of [Math.PI * 0.72, -Math.PI * 0.72] as const) {
    const lemo = MeshBuilder.CreateCylinder(
      `${prefix}-lemo-port-${portAngle > 0 ? 'L' : 'R'}`,
      { height: 0.010, diameter: 0.013, tessellation: 16 },
      scene,
    );
    lemo.parent = headRoot;
    lemo.position.set(Math.cos(portAngle) * 0.042, 0.004, Math.sin(portAngle) * 0.042);
    lemo.rotation.z = Math.cos(portAngle) * 0.22;
    lemo.material = kit.hardenedSteel;
    lemo.isPickable = false;
  }

  // Sleek low-relief anodized magnesium structural fins around the lower bowl
  // (inset flush into the curved bowl profile — no bright white stripes!)
  const ribCount = 12;
  for (let r = 0; r < ribCount; r++) {
    const a = (r / ribCount) * Math.PI * 2;
    // Leave a clean wide window at -Z (a ≈ -π/2) for the curved front control bezel
    if (Math.sin(a) < -0.70) continue;
    const rib = createAlignedStrut(
      scene,
      headRoot,
      `${prefix}-housing-rib-${r}`,
      new Vector3(Math.cos(a) * 0.0585, 0.012, Math.sin(a) * 0.0585),
      new Vector3(Math.cos(a) * 0.0772, 0.051, Math.sin(a) * 0.0772),
      0.0038,
      0.0032,
      kit.castAnthracite,
      10,
    );
    rib.isPickable = false;
  }

  // ── 3. Contoured TPU Equatorial Overmold Shock Bumper (y = 0.056 .. 0.070 m) ──
  const bumperProfile = [
    new Vector3(0.072, 0.055, 0),
    new Vector3(0.0815, 0.058, 0),
    new Vector3(0.0835, 0.0625, 0),
    new Vector3(0.0820, 0.067, 0),
    new Vector3(0.075, 0.0695, 0),
  ];
  const bumper = MeshBuilder.CreateLathe(
    `${prefix}-equator-bumper`,
    { shape: bumperProfile, tessellation: 64, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  bumper.parent = headRoot;
  bumper.material = kit.rubberGrip;
  bumper.isPickable = false;

  // Precision brass slant-height measurement tab on the side of the bumper (+X)
  const heightMarkTab = MeshBuilder.CreateBox(
    `${prefix}-slant-height-tab`,
    { width: 0.005, height: 0.008, depth: 0.016 },
    scene,
  );
  heightMarkTab.parent = headRoot;
  heightMarkTab.position.set(0.083, 0.0625, 0);
  heightMarkTab.material = kit.machinedAluminum;
  heightMarkTab.isPickable = false;

  // ── 4. Recessed 360° RTK Status Light-Pipe Channel (y = 0.0715 m) ──────────
  const lightGroove = MeshBuilder.CreateCylinder(
    `${prefix}-led-groove-backing`,
    { height: 0.0065, diameter: 0.151, tessellation: 56 },
    scene,
  );
  lightGroove.parent = headRoot;
  lightGroove.position.y = 0.072;
  lightGroove.material = kit.matteGraphite;
  lightGroove.isPickable = false;

  const ledRing = MeshBuilder.CreateTorus(
    `${prefix}-rtk-led-ring`,
    {
      diameter: 0.1545,
      thickness: 0.0052,
      tessellation: 64,
    },
    scene,
  );
  ledRing.parent = headRoot;
  ledRing.position.y = 0.072;
  ledRing.material = statusRingMat;
  ledRing.isPickable = false;

  // ── 5. Flush Contoured Front Membrane Control & Multi-LED Bezel (-Z face) ──
  // Contoured rounded bezel nestled naturally into the 22° lower bowl slope
  const bezelNode = new TransformNode(`${prefix}-front-bezel-node`, scene);
  bezelNode.parent = headRoot;
  bezelNode.position.set(0, 0.036, -0.0695);
  bezelNode.rotation.x = 0.36;

  const bezelRim = createRoundedSlabXY(
    scene,
    `${prefix}-front-bezel-rim`,
    0.058,
    0.025,
    0.005,
    0.008,
    5,
  );
  bezelRim.parent = bezelNode;
  bezelRim.material = kit.castAnthracite;
  bezelRim.isPickable = false;

  const bezelFace = createRoundedSlabXY(
    scene,
    `${prefix}-front-bezel-face`,
    0.053,
    0.0205,
    0.003,
    0.0065,
    5,
  );
  bezelFace.parent = bezelNode;
  bezelFace.position.z = -0.0022;
  bezelFace.material = kit.matteGraphite;
  bezelFace.isPickable = false;

  // Tactile recessed power button with illuminated status halo ring
  const pwrHalo = MeshBuilder.CreateTorus(
    `${prefix}-pwr-halo`,
    { diameter: 0.0115, thickness: 0.0014, tessellation: 24 },
    scene,
  );
  pwrHalo.parent = bezelNode;
  pwrHalo.rotation.x = Math.PI / 2;
  pwrHalo.position.set(-0.0165, 0, -0.0042);
  pwrHalo.material = pwrLedMat;
  pwrHalo.isPickable = false;

  const pwrBtn = MeshBuilder.CreateCylinder(
    `${prefix}-pwr-btn`,
    { height: 0.0028, diameter: 0.0092, tessellation: 20 },
    scene,
  );
  pwrBtn.parent = bezelNode;
  pwrBtn.rotation.x = Math.PI / 2;
  pwrBtn.position.set(-0.0165, 0, -0.0046);
  pwrBtn.material = kit.knurledBlackAnodized;
  pwrBtn.isPickable = false;

  // Three crisp recessed optical LED lenses (Satellites, RTK Link, Bluetooth)
  const ledMaterials: Material[] = [satLedMat, statusRingMat, btLedMat];
  ledMaterials.forEach((mat, idx) => {
    const bezelCollar = MeshBuilder.CreateCylinder(
      `${prefix}-panel-led-bezel-${idx}`,
      { height: 0.0018, diameter: 0.0056, tessellation: 16 },
      scene,
    );
    bezelCollar.parent = bezelNode;
    bezelCollar.rotation.x = Math.PI / 2;
    bezelCollar.position.set(0.001 + idx * 0.0095, 0.0015, -0.0040);
    bezelCollar.material = kit.castAnthracite;
    bezelCollar.isPickable = false;

    const dot = MeshBuilder.CreateSphere(
      `${prefix}-panel-led-${idx}`,
      { diameter: 0.0038, segments: 12 },
      scene,
    );
    dot.parent = bezelNode;
    dot.position.set(0.001 + idx * 0.0095, 0.0015, -0.0048);
    dot.material = mat;
    dot.isPickable = false;
  });

  // ── 6. Seamless Revolved Matte-White Aerodynamic Radome Cap (y = 0.0745 .. 0.119 m) ──
  // Continuous C2-smooth lathe curve from the light-pipe lip up to the crown —
  // completely eliminates the flat seam line between collar cylinder and dome sphere!
  const radomeProfile: Vector3[] = [
    new Vector3(0.0755, 0.0745, 0),
    new Vector3(0.0780, 0.0765, 0),
    new Vector3(0.0774, 0.0835, 0),
  ];
  const crownSteps = 14;
  for (let s = 1; s <= crownSteps; s++) {
    const t = s / crownSteps; // 0..1 from shoulder to apex
    const theta = t * (Math.PI * 0.5);
    const r = Math.cos(theta) * 0.0774;
    const y = 0.0835 + Math.sin(theta) * 0.0345;
    radomeProfile.push(new Vector3(r, y, 0));
  }
  const radomeCap = MeshBuilder.CreateLathe(
    `${prefix}-radome-dome`,
    { shape: radomeProfile, tessellation: 64, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  radomeCap.parent = headRoot;
  radomeCap.material = kit.radomeMatteWhite;
  radomeCap.isPickable = false;

  // Top phase-center sight medallion + laser crosshair ring (y = 0.1185 m)
  const phaseCapOuter = MeshBuilder.CreateCylinder(
    `${prefix}-phase-center-cap`,
    { height: 0.0024, diameterTop: 0.034, diameterBottom: 0.038, tessellation: 36 },
    scene,
  );
  phaseCapOuter.parent = headRoot;
  phaseCapOuter.position.y = 0.1182;
  phaseCapOuter.material = kit.leicaTealSlate;
  phaseCapOuter.isPickable = false;

  const phaseCenterPip = MeshBuilder.CreateCylinder(
    `${prefix}-phase-center-pip`,
    { height: 0.0028, diameter: 0.008, tessellation: 20 },
    scene,
  );
  phaseCenterPip.parent = headRoot;
  phaseCenterPip.position.y = 0.1186;
  phaseCenterPip.material = kit.machinedAluminum;
  phaseCenterPip.isPickable = false;

  return {
    headRoot,
    statusRingMat,
    totalHeightM: 0.120,
  };
}

export interface PelicanCaseOptions {
  /** Exterior length along local X in metres (default 0.525 m, Pelican 1550 class). */
  lengthM?: number;
  /** Exterior width along local Z in metres (default 0.428 m, Pelican 1550 class). */
  widthM?: number;
  /** Total closed height along local Y in metres (default 0.212 m, Pelican 1550 class). */
  heightM?: number;
  /** Primary molded copolymer shell finish. */
  shellColor?: 'orange' | 'yellow' | 'graphite';
}

/**
 * Builds an authentic MIL-STD-810G injection-molded Pelican Protector hard transit
 * case (modelled after Pelican 1550 / 1600 survey cases) resting flat on local y = 0:
 * - Deep lower tub + hinged lid separated by a recessed watertight O-ring gasket seam
 * - Signature longitudinal top & side structural reinforcement ribs + recessed nameplate
 * - Molded corner shock bumpers
 * - 2 wide two-piece Double-Throw front latches (-Z) + 2 stainless-steel reinforced padlock protectors
 * - Centered circular GORE-TEX automatic pressure equalization purge valve beneath the front handle
 * - Overmolded fold-down front & side bail handles + 3 rear heavy-duty hinge knuckles (+Z)
 */
export function buildRuggedPelicanCase(
  scene: Scene,
  parent: TransformNode,
  prefix: string,
  options: PelicanCaseOptions = {},
): TransformNode {
  const caseRoot = new TransformNode(`${prefix}-pelican-case`, scene);
  caseRoot.parent = parent;

  const kit = getSurveyMaterialKit(scene);
  const length = options.lengthM ?? 0.525;
  const width = options.widthM ?? 0.428;
  const height = options.heightM ?? 0.212;
  const shellMat = options.shellColor === 'yellow'
    ? kit.safetyYellowCoat
    : options.shellColor === 'graphite'
      ? kit.castMagnesiumDark
      : kit.safetyOrangeCoat;

  const footH = 0.006;
  const seamH = 0.008;
  const tubH = (height - footH - seamH) * 0.72;
  const lidH = (height - footH - seamH) * 0.28;
  const tubCenterY = footH + tubH * 0.5;
  const seamY = footH + tubH + seamH * 0.5;
  const lidCenterY = footH + tubH + seamH + lidH * 0.5;
  const lidTopY = footH + tubH + seamH + lidH;

  // 1. 4 Molded Skid Feet Pads on Ground Plane (y = 0 .. footH)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const skid = MeshBuilder.CreateBox(
        `${prefix}-case-skid-${sx}-${sz}`,
        { width: length * 0.22, height: footH, depth: width * 0.22 },
        scene,
      );
      skid.parent = caseRoot;
      skid.position.set(sx * (length * 0.34), footH * 0.5, sz * (width * 0.34));
      skid.material = kit.rubberGrip;
      skid.isPickable = false;
    }
  }

  // 2. Deep Molded Lower Tub + Chamfered Perimeter Lip + Upper Lid Shell
  const lowerTub = MeshBuilder.CreateBox(
    `${prefix}-case-lower-tub`,
    { width: length - 0.014, height: tubH, depth: width - 0.014 },
    scene,
  );
  lowerTub.parent = caseRoot;
  lowerTub.position.y = tubCenterY;
  lowerTub.material = shellMat;
  lowerTub.isPickable = false;

  // Protruding tongue-and-groove gasket flange lip around the tub/lid parting line
  const tubFlange = MeshBuilder.CreateBox(
    `${prefix}-case-tub-flange`,
    { width: length, height: 0.014, depth: width },
    scene,
  );
  tubFlange.parent = caseRoot;
  tubFlange.position.y = seamY - 0.006;
  tubFlange.material = shellMat;
  tubFlange.isPickable = false;

  const gasketSeam = MeshBuilder.CreateBox(
    `${prefix}-case-oring-seam`,
    { width: length - 0.004, height: seamH, depth: width - 0.004 },
    scene,
  );
  gasketSeam.parent = caseRoot;
  gasketSeam.position.y = seamY;
  gasketSeam.material = kit.rubberGrip;
  gasketSeam.isPickable = false;

  const lidFlange = MeshBuilder.CreateBox(
    `${prefix}-case-lid-flange`,
    { width: length, height: 0.012, depth: width },
    scene,
  );
  lidFlange.parent = caseRoot;
  lidFlange.position.y = seamY + 0.006;
  lidFlange.material = shellMat;
  lidFlange.isPickable = false;

  const upperLid = MeshBuilder.CreateBox(
    `${prefix}-case-upper-lid`,
    { width: length - 0.014, height: lidH, depth: width - 0.014 },
    scene,
  );
  upperLid.parent = caseRoot;
  upperLid.position.y = lidCenterY;
  upperLid.material = shellMat;
  upperLid.isPickable = false;

  // Slightly crowned inner lid panel
  const lidCrown = MeshBuilder.CreateBox(
    `${prefix}-case-lid-crown`,
    { width: length - 0.044, height: 0.006, depth: width - 0.044 },
    scene,
  );
  lidCrown.parent = caseRoot;
  lidCrown.position.y = lidTopY + 0.002;
  lidCrown.material = shellMat;
  lidCrown.isPickable = false;

  // 3. 4 Heavy Corner Bumper Columns (signature Pelican reinforced corners)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const cornerBumper = MeshBuilder.CreateCylinder(
        `${prefix}-case-corner-${sx}-${sz}`,
        { height: height - footH - 0.004, diameter: 0.036, tessellation: 14 },
        scene,
      );
      cornerBumper.parent = caseRoot;
      cornerBumper.position.set(
        sx * (length * 0.5 - 0.014),
        footH + (height - footH) * 0.5,
        sz * (width * 0.5 - 0.014),
      );
      cornerBumper.material = shellMat;
      cornerBumper.isPickable = false;
    }
  }

  // 4. Signature Pelican Protector Top Lid Structural Ribs & Center Nameplate
  const ribOffsetsZ = [-0.34, -0.19, 0.19, 0.34].map(f => f * width);
  ribOffsetsZ.forEach((rz, idx) => {
    const topRib = MeshBuilder.CreateBox(
      `${prefix}-case-top-rib-${idx}`,
      { width: length - 0.068, height: 0.008, depth: 0.018 },
      scene,
    );
    topRib.parent = caseRoot;
    topRib.position.set(0, lidTopY + 0.006, rz);
    topRib.material = shellMat;
    topRib.isPickable = false;
  });

  // Recessed dark graphite Pelican-style ID / asset plaque in the center of the lid
  const idPlaqueBezel = MeshBuilder.CreateBox(
    `${prefix}-case-id-bezel`,
    { width: 0.148, height: 0.006, depth: 0.066 },
    scene,
  );
  idPlaqueBezel.parent = caseRoot;
  idPlaqueBezel.position.set(0, lidTopY + 0.005, 0);
  idPlaqueBezel.material = shellMat;
  idPlaqueBezel.isPickable = false;

  const idPlaque = MeshBuilder.CreateBox(
    `${prefix}-case-id-plate`,
    { width: 0.128, height: 0.007, depth: 0.048 },
    scene,
  );
  idPlaque.parent = caseRoot;
  idPlaque.position.set(0, lidTopY + 0.006, 0);
  idPlaque.material = kit.matteGraphite;
  idPlaque.isPickable = false;

  // Vertical side stiffening ribs along front/back & left/right tub walls
  for (const sz of [-1, 1] as const) {
    for (const rx of [-0.30, 0, 0.30]) {
      const vRib = MeshBuilder.CreateBox(
        `${prefix}-case-wall-rib-z-${sz}-${rx}`,
        { width: 0.016, height: tubH - 0.020, depth: 0.010 },
        scene,
      );
      vRib.parent = caseRoot;
      vRib.position.set(rx * length, tubCenterY, sz * (width * 0.5 - 0.004));
      vRib.material = shellMat;
      vRib.isPickable = false;
    }
  }

  // 5. Front (-Z) Hardware: 2 Double-Throw Latches, 2 Stainless Padlock Hasps, Fold-Down Handle & Purge Valve
  const frontZ = -width * 0.5;
  for (const lxSign of [-1, 1] as const) {
    const latchX = lxSign * (length * 0.27);
    // Molded protective rib guards flanking each latch
    for (const guardSide of [-1, 1] as const) {
      const guard = MeshBuilder.CreateBox(
        `${prefix}-case-latch-guard-${lxSign}-${guardSide}`,
        { width: 0.010, height: 0.078, depth: 0.022 },
        scene,
      );
      guard.parent = caseRoot;
      guard.position.set(latchX + guardSide * 0.032, seamY - 0.010, frontZ - 0.006);
      guard.material = shellMat;
      guard.isPickable = false;
    }

    // Black polymer Double-Throw latch paddle spanning across the gasket seam
    const latchPaddle = MeshBuilder.CreateBox(
      `${prefix}-case-double-throw-latch-${lxSign}`,
      { width: 0.048, height: 0.072, depth: 0.018 },
      scene,
    );
    latchPaddle.parent = caseRoot;
    latchPaddle.position.set(latchX, seamY - 0.008, frontZ - 0.009);
    latchPaddle.material = kit.knurledBlackAnodized;
    latchPaddle.isPickable = false;

    // Stainless-steel reinforced padlock protector hasp near outer front corners
    const haspX = lxSign * (length * 0.41);
    const haspTab = MeshBuilder.CreateBox(
      `${prefix}-case-padlock-hasp-${lxSign}`,
      { width: 0.022, height: 0.026, depth: 0.024 },
      scene,
    );
    haspTab.parent = caseRoot;
    haspTab.position.set(haspX, seamY, frontZ - 0.010);
    haspTab.material = kit.hardenedSteel;
    haspTab.isPickable = false;
  }

  // Automatic Pressure Equalization Valve (GORE-TEX purge knob centered under front handle)
  const purgeValveCollar = MeshBuilder.CreateCylinder(
    `${prefix}-case-purge-collar`,
    { height: 0.010, diameter: 0.032, tessellation: 18 },
    scene,
  );
  purgeValveCollar.parent = caseRoot;
  purgeValveCollar.rotation.x = Math.PI / 2;
  purgeValveCollar.position.set(0, seamY - 0.036, frontZ - 0.006);
  purgeValveCollar.material = kit.matteGraphite;
  purgeValveCollar.isPickable = false;

  const purgeValveCap = MeshBuilder.CreateCylinder(
    `${prefix}-case-purge-valve`,
    { height: 0.012, diameter: 0.022, tessellation: 16 },
    scene,
  );
  purgeValveCap.parent = caseRoot;
  purgeValveCap.rotation.x = Math.PI / 2;
  purgeValveCap.position.set(0, seamY - 0.036, frontZ - 0.011);
  purgeValveCap.material = kit.knurledBlackAnodized;
  purgeValveCap.isPickable = false;

  // Front Fold-Down Overmolded Rubber Carry Handle (resting folded down against tub)
  for (const hSign of [-1, 1] as const) {
    const lug = MeshBuilder.CreateBox(
      `${prefix}-case-handle-lug-${hSign}`,
      { width: 0.020, height: 0.028, depth: 0.024 },
      scene,
    );
    lug.parent = caseRoot;
    lug.position.set(hSign * 0.088, seamY - 0.012, frontZ - 0.010);
    lug.material = shellMat;
    lug.isPickable = false;

    const bailArm = MeshBuilder.CreateBox(
      `${prefix}-case-handle-arm-${hSign}`,
      { width: 0.014, height: 0.056, depth: 0.014 },
      scene,
    );
    bailArm.parent = caseRoot;
    bailArm.position.set(hSign * 0.082, seamY - 0.042, frontZ - 0.018);
    bailArm.material = kit.castAnthracite;
    bailArm.isPickable = false;
  }

  const frontGrip = MeshBuilder.CreateCylinder(
    `${prefix}-case-front-handle-grip`,
    { height: 0.156, diameter: 0.030, tessellation: 18 },
    scene,
  );
  frontGrip.parent = caseRoot;
  frontGrip.rotation.z = Math.PI / 2;
  frontGrip.position.set(0, seamY - 0.068, frontZ - 0.020);
  frontGrip.material = kit.rubberGrip;
  frontGrip.isPickable = false;

  // Side Fold-Down Haul Handles (+X and -X ends)
  for (const sideX of [-1, 1] as const) {
    const sideGrip = MeshBuilder.CreateCylinder(
      `${prefix}-case-side-handle-${sideX}`,
      { height: 0.124, diameter: 0.024, tessellation: 14 },
      scene,
    );
    sideGrip.parent = caseRoot;
    sideGrip.rotation.x = Math.PI / 2;
    sideGrip.position.set(sideX * (length * 0.5 + 0.012), seamY - 0.038, 0);
    sideGrip.material = kit.rubberGrip;
    sideGrip.isPickable = false;
  }

  // 6. Rear (+Z) Heavy-Duty Spine Hinges & Stabilizer Ribs
  const backZ = width * 0.5;
  for (const hx of [-0.30, 0, 0.30]) {
    const hinge = MeshBuilder.CreateBox(
      `${prefix}-case-rear-hinge-${hx}`,
      { width: 0.038, height: 0.064, depth: 0.020 },
      scene,
    );
    hinge.parent = caseRoot;
    hinge.position.set(hx * length, seamY, backZ + 0.006);
    hinge.material = shellMat;
    hinge.isPickable = false;
  }

  return caseRoot;
}
