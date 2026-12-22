import { Vector3 } from '@babylonjs/core';

/**
 * Keys that drive the Raw Replay free-fly camera. WASD slides the eye through
 * the site, Q/E drop and lift it, and Shift / Alt / Ctrl scale the speed.
 */
export const FREE_FLY_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
]);

/** Fly speed as a fraction of the current orbit radius, per second. */
const SPEED_PER_RADIUS = 0.9;

/** Bounds for the user-facing fly / walk speed multiplier. */
export const RAW_REPLAY_FLY_SPEED_MIN = 0.25;
export const RAW_REPLAY_FLY_SPEED_MAX = 4;
const MIN_SPEED = 0.5;
const MAX_SPEED = 40000;
const BOOST_MULTIPLIER = 4;
const PRECISION_MULTIPLIER = 0.25;

/** Radians per pixel of center-locked mouse look (industry-standard FPS feel). */
export const MOUSE_LOOK_SENSITIVITY = 0.0024;

/** Radians per pixel when dragging to look without pointer lock. */
export const DRAG_LOOK_SENSITIVITY = 0.005;

/** Guard against single-frame browser pointer-lock warp spikes. */
export const MOUSE_LOOK_MAX_DELTA_PX = 140;

/** Time constants (ms) for silky mouse-look micro-damping and fly inertia. */
export const FLY_LOOK_DAMPING_TAU_MS = 12;
export const FLY_ACCEL_TAU_MS = 55;
export const FLY_DECEL_TAU_MS = 70;
export const WALK_HEIGHT_TAU_MS = 35;

/** Clamp raw pointer movement deltas and discard non-finite browser values. */
export const clampMouseLookDelta = (
  dx: number,
  dy: number,
  maxDelta = MOUSE_LOOK_MAX_DELTA_PX,
): { dx: number; dy: number } => {
  const limit = Math.max(1, Number.isFinite(maxDelta) ? maxDelta : MOUSE_LOOK_MAX_DELTA_PX);
  const safeDx = Number.isFinite(dx) ? Math.min(limit, Math.max(-limit, dx)) : 0;
  const safeDy = Number.isFinite(dy) ? Math.min(limit, Math.max(-limit, dy)) : 0;
  return { dx: safeDx, dy: safeDy };
};

/** Unit view-forward vector derived directly from Babylon ArcRotateCamera angles. */
export const freeFlyForwardVector = (alpha: number, beta: number): Vector3 => {
  const sinBeta = Math.sin(beta);
  const forward = new Vector3(
    -Math.cos(alpha) * sinBeta,
    -Math.cos(beta),
    -Math.sin(alpha) * sinBeta,
  );
  if (forward.lengthSquared() < 1e-8) return new Vector3(0, 0, 1);
  return forward.normalize();
};

/**
 * Desired world-space free-fly velocity (units/sec) from camera orientation
 * and held keys. Deriving forward directly from (alpha, beta) ensures `W`
 * always flies toward the center of the viewport.
 */
export const freeFlyVelocity = (
  alpha: number,
  beta: number,
  radius: number,
  pressed: ReadonlySet<string>,
  speedScale = 1,
): Vector3 => {
  const forward = freeFlyForwardVector(alpha, beta);
  const right = new Vector3(forward.z, 0, -forward.x);
  if (right.lengthSquared() < 1e-8) right.set(1, 0, 0);
  right.normalize();

  const direction = Vector3.Zero();
  if (pressed.has('KeyW')) direction.addInPlace(forward);
  if (pressed.has('KeyS')) direction.subtractInPlace(forward);
  if (pressed.has('KeyD')) direction.addInPlace(right);
  if (pressed.has('KeyA')) direction.subtractInPlace(right);
  if (pressed.has('KeyE')) direction.y += 1;
  if (pressed.has('KeyQ')) direction.y -= 1;
  if (direction.lengthSquared() < 1e-8) return Vector3.Zero();

  const boost = pressed.has('ShiftLeft') || pressed.has('ShiftRight')
    ? BOOST_MULTIPLIER
    : 1;
  const precision = pressed.has('AltLeft')
    || pressed.has('AltRight')
    || pressed.has('ControlLeft')
    || pressed.has('ControlRight')
    ? PRECISION_MULTIPLIER
    : 1;
  const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.abs(radius) * SPEED_PER_RADIUS));
  const userScale = Number.isFinite(speedScale)
    ? Math.min(RAW_REPLAY_FLY_SPEED_MAX, Math.max(RAW_REPLAY_FLY_SPEED_MIN, speedScale))
    : 1;

  return direction.normalize().scaleInPlace(speed * boost * precision * userScale);
};

