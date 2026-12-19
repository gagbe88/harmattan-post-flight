// The four aircraft of the Harmattan Post fleet, each with its own performance numbers and its own
// polygon model built from fuselage sections, wings, tails, floats, wheels, nacelles and props.
// The renderer shades and projects these faces, so every aircraft is drawn differently in the chase
// view, in the cockpit view and on the rival's route.

const LIGHT = normalize([0.38, 0.86, 0.34]);

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function face(points, color, extra = {}) {
  return { p: points, c: color, ...extra };
}

function quad(a, b, c, d, color, extra = {}) {
  return face([a, b, c, d], color, extra);
}

/** A thin structural bar between two local points, drawn as a four sided prism. */
function bar(a, b, radius, color) {
  const axis = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  const helper = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize(cross(axis, helper));
  const v = cross(axis, u);
  const corners = (p) => [
    [p[0] + (u[0] + v[0]) * radius, p[1] + (u[1] + v[1]) * radius, p[2] + (u[2] + v[2]) * radius],
    [p[0] + (u[0] - v[0]) * radius, p[1] + (u[1] - v[1]) * radius, p[2] + (u[2] - v[2]) * radius],
    [p[0] - (u[0] + v[0]) * radius, p[1] - (u[1] + v[1]) * radius, p[2] - (u[2] + v[2]) * radius],
    [p[0] - (u[0] - v[0]) * radius, p[1] - (u[1] - v[1]) * radius, p[2] - (u[2] - v[2]) * radius],
  ];
  const ca = corners(a);
  const cb = corners(b);
  const faces = [];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    faces.push(quad(ca[i], ca[j], cb[j], cb[i], color));
  }
  return faces;
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function box(cx, cy, cz, w, h, d, color, yaw = 0) {
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const rotate = (x, z) => [cx + x * cos - z * sin, cz + x * sin + z * cos];
  const p = (x, y, z) => {
    const [px, pz] = rotate(x, z);
    return [px, cy + y, pz];
  };
  const a = p(-hw, -hh, -hd);
  const b = p(hw, -hh, -hd);
  const c = p(hw, -hh, hd);
  const d2 = p(-hw, -hh, hd);
  const e = p(-hw, hh, -hd);
  const f = p(hw, hh, -hd);
  const g = p(hw, hh, hd);
  const h2 = p(-hw, hh, hd);
  return [
    quad(e, f, g, h2, color),
    quad(a, b, c, d2, shade(color, 0.8)),
    quad(d2, c, g, h2, color),
    quad(b, a, e, f, shade(color, 0.9)),
    quad(a, d2, h2, e, shade(color, 0.86)),
    quad(c, b, f, g, shade(color, 0.94)),
  ];
}

