// Small shared maths: angles, clamping, smoothing and simple vector helpers used by the flight
// model, the terrain, the cameras and the HUD. Everything here is pure, so it is easy to test.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const GRAVITY = 9.81;

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Frame rate independent approach: moves `a` toward `b` at a rate per second. */
export function damp(a, b, rate, dt) {
  return lerp(a, b, 1 - Math.exp(-rate * dt));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Wraps an angle to the range -PI..PI. */
export function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/** Wraps an angle to 0..360 degrees. */
export function wrapDegrees(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Shortest signed difference from `a` to `b`, in radians. */
export function angleDelta(a, b) {
  return wrapAngle(b - a);
}

/** Heading in degrees for a yaw where 0 points north (+z) and 90 points east (+x). */
export function yawToHeading(yaw) {
  return wrapDegrees(yaw * RAD);
}

export function headingToYaw(heading) {
  return wrapDegrees(heading) * DEG;
}

/** Compass bearing from one world point to another, in degrees. */
export function bearingBetween(fromX, fromZ, toX, toZ) {
  return wrapDegrees(Math.atan2(toX - fromX, toZ - fromZ) * RAD);
}

export function distance2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

export function distance3D(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/** Point in polygon test for flat world polygons in x and z. */
export function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i][0];
    const zi = polygon[i][1];
    const xj = polygon[j][0];
    const zj = polygon[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** The forward unit vector of a yaw and pitch, y up. */
export function forwardVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}

export function formatNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return '0';
  return value.toFixed(digits);
}

export function pad(value, width, fill = '0') {
  return String(Math.trunc(Math.abs(value))).padStart(width, fill);
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${pad(m, 2)}:${pad(s % 60, 2)}`;
}

export function metersToFeet(m) {
  return m * 3.28084;
}

export function mpsToKnots(mps) {
  return mps * 1.94384;
}

export function average(values) {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}