/**
 * Desired world-space ground-walk velocity (units/sec). Ignores pitch and Q/E.
 */
export const groundWalkVelocity = (
  alpha: number,
  pressed: ReadonlySet<string>,
  unitsPerSecond: number,
): Vector3 => {
  const forward = new Vector3(-Math.cos(alpha), 0, -Math.sin(alpha));
  const right = new Vector3(forward.z, 0, -forward.x);

  const direction = Vector3.Zero();
  if (pressed.has('KeyW')) direction.addInPlace(forward);
  if (pressed.has('KeyS')) direction.subtractInPlace(forward);
  if (pressed.has('KeyD')) direction.addInPlace(right);
  if (pressed.has('KeyA')) direction.subtractInPlace(right);
  if (direction.lengthSquared() < 1e-8) return Vector3.Zero();

  const speed = Math.max(0, Number.isFinite(unitsPerSecond) ? unitsPerSecond : 0);
  return direction.normalize().scaleInPlace(speed);
};

/**
 * Frame-rate-independent exponential velocity smoothing for smooth acceleration
 * and coast-to-rest deceleration without residual creeping drift.
 */
export const stepSmoothVelocity = (
  currentVelocity: Vector3,
  desiredVelocity: Vector3,
  dtMs: number,
  accelTauMs = FLY_ACCEL_TAU_MS,
  decelTauMs = FLY_DECEL_TAU_MS,
): Vector3 => {
  const dt = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
  const hasInput = desiredVelocity.lengthSquared() > 1e-10;
  const tau = hasInput ? accelTauMs : decelTauMs;
  const alpha = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
  const next = Vector3.Lerp(currentVelocity, desiredVelocity, alpha);
  if (!hasInput && next.lengthSquared() < 1e-6) {
    return Vector3.Zero();
  }
  return next;
};

/**
 * World-space step for the held free-fly keys.
 *
 * The eye is `cameraPosition`, the orbit pivot is ahead of it along the sight
 * line, so W/S travel along the full 3D view direction (look up to climb) and
 * A/D strafe horizontally. Q/E always move along world Y. Using the radius as
 * the speed reference keeps close inspection and wide aerial flight usable
 * with the same keys.
 */
export const freeFlyTranslation = (
  cameraPosition: Vector3,
  pivot: Vector3,
  radius: number,
  pressed: ReadonlySet<string>,
  dtMs: number,
  speedScale = 1,
): Vector3 => {
  const forward = pivot.subtract(cameraPosition);
  if (forward.lengthSquared() < 1e-8) forward.set(0, 0, 1);
  forward.normalize();

  // Horizontal right of the view direction (Babylon is left-handed).
  const right = new Vector3(forward.z, 0, -forward.x);
  if (right.lengthSquared() < 1e-8) right.set(1, 0, 0);
  right.normalize();

  const direction = Vector3.Zero();
  if (pressed.has('KeyW')) direction.addInPlace(forward);
  if (pressed.has('KeyS')) direction.subtractInPlace(forward);
  if (pressed.has('KeyD')) direction.addInPlace(right);
  if (pressed.has('KeyA')) direction.subtractInPlace(right);
  if (pressed.has('KeyE')) direction.y += 1;
  if (pressed.has('KeyQ')) direction.y -= 1;
  if (direction.lengthSquared() < 1e-8) return Vector3.Zero();

  const boost = pressed.has('ShiftLeft') || pressed.has('ShiftRight')
    ? BOOST_MULTIPLIER
    : 1;
  const precision = pressed.has('AltLeft')
    || pressed.has('AltRight')
    || pressed.has('ControlLeft')
    || pressed.has('ControlRight')
    ? PRECISION_MULTIPLIER
    : 1;
  const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.abs(radius) * SPEED_PER_RADIUS));

  const userScale = Number.isFinite(speedScale)
    ? Math.min(RAW_REPLAY_FLY_SPEED_MAX, Math.max(RAW_REPLAY_FLY_SPEED_MIN, speedScale))
    : 1;

  // Normalize so a two-key diagonal does not fly faster than one key.
  return direction
    .normalize()
    .scaleInPlace(speed * boost * precision * userScale * (Math.max(0, dtMs) / 1000));
};