function shade(hex, factor) {
  const value = hex.replace('#', '');
  const r = Math.min(255, Math.round(parseInt(value.slice(0, 2), 16) * factor));
  const g = Math.min(255, Math.round(parseInt(value.slice(2, 4), 16) * factor));
  const b = Math.min(255, Math.round(parseInt(value.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function ringSection(z, halfWidth, top, bottom) {
  return [
    [halfWidth, 0, z],
    [halfWidth * 0.72, top, z],
    [0, top, z],
    [-halfWidth * 0.72, top, z],
    [-halfWidth, 0, z],
    [-halfWidth * 0.72, bottom, z],
    [0, bottom, z],
    [halfWidth * 0.72, bottom, z],
  ];
}

/** A tapered fuselage from a list of {z, w, top, bottom} sections. */
function fuselage(sections, bodyColor, bellyColor) {
  const rings = sections.map((s) => ringSection(s.z, s.w, s.top, s.bottom));
  const faces = [];
  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    for (let k = 0; k < 8; k += 1) {
      const k2 = (k + 1) % 8;
      const color = k >= 4 && k <= 6 ? bellyColor : bodyColor;
      faces.push(quad(a[k], a[k2], b[k2], b[k], color));
    }
  }
  faces.push(face(rings[0], bodyColor));
  faces.push(face(rings[rings.length - 1], bodyColor));
  return faces;
}

function taperedWing({ xRoot, xTip, y, zLeadRoot, zTrailRoot, zLeadTip, zTrailTip, thick, color, accent, dihedral = 0 }) {
  const yTip = y + dihedral;
  const top = thick * 0.5;
  const rl = [xRoot, y + top, zLeadRoot];
  const rt = [xRoot, y + top, zTrailRoot];
  const tl = [xTip, yTip + top, zLeadTip];
  const tt = [xTip, yTip + top, zTrailTip];
  const rlb = [xRoot, y - top, zLeadRoot];
  const rtb = [xRoot, y - top, zTrailRoot];
  const tlb = [xTip, yTip - top, zLeadTip];
  const ttb = [xTip, yTip - top, zTrailTip];
  const faces = [
    quad(rl, rt, tt, tl, color),
    quad(rlb, tlb, ttb, rtb, shade(color, 0.82)),
    quad(rl, tl, tlb, rlb, shade(color, 0.9)),
    quad(rt, rtb, ttb, tt, shade(color, 0.74)),
    quad(tl, tt, ttb, tlb, accent ?? shade(color, 0.95)),
  ];
  if (accent) {
    const t = 0.72;
    const ax = xRoot + (xTip - xRoot) * t;
    const bx = xRoot + (xTip - xRoot) * 0.94;
    const ay = y + dihedral * t + top + 0.01;
    const by = y + dihedral * 0.94 + top + 0.01;
    const azl = zLeadRoot + (zLeadTip - zLeadRoot) * t;
    const azt = zTrailRoot + (zTrailTip - zTrailRoot) * t;
    const bzl = zLeadRoot + (zLeadTip - zLeadRoot) * 0.94;
    const bzt = zTrailRoot + (zTrailTip - zTrailRoot) * 0.94;
    faces.push(quad([ax, ay, azl], [ax, ay, azt], [bx, by, bzt], [bx, by, bzl], accent));
  }
  return faces;
}

function verticalFin({ zRoot, zTip, yRoot, yTip, chordRoot, chordTip, thick, color, accent }) {
  const h = thick * 0.5;
  const rl = [-h, yRoot, zRoot];
  const rt = [-h, yRoot, zRoot - chordRoot];
  const tl = [-h, yTip, zTip];
  const tt = [-h, yTip, zTip - chordTip];
  const rl2 = [h, yRoot, zRoot];
  const rt2 = [h, yRoot, zRoot - chordRoot];
  const tl2 = [h, yTip, zTip];
  const tt2 = [h, yTip, zTip - chordTip];
  return [
    quad(rl, rt, tt, tl, color),
    quad(rl2, tl2, tt2, rt2, shade(color, 0.9)),
    quad(rl, tl, tl2, rl2, accent ?? shade(color, 0.95)),
    quad(rt, rt2, tt2, tt, shade(color, 0.8)),
    quad(tl, tt, tt2, tl2, shade(color, 0.86)),
  ];
}

function horizontalStab({ xSpan, y, zLead, chordRoot, chordTip, thick, color, sweep = 0.3 }) {
  return taperedWing({
    xRoot: 0.12, xTip: xSpan, y, zLeadRoot: zLead, zTrailRoot: zLead - chordRoot,
    zLeadTip: zLead - sweep, zTrailTip: zLead - sweep - chordTip, thick, color,
  }).concat(taperedWing({
    xRoot: -0.12, xTip: -xSpan, y, zLeadRoot: zLead, zTrailRoot: zLead - chordRoot,
    zLeadTip: zLead - sweep, zTrailTip: zLead - sweep - chordTip, thick, color,
  }));
}

function floatHull({ x, y, zNose, zTail, radius, color, trim }) {
  const sections = [
    { z: zNose, w: radius * 0.18, top: radius * 0.18, bottom: -radius * 0.18 },
    { z: zNose - radius * 1.6, w: radius, top: radius * 0.7, bottom: -radius * 0.55 },
    { z: (zNose + zTail) * 0.5, w: radius, top: radius * 0.72, bottom: -radius * 0.5 },
    { z: zTail, w: radius * 0.55, top: radius * 0.42, bottom: -radius * 0.3 },
  ];
  const rings = sections.map((s) => ringSection(s.z, s.w, s.top, s.bottom).map((p) => [p[0] + x, p[1] + y, p[2]]));
  const faces = [];
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let k = 0; k < 8; k += 1) {
      const k2 = (k + 1) % 8;
      faces.push(quad(rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k], k >= 3 && k <= 5 ? trim : color));
    }
  }
  faces.push(face(rings[0], color));
  faces.push(face(rings[rings.length - 1], color));
  return faces;
}

function wheel({ x, y, z, radius, width, color, hub }) {
  const sides = 10;
  const faces = [];
  const ring = (dx) => {
    const points = [];
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2;
      points.push([x + dx, y + Math.sin(a) * radius, z + Math.cos(a) * radius]);
    }
    return points;
  };
  const left = ring(-width / 2);
  const right = ring(width / 2);
  for (let i = 0; i < sides; i += 1) {
    const j = (i + 1) % sides;
    faces.push(quad(left[i], left[j], right[j], right[i], shade(color, 0.82)));
  }
  faces.push(face(left, shade(color, 0.7)));
  faces.push(face(right, shade(color, 0.7)));
  faces.push(face(right.map((p) => [p[0] + Math.sign(x) * 0.01, p[1], p[2]]), hub));
  return faces;
}

function nacelle({ x, y, z, radius, length, color, accent }) {
  const faces = [];
  const sections = [
    { z: z - length * 0.5, w: radius * 0.45, top: radius * 0.45, bottom: -radius * 0.45 },
    { z: z - length * 0.2, w: radius, top: radius, bottom: -radius },
    { z: z + length * 0.5, w: radius * 0.75, top: radius * 0.75, bottom: -radius * 0.75 },
  ];
  const rings = sections.map((s) => ringSection(s.z, s.w, s.top, s.bottom).map((p) => [p[0] + x, p[1] + y, p[2]]));
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let k = 0; k < 8; k += 1) {
      const k2 = (k + 1) % 8;
      faces.push(quad(rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k], i === 0 ? accent : color));
    }
  }
  faces.push(face(rings[0], accent));
  return faces;
}

function canopy({ z0, z1, y, width, height, color }) {
  const p = (x, yy, z) => [x, yy, z];
  return [
    quad(p(-width, y, z0), p(width, y, z0), p(width * 0.55, y + height, z1 + (z0 - z1) * 0.35), p(-width * 0.55, y + height, z1 + (z0 - z1) * 0.35), color),
    quad(p(-width, y, z0), p(-width * 0.55, y + height, z1 + (z0 - z1) * 0.35), p(-width * 0.5, y, z1), p(-width, y, z1), color),
    quad(p(width, y, z0), p(width, y, z1), p(width * 0.5, y, z1), p(width * 0.55, y + height, z1 + (z0 - z1) * 0.35), color),
  ];
}