/**
 * Ground-walk step. Unlike flight this ignores pitch: W/S follow the compass
 * heading the player faces, A/D strafe flat, and Q/E do nothing. The scene
 * lifts the eye onto the TIN separately so walking follows the terrain.
 */
export const groundWalkTranslation = (
  alpha: number,
  pressed: ReadonlySet<string>,
  unitsPerSecond: number,
  dtMs: number,
): Vector3 => {
  const forward = new Vector3(-Math.cos(alpha), 0, -Math.sin(alpha));
  const right = new Vector3(forward.z, 0, -forward.x);

  const direction = Vector3.Zero();
  if (pressed.has('KeyW')) direction.addInPlace(forward);
  if (pressed.has('KeyS')) direction.subtractInPlace(forward);
  if (pressed.has('KeyD')) direction.addInPlace(right);
  if (pressed.has('KeyA')) direction.subtractInPlace(right);
  if (direction.lengthSquared() < 1e-8) return Vector3.Zero();

  const speed = Math.max(0, Number.isFinite(unitsPerSecond) ? unitsPerSecond : 0);
  return direction.normalize().scaleInPlace(speed * (Math.max(0, dtMs) / 1000));
};

/** Eye offset from the orbit target used by Babylon's ArcRotateCamera. */
export const arcRotateEyeOffset = (alpha: number, beta: number, radius: number): Vector3 => {
  const sinBeta = Math.sin(beta);
  return new Vector3(
    Math.cos(alpha) * sinBeta * radius,
    Math.cos(beta) * radius,
    Math.sin(alpha) * sinBeta * radius,
  );
};

/**
 * Orbit target that holds the eye still while alpha/beta turn the view.
 * Dragging in free mode points the camera in place instead of swinging it
 * around a distant pivot.
 */
export const freeLookPivot = (
  eye: Vector3,
  alpha: number,
  beta: number,
  radius: number,
): Vector3 => eye.subtract(arcRotateEyeOffset(alpha, beta, radius));

/** How far the free camera stays above the sampled surface. */
export const FREE_FLY_SURFACE_CLEARANCE = 0.35;

/** Extra lift needed to keep an eye clear of the surface at its current X/Z. */
export const eyeLiftAboveSurface = (
  eyeY: number,
  surfaceY: number,
  clearance = FREE_FLY_SURFACE_CLEARANCE,
): number => Math.max(0, surfaceY + clearance - eyeY);

/** Orbit-target height that puts the eye `eyeHeight` above the ground. */
export const walkTargetY = (
  surfaceY: number,
  eyeOffsetY: number,
  eyeHeight: number,
): number => surfaceY + eyeHeight - eyeOffsetY;

/**
 * Keep a follow-orbit above the terrain. Going past horizontal lowers the eye
 * toward the pivot; if that arc would cross the surface, pull beta back to the
 * steepest safe angle. The terrain is resampled under the adjusted eye so a
 * hillside does not get clipped by a flat-height assumption.
 */
export const clampOrbitBetaAboveSurface = (
  target: Vector3,
  alpha: number,
  radius: number,
  beta: number,
  surfaceYAt: (worldX: number, worldZ: number) => number | null,
  clearance = FREE_FLY_SURFACE_CLEARANCE,
): number => {
  let safeBeta = beta;
  const orbitRadius = Math.max(0.001, radius);
  for (let pass = 0; pass < 3; pass += 1) {
    const offset = arcRotateEyeOffset(alpha, safeBeta, orbitRadius);
    const surfaceY = surfaceYAt(target.x + offset.x, target.z + offset.z);
    if (surfaceY == null) break;
    if (target.y + offset.y >= surfaceY + clearance) break;
    const cosLimit = (surfaceY + clearance - target.y) / orbitRadius;
    safeBeta = Math.min(safeBeta, Math.acos(Math.min(1, Math.max(-1, cosLimit))));
  }
  return safeBeta;
};