function buildFloatplane() {
  const livery = { body: '#ff7a59', wing: '#fff3dc', belly: '#f4e4c6', accent: '#0f9f9a', trim: '#f6a623' };
  const faces = fuselage([
    { z: -4.6, w: 0.24, top: 0.45, bottom: -0.32 },
    { z: -3.4, w: 0.42, top: 0.62, bottom: -0.42 },
    { z: -1.4, w: 0.68, top: 0.88, bottom: -0.55 },
    { z: 0.8, w: 0.76, top: 0.96, bottom: -0.6 },
    { z: 2.6, w: 0.64, top: 0.8, bottom: -0.52 },
    { z: 3.9, w: 0.4, top: 0.52, bottom: -0.36 },
    { z: 4.5, w: 0.16, top: 0.24, bottom: -0.2 },
  ], livery.body, livery.belly);
  faces.push(...taperedWing({ xRoot: 0.5, xTip: 6.3, y: 1.2, zLeadRoot: 1.5, zTrailRoot: -0.7, zLeadTip: 0.9, zTrailTip: -0.8, thick: 0.26, color: livery.wing, accent: livery.accent, dihedral: 0.25 }));
  faces.push(...taperedWing({ xRoot: -0.5, xTip: -6.3, y: 1.2, zLeadRoot: 1.5, zTrailRoot: -0.7, zLeadTip: 0.9, zTrailTip: -0.8, thick: 0.26, color: livery.wing, accent: livery.accent, dihedral: 0.25 }));
  faces.push(...verticalFin({ zRoot: -2.2, zTip: -4.1, yRoot: 0.4, yTip: 2.2, chordRoot: 2.1, chordTip: 1.1, thick: 0.14, color: livery.wing, accent: livery.trim }));
  faces.push(...horizontalStab({ xSpan: 2.4, y: 0.45, zLead: -2.3, chordRoot: 1.3, chordTip: 0.75, thick: 0.12, color: livery.wing }));
  faces.push(...floatHull({ x: 1.6, y: -1.8, zNose: 3.2, zTail: -2.7, radius: 0.5, color: livery.accent, trim: livery.trim }));
  faces.push(...floatHull({ x: -1.6, y: -1.8, zNose: 3.2, zTail: -2.7, radius: 0.5, color: livery.accent, trim: livery.trim }));
  faces.push(...bar([1.6, -1.3, 1.2], [0.7, -0.2, 0.9], 0.06, '#3b4a52'));
  faces.push(...bar([-1.6, -1.3, 1.2], [-0.7, -0.2, 0.9], 0.06, '#3b4a52'));
  faces.push(...bar([1.6, -1.3, -1.6], [0.7, -0.2, -1.2], 0.06, '#3b4a52'));
  faces.push(...bar([-1.6, -1.3, -1.6], [-0.7, -0.2, -1.2], 0.06, '#3b4a52'));
  faces.push(...bar([1.6, -1.3, 0.2], [1.2, -0.4, 0.2], 0.05, '#3b4a52'));
  faces.push(...bar([-1.6, -1.3, 0.2], [-1.2, -0.4, 0.2], 0.05, '#3b4a52'));
  faces.push(...canopy({ z0: 1.9, z1: 0.2, y: 0.92, width: 0.58, height: 0.5, color: '#9fe6e2' }));
  faces.push(...box(0, 0.1, -2.1, 0.05, 0.5, 0.7, livery.trim));
  return {
    faces,
    prop: { x: 0, y: 0.15, z: 4.7, radius: 1.55 },
    gear: 'floats',
    lights: [
      { p: [6.1, 1.35, 0.4], c: '#ff4d4d' },
      { p: [-6.1, 1.35, 0.4], c: '#4dff9e' },
      { p: [0, 2.2, -4.1], c: '#fff6c2' },
    ],
  };
}

function buildBushPlane() {
  const livery = { body: '#f5a524', wing: '#6b8f3a', belly: '#f7e2b0', accent: '#fff3dc', trim: '#e2603f' };
  const faces = fuselage([
    { z: -4.4, w: 0.3, top: 0.5, bottom: -0.3 },
    { z: -2.8, w: 0.5, top: 0.7, bottom: -0.42 },
    { z: -0.6, w: 0.7, top: 0.9, bottom: -0.55 },
    { z: 1.4, w: 0.72, top: 0.92, bottom: -0.58 },
    { z: 3.2, w: 0.55, top: 0.7, bottom: -0.45 },
    { z: 4.4, w: 0.2, top: 0.3, bottom: -0.22 },
  ], livery.body, livery.belly);
  faces.push(...taperedWing({ xRoot: 0.4, xTip: 5.9, y: -0.25, zLeadRoot: 1.6, zTrailRoot: -0.9, zLeadTip: 0.8, zTrailTip: -0.9, thick: 0.24, color: livery.wing, accent: livery.accent }));
  faces.push(...taperedWing({ xRoot: -0.4, xTip: -5.9, y: -0.25, zLeadRoot: 1.6, zTrailRoot: -0.9, zLeadTip: 0.8, zTrailTip: -0.9, thick: 0.24, color: livery.wing, accent: livery.accent }));
  faces.push(...verticalFin({ zRoot: -2.0, zTip: -4.0, yRoot: 0.4, yTip: 2.0, chordRoot: 2.0, chordTip: 0.9, thick: 0.13, color: livery.body, accent: livery.trim }));
  faces.push(...horizontalStab({ xSpan: 2.2, y: 0.4, zLead: -2.1, chordRoot: 1.25, chordTip: 0.7, thick: 0.11, color: livery.wing }));
  faces.push(...wheel({ x: 1.55, y: -1.05, z: 0.9, radius: 0.62, width: 0.3, color: '#2b3138', hub: livery.trim }));
  faces.push(...wheel({ x: -1.55, y: -1.05, z: 0.9, radius: 0.62, width: 0.3, color: '#2b3138', hub: livery.trim }));
  faces.push(...wheel({ x: 0, y: -0.75, z: -3.4, radius: 0.3, width: 0.2, color: '#2b3138', hub: livery.trim }));
  faces.push(...bar([1.5, -0.55, 0.9], [1.5, -0.45, 0.9], 0.05, '#3b4a52'));
  faces.push(...bar([-1.5, -0.55, 0.9], [-1.5, -0.45, 0.9], 0.05, '#3b4a52'));
  faces.push(...box(0, -0.78, 0.4, 1.0, 0.45, 2.2, livery.trim));
  faces.push(...canopy({ z0: 2.4, z1: 0.4, y: 0.88, width: 0.6, height: 0.55, color: '#bfe6d0' }));
  return {
    faces,
    prop: { x: 0, y: 0.12, z: 4.55, radius: 1.45 },
    gear: 'wheels',
    lights: [
      { p: [5.7, -0.05, 0.3], c: '#ff4d4d' },
      { p: [-5.7, -0.05, 0.3], c: '#4dff9e' },
      { p: [0, 2.0, -4.0], c: '#fff6c2' },
    ],
  };
}

function buildTwinCarrier() {
  const livery = { body: '#0f9f9a', wing: '#fff3dc', belly: '#e9d7b8', accent: '#ff7a59', trim: '#f6a623' };
  const faces = fuselage([
    { z: -5.4, w: 0.32, top: 0.55, bottom: -0.35 },
    { z: -3.6, w: 0.58, top: 0.8, bottom: -0.5 },
    { z: -1.0, w: 0.85, top: 1.05, bottom: -0.7 },
    { z: 1.6, w: 0.86, top: 1.05, bottom: -0.7 },
    { z: 3.8, w: 0.68, top: 0.85, bottom: -0.55 },
    { z: 5.0, w: 0.3, top: 0.42, bottom: -0.3 },
  ], livery.body, livery.belly);
  faces.push(...taperedWing({ xRoot: 0.5, xTip: 7.4, y: 0.35, zLeadRoot: 2.1, zTrailRoot: -1.0, zLeadTip: 1.1, zTrailTip: -0.9, thick: 0.3, color: livery.wing, accent: livery.accent, dihedral: 0.2 }));
  faces.push(...taperedWing({ xRoot: -0.5, xTip: -7.4, y: 0.35, zLeadRoot: 2.1, zTrailRoot: -1.0, zLeadTip: 1.1, zTrailTip: -0.9, thick: 0.3, color: livery.wing, accent: livery.accent, dihedral: 0.2 }));
  faces.push(...verticalFin({ zRoot: -2.4, zTip: -4.6, yRoot: 0.5, yTip: 2.1, chordRoot: 2.2, chordTip: 1.0, thick: 0.14, color: livery.body, accent: livery.trim }));
  faces.push(...horizontalStab({ xSpan: 2.9, y: 0.5, zLead: -2.6, chordRoot: 1.4, chordTip: 0.8, thick: 0.13, color: livery.wing }));
  faces.push(...nacelle({ x: 2.6, y: 0.25, z: 1.9, radius: 0.52, length: 2.5, color: livery.wing, accent: livery.accent }));
  faces.push(...nacelle({ x: -2.6, y: 0.25, z: 1.9, radius: 0.52, length: 2.5, color: livery.wing, accent: livery.accent }));
  faces.push(...wheel({ x: 1.4, y: -1.2, z: 0.7, radius: 0.5, width: 0.26, color: '#2b3138', hub: livery.trim }));
  faces.push(...wheel({ x: -1.4, y: -1.2, z: 0.7, radius: 0.5, width: 0.26, color: '#2b3138', hub: livery.trim }));
  faces.push(...wheel({ x: 0, y: -0.95, z: 3.9, radius: 0.34, width: 0.2, color: '#2b3138', hub: livery.trim }));
  faces.push(...canopy({ z0: 3.2, z1: 1.0, y: 1.0, width: 0.68, height: 0.55, color: '#a9e7ee' }));
  faces.push(...box(0, 0.3, -2.9, 0.06, 0.7, 0.9, livery.trim));
  return {
    faces,
    prop: { x: 0, y: 0.15, z: 5.2, radius: 1.4 },
    prop2: { x: 2.6, y: 0.25, z: 3.2, radius: 1.35 },
    prop3: { x: -2.6, y: 0.25, z: 3.2, radius: 1.35 },
    gear: 'wheels',
    lights: [
      { p: [7.2, 0.55, 0.6], c: '#ff4d4d' },
      { p: [-7.2, 0.55, 0.6], c: '#4dff9e' },
      { p: [0, 2.1, -4.6], c: '#fff6c2' },
    ],
  };
}

function buildRescueAmphibian() {
  const livery = { body: '#fff6e2', wing: '#ffb38a', belly: '#ff7a59', accent: '#0f9f9a', trim: '#e2603f' };
  const faces = fuselage([
    { z: -5.0, w: 0.34, top: 0.55, bottom: -0.4 },
    { z: -3.2, w: 0.62, top: 0.85, bottom: -0.62 },
    { z: -0.6, w: 0.92, top: 1.1, bottom: -0.95 },
    { z: 1.8, w: 0.94, top: 1.12, bottom: -0.98 },
    { z: 3.8, w: 0.72, top: 0.9, bottom: -0.7 },
    { z: 4.8, w: 0.34, top: 0.48, bottom: -0.3 },
  ], livery.body, livery.belly);
  faces.push(...taperedWing({ xRoot: 0.5, xTip: 6.8, y: 1.25, zLeadRoot: 1.9, zTrailRoot: -0.8, zLeadTip: 1.0, zTrailTip: -0.9, thick: 0.28, color: livery.wing, accent: livery.accent, dihedral: 0.18 }));
  faces.push(...taperedWing({ xRoot: -0.5, xTip: -6.8, y: 1.25, zLeadRoot: 1.9, zTrailRoot: -0.8, zLeadTip: 1.0, zTrailTip: -0.9, thick: 0.28, color: livery.wing, accent: livery.accent, dihedral: 0.18 }));
  faces.push(...verticalFin({ zRoot: -2.2, zTip: -4.4, yRoot: 0.5, yTip: 2.3, chordRoot: 2.3, chordTip: 1.1, thick: 0.15, color: livery.body, accent: livery.accent }));
  faces.push(...horizontalStab({ xSpan: 2.6, y: 0.5, zLead: -2.4, chordRoot: 1.3, chordTip: 0.8, thick: 0.12, color: livery.wing }));
  faces.push(...box(1.9, -0.85, 0.3, 1.1, 0.35, 3.0, livery.accent));
  faces.push(...box(-1.9, -0.85, 0.3, 1.1, 0.35, 3.0, livery.accent));
  faces.push(...wheel({ x: 1.9, y: -1.15, z: 0.9, radius: 0.4, width: 0.22, color: '#2b3138', hub: livery.trim }));
  faces.push(...wheel({ x: -1.9, y: -1.15, z: 0.9, radius: 0.4, width: 0.22, color: '#2b3138', hub: livery.trim }));
  faces.push(...canopy({ z0: 3.0, z1: 0.9, y: 1.05, width: 0.7, height: 0.55, color: '#bdeef2' }));
  faces.push(...box(0, 0.4, -2.8, 0.06, 0.8, 0.9, livery.trim));
  faces.push(...box(0, 0.1, 0.2, 0.9, 0.55, 1.0, livery.trim));
  return {
    faces,
    prop: { x: 0, y: 0.15, z: 5.0, radius: 1.5 },
    gear: 'amphibian',
    lights: [
      { p: [6.6, 1.4, 0.4], c: '#ff4d4d' },
      { p: [-6.6, 1.4, 0.4], c: '#4dff9e' },
      { p: [0, 2.3, -4.4], c: '#fff6c2' },
    ],
  };
}

export const AIRCRAFT = [
  {
    id: 'kestrel', code: 'KF 2', name: 'Kestrel Float', role: 'Lagoon floatplane',
    blurb: 'High wing, two floats, gentle at low speed and happy on any lagoon. The post office workhorse.',
    cruise: 46, stall: 21, maxSpeed: 64, thrust: 9400, drag: 2.95, mass: 1650, cargo: 180,
    turn: 1.0, burn: 0.4, approach: 26, tank: 120, gearType: 'floats', gearRetractable: false,
    livery: { body: '#ff7a59', wing: '#fff3dc', accent: '#0f9f9a' },
    stats: { speed: 2, handling: 4, cargo: 2, shortField: 4 },
    mesh: buildFloatplane(),
  },
  {
    id: 'acacia', code: 'AC 3', name: 'Acacia Bush', role: 'Savanna bush plane',
    blurb: 'Low wing and fat tires for saltpan dirt, slow enough to land almost anywhere, tough as a thorn tree.',
    cruise: 41, stall: 17.5, maxSpeed: 57, thrust: 8600, drag: 2.7, mass: 1400, cargo: 260,
    turn: 1.1, burn: 0.36, approach: 22, tank: 100, gearType: 'wheels', gearRetractable: false,
    livery: { body: '#f5a524', wing: '#6b8f3a', accent: '#e2603f' },
    stats: { speed: 2, handling: 5, cargo: 3, shortField: 5 },
    mesh: buildBushPlane(),
  },
  {
    id: 'courier', code: 'CT 7', name: 'Courier Twin', role: 'Twin mail carrier',
    blurb: 'Two engines, a long fuselage and a cargo hold for the market sacks. Fast, heavy, thirsty.',
    cruise: 62, stall: 26, maxSpeed: 82, thrust: 14200, drag: 2.7, mass: 2600, cargo: 420,
    turn: 0.85, burn: 0.62, approach: 31, tank: 170, gearType: 'wheels', gearRetractable: true,
    livery: { body: '#0f9f9a', wing: '#fff3dc', accent: '#ff7a59' },
    stats: { speed: 5, handling: 3, cargo: 5, shortField: 2 },
    mesh: buildTwinCarrier(),
  },
  {
    id: 'pelican', code: 'PR 4', name: 'Pelican Rescue', role: 'Rescue amphibian',
    blurb: 'Boat hull and sponsons, wheels for the strip and a belly for the water. Built for the medevac run.',
    cruise: 52, stall: 23, maxSpeed: 70, thrust: 11000, drag: 2.85, mass: 2050, cargo: 300,
    turn: 1.0, burn: 0.48, approach: 28, tank: 145, gearType: 'amphibian', gearRetractable: true,
    livery: { body: '#fff6e2', wing: '#ffb38a', accent: '#0f9f9a' },
    stats: { speed: 3, handling: 4, cargo: 3, shortField: 4 },
    mesh: buildRescueAmphibian(),
  },
];

export const AIRCRAFT_BY_ID = new Map(AIRCRAFT.map((spec) => [spec.id, spec]));

export function aircraftById(id) {
  return AIRCRAFT_BY_ID.get(id) ?? AIRCRAFT[0];
}

export function meshLight() {
  return LIGHT;
}
