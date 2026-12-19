// The bright lagoon renderer: a perspective camera, a turquoise water plane and a warm sky, the
// mangrove islands, the savanna coast and the red plateau, the six runways with PAPI lights and
// windsocks, the harbour town and its lighthouse, fishing boats, the stilt village, the glowing
// rings, the weather fronts, and the aircraft drawn from their own polygon meshes.

import { AIRFIELDS, ISLAND_DEFS, LIGHTHOUSE, MAINLAND, PLATEAU, runwayFrame, runwayPoint, isOnRunway } from './lagoonTerrainAndAirfields.js';
import { clamp, damp, DEG, lerp, RAD, wrapAngle } from './mathUtils.js';
import { FRONT_KINDS, drawWeatherOverlay, frontStrength, sampleWeather } from './weather3Fronts.js';
import { papiLights } from './landingGraderPapi.js';

const NEAR = 0.7;
const LIGHT = normalize([0.38, 0.86, 0.34]);

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

export function createCamera() {
  return { pos: { x: 0, y: 200, z: 0 }, yaw: 0, pitch: 0, roll: 0, fov: 64 };
}

export function focalLength(height, fovDegrees) {
  return height / 2 / Math.tan((fovDegrees * Math.PI) / 360);
}

/** World point to camera space: x right, y up, z forward. */
export function cameraSpace(cam, p) {
  const dx = p.x - cam.pos.x;
  const dy = p.y - cam.pos.y;
  const dz = p.z - cam.pos.z;
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const x1 = dx * cy - dz * sy;
  const z1 = dx * sy + dz * cy;
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const y2 = dy * cp - z1 * sp;
  const z2 = dy * sp + z1 * cp;
  const cr = Math.cos(cam.roll);
  const sr = Math.sin(cam.roll);
  return { x: x1 * cr - y2 * sr, y: x1 * sr + y2 * cr, z: z2 };
}

export function projectCamera(cam, point, width, height) {
  const f = focalLength(height, cam.fov);
  return { x: width / 2 + (f * point.x) / point.z, y: height / 2 - (f * point.y) / point.z, z: point.z };
}

export function projectPoint(cam, p, width, height) {
  const c = cameraSpace(cam, p);
  if (c.z <= NEAR) return null;
  return projectCamera(cam, c, width, height);
}

function clipNear(poly) {
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const aIn = a.z > NEAR;
    const bIn = b.z > NEAR;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
    }
  }
  return out;
}

function worldPolygon(cam, points) {
  return clipNear(points.map((p) => cameraSpace(cam, p)));
}

function fillPolygon(ctx, cam, width, height, points, fill, stroke = null, lineWidth = 1) {
  const poly = worldPolygon(cam, points);
  if (poly.length < 3) return false;
  ctx.beginPath();
  poly.forEach((point, index) => {
    const screen = projectCamera(cam, point, width, height);
    if (index === 0) ctx.moveTo(screen.x, screen.y);
    else ctx.lineTo(screen.x, screen.y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  return true;
}

function strokeWorldLine(ctx, cam, width, height, a, b, color, lineWidth = 1) {
  const ca = cameraSpace(cam, a);
  const cb = cameraSpace(cam, b);
  const points = clipNear([ca, cb]);
  if (points.length < 2) return;
  const pa = projectCamera(cam, points[0], width, height);
  const pb = projectCamera(cam, points[1], width, height);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.lineTo(pb.x, pb.y);
  ctx.stroke();
}

function groundDisc(cam, x, z, radius, y, steps = 20) {
  const points = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    points.push({ x: x + Math.cos(a) * radius, y, z: z + Math.sin(a) * radius });
  }
  return points;
}

function drawSkyAndWater(ctx, width, height, cam, scene) {
  const f = focalLength(height, cam.fov);
  const horizon = height / 2 + f * Math.tan(cam.pitch);
  const night = scene.night ? 0.65 : 0;
  ctx.save();
  ctx.translate(width / 2, horizon);
  ctx.rotate(-cam.roll);

  const water = ctx.createLinearGradient(0, 0, 0, height * 1.6);
  water.addColorStop(0, night ? '#2a7f8c' : '#c3f5e9');
  water.addColorStop(0.18, night ? '#1a6d80' : '#7ce8dc');
  water.addColorStop(0.6, night ? '#0d4f68' : '#22b9c0');
  water.addColorStop(1, night ? '#0a3348' : '#0a7f9a');
  ctx.fillStyle = water;
  ctx.fillRect(-width * 2, 0, width * 4, height * 2.2);

  const sky = ctx.createLinearGradient(0, -height * 1.5, 0, 0);
  sky.addColorStop(0, night ? '#0f3d63' : '#1d86d8');
  sky.addColorStop(0.45, night ? '#2d6f96' : '#58b8ee');
  sky.addColorStop(0.78, night ? '#b5795c' : '#b9e8fa');
  sky.addColorStop(1, night ? '#f0a45e' : '#fdf3d8');
  ctx.fillStyle = sky;
  ctx.fillRect(-width * 2, -height * 2.2, width * 4, height * 2.2);

  const haze = ctx.createLinearGradient(0, -70, 0, 90);
  haze.addColorStop(0, 'rgba(255, 244, 214, 0)');
  haze.addColorStop(0.55, night ? 'rgba(240, 168, 104, 0.45)' : 'rgba(255, 246, 220, 0.75)');
  haze.addColorStop(1, 'rgba(255, 238, 196, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-width * 2, -80, width * 4, 180);
  ctx.restore();
}

function drawSun(ctx, width, height, cam, scene) {
  const azimuth = 2.1;
  const elevation = 0.52;
  const distance = 9000;
  const sun = {
    x: cam.pos.x + Math.sin(azimuth) * Math.cos(elevation) * distance,
    y: cam.pos.y + Math.sin(elevation) * distance,
    z: cam.pos.z + Math.cos(azimuth) * Math.cos(elevation) * distance,
  };
  const point = projectPoint(cam, sun, width, height);
  if (!point) return;
  const radius = scene.night ? 90 : 150;
  const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
  glow.addColorStop(0, scene.night ? 'rgba(255, 206, 140, 0.95)' : 'rgba(255, 252, 226, 0.98)');
  glow.addColorStop(0.22, scene.night ? 'rgba(255, 168, 96, 0.5)' : 'rgba(255, 240, 186, 0.7)');
  glow.addColorStop(1, 'rgba(255, 232, 170, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds(ctx, width, height, cam, time) {
  const clouds = [
    [-1400, 1250, 600], [900, 1050, 520], [2400, 1500, 760], [-3200, 1600, 820],
    [4200, 1300, 640], [-600, 900, 420], [1800, 820, 380], [-2600, 980, 440],
    [3400, 1900, 900], [-4400, 1450, 700], [600, 1800, 680], [2600, 1150, 520],
  ];
  for (const [cx, cz, size] of clouds) {
    const drift = Math.sin(time * 0.02 + cx) * 40;
    const center = { x: cx + drift, y: 760 + size * 0.35, z: cz };
    const point = projectPoint(cam, center, width, height);
    if (!point) continue;
    const f = focalLength(height, cam.fov);
    const radius = (f * size) / point.z;
    if (radius < 4) continue;
    ctx.save();
    ctx.globalAlpha = 0.82;
    const puff = ctx.createRadialGradient(point.x, point.y, radius * 0.1, point.x, point.y, radius);
    puff.addColorStop(0, 'rgba(255, 253, 242, 0.95)');
    puff.addColorStop(0.6, 'rgba(252, 246, 230, 0.72)');
    puff.addColorStop(1, 'rgba(248, 240, 220, 0)');
    ctx.fillStyle = puff;
    for (let i = 0; i < 5; i += 1) {
      const angle = i * 1.3 + cx;
      const ox = Math.cos(angle) * radius * 0.55;
      const oy = Math.sin(angle * 0.7) * radius * 0.18;
      ctx.beginPath();
      ctx.ellipse(point.x + ox, point.y + oy, radius * (0.62 - i * 0.06), radius * (0.34 - i * 0.03), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawMainland(ctx, width, height, cam) {
  const points = MAINLAND.map(([x, z]) => ({ x, y: 6, z }));
  fillPolygon(ctx, cam, width, height, points, '#a9ca67', '#7fae4f', 1.5);
  const patch = MAINLAND.map(([x, z]) => ({ x: x * 0.82 + 240, y: 6.2, z: z * 0.86 + 120 }));
  fillPolygon(ctx, cam, width, height, patch, 'rgba(206, 174, 86, 0.32)');
}

function drawPlateau(ctx, width, height, cam) {
  const edge = PLATEAU.map(([x, z]) => ({ x, y: 140, z }));
  for (let i = 0; i < edge.length; i += 1) {
    const a = edge[i];
    const b = edge[(i + 1) % edge.length];
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    if (midX < cam.pos.x - 3000 || midZ < cam.pos.z - 3000) continue;
    fillPolygon(ctx, cam, width, height, [
      { x: a.x, y: 140, z: a.z }, { x: b.x, y: 140, z: b.z }, { x: b.x, y: 0, z: b.z }, { x: a.x, y: 0, z: a.z },
    ], 'rgba(154, 76, 48, 0.9)', 'rgba(126, 60, 38, 0.8)', 1);
  }
  fillPolygon(ctx, cam, width, height, edge, '#c4633c', '#8f4527', 1.6);
  const top = PLATEAU.map(([x, z]) => ({ x: x * 0.98 + 24, y: 140.2, z: z * 0.98 + 20 }));
  fillPolygon(ctx, cam, width, height, top, 'rgba(210, 122, 78, 0.4)');
}

function treeColor(tone) {
  if (tone < 0.33) return '#2c7d43';
  if (tone < 0.66) return '#3d9550';
  return '#1f6b3c';
}

function drawTree(ctx, cam, width, height, tree) {
  const base = { x: tree.x, y: 2.5, z: tree.z };
  const top = { x: tree.x, y: 2.5 + tree.height, z: tree.z };
  const p0 = projectPoint(cam, base, width, height);
  const p1 = projectPoint(cam, top, width, height);
  if (!p0 || !p1) return;
  const f = focalLength(height, cam.fov);
  const radius = Math.max(1.2, (f * tree.radius) / p0.z);
  ctx.strokeStyle = 'rgba(92, 62, 34, 0.8)';
  ctx.lineWidth = Math.max(1, radius * 0.22);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();
  ctx.fillStyle = treeColor(tree.tone);
  ctx.beginPath();
  ctx.arc(p1.x, p1.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 210, 0.18)';
  ctx.beginPath();
  ctx.arc(p1.x - radius * 0.28, p1.y - radius * 0.3, radius * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawIslands(ctx, width, height, cam, scene) {
  const islands = scene.world.islands
    .map((island) => ({ island, distance: Math.hypot(island.cx - cam.pos.x, island.cz - cam.pos.z) }))
    .sort((a, b) => b.distance - a.distance);
  for (const { island } of islands) {
    for (const [dx, dz, r] of island.blobs) {
      fillPolygon(ctx, cam, width, height, groundDisc(cam, island.cx + dx, island.cz + dz, r * 1.55, 0.08), 'rgba(104, 238, 216, 0.4)');
      fillPolygon(ctx, cam, width, height, groundDisc(cam, island.cx + dx, island.cz + dz, r * 1.06, 0.9), '#f7e4b4');
      fillPolygon(ctx, cam, width, height, groundDisc(cam, island.cx + dx, island.cz + dz, r * 0.84, 2.1), '#2f8f4e');
    }
  }
  const trees = [];
  for (const island of scene.world.islands) {
    for (const tree of island.trees) {
      const distance = Math.hypot(tree.x - cam.pos.x, tree.z - cam.pos.z);
      if (distance < 4600) trees.push({ tree, distance });
    }
  }
  trees.sort((a, b) => b.distance - a.distance);
  for (const { tree } of trees) drawTree(ctx, cam, width, height, tree);
}

function drawWaterStreaks(ctx, width, height, cam, time, scene) {
  const spacing = 150;
  const baseX = Math.round(cam.pos.x / spacing) * spacing;
  const baseZ = Math.round(cam.pos.z / spacing) * spacing;
  ctx.save();
  for (let ix = -7; ix <= 7; ix += 1) {
    for (let iz = -7; iz <= 7; iz += 1) {
      const seed = (ix * 73 + iz * 131 + 17) % 97;
      const x = baseX + ix * spacing + Math.sin(time * 0.4 + seed) * 22;
      const z = baseZ + iz * spacing + Math.cos(time * 0.33 + seed) * 18;
      if (Math.hypot(x - cam.pos.x, z - cam.pos.z) < 40) continue;
      const a = projectPoint(cam, { x, y: 0.15, z }, width, height);
      const b = projectPoint(cam, { x: x + 22 + (seed % 18), y: 0.15, z: z + 6 }, width, height);
      if (!a || !b) continue;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 + (seed % 7) * 0.012})`;
      ctx.lineWidth = Math.max(0.6, 90 / a.z);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawRunway(ctx, width, height, cam, field, scene) {
  const frame = runwayFrame(field);
  const surfaceColor = field.surface === 'asphalt' ? '#3f464d' : field.surface === 'coral' ? '#c98f5f' : '#b38354';
  const corners = [
    runwayPoint(field, 0, -field.width / 2, 0.12),
    runwayPoint(field, field.length, -field.width / 2, 0.12),
    runwayPoint(field, field.length, field.width / 2, 0.12),
    runwayPoint(field, 0, field.width / 2, 0.12),
  ];
  fillPolygon(ctx, cam, width, height, corners, surfaceColor, 'rgba(40, 44, 48, 0.55)', 1.4);
  fillPolygon(ctx, cam, width, height, corners.map((p) => ({ ...p, y: p.y + 0.04 })), field.surface === 'asphalt' ? '#4a525a' : '#d29b68');

  const dashCount = 12;
  for (let i = 0; i < dashCount; i += 1) {
    const along = 60 + (i * (field.length - 120)) / dashCount;
    const dash = [
      runwayPoint(field, along, -1.1, 0.2),
      runwayPoint(field, along + 22, -1.1, 0.2),
      runwayPoint(field, along + 22, 1.1, 0.2),
      runwayPoint(field, along, 1.1, 0.2),
    ];
    fillPolygon(ctx, cam, width, height, dash, 'rgba(250, 246, 224, 0.9)');
  }
  for (const end of [8, field.length - 8]) {
    for (let i = -4; i <= 4; i += 1) {
      const key = [
        runwayPoint(field, end, i * 3.1 - 1.1, 0.2),
        runwayPoint(field, end + 14, i * 3.1 - 1.1, 0.2),
        runwayPoint(field, end + 14, i * 3.1 + 1.1, 0.2),
        runwayPoint(field, end, i * 3.1 + 1.1, 0.2),
      ];
      fillPolygon(ctx, cam, width, height, key, 'rgba(255, 250, 232, 0.88)');
    }
  }
  const thresholdBar = [
    runwayPoint(field, 3, -field.width / 2, 0.22),
    runwayPoint(field, 7, -field.width / 2, 0.22),
    runwayPoint(field, 7, field.width / 2, 0.22),
    runwayPoint(field, 3, field.width / 2, 0.22),
  ];
  fillPolygon(ctx, cam, width, height, thresholdBar, 'rgba(255, 250, 232, 0.95)');
  for (const side of [-1, 1]) {
    const bar = [
      runwayPoint(field, 150, side * 5 - 2, 0.2),
      runwayPoint(field, 190, side * 5 - 2, 0.2),
      runwayPoint(field, 190, side * 5 + 2, 0.2),
      runwayPoint(field, 150, side * 5 + 2, 0.2),
    ];
    fillPolygon(ctx, cam, width, height, bar, 'rgba(255, 246, 214, 0.8)');
  }

  if (scene.flight && Math.hypot(field.x - scene.flight.pos.x, field.z - scene.flight.pos.z) < 5200) {
    const lights = papiLights(field, scene.flight.pos.x, scene.flight.pos.z, scene.flight.pos.y);
    for (const light of lights) {
      const p = projectPoint(cam, { x: light.x, y: light.y, z: light.z }, width, height);
      if (!p) continue;
      const f = focalLength(height, cam.fov);
      const radius = Math.max(2.4, (f * 2.0) / p.z);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius * 5.2);
      glow.addColorStop(0, light.white ? 'rgba(255, 255, 250, 0.98)' : 'rgba(255, 96, 70, 0.95)');
      glow.addColorStop(1, light.white ? 'rgba(255, 255, 230, 0)' : 'rgba(255, 80, 50, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(18, 48, 56, 0.75)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = light.white ? '#fffdf2' : '#ff5340';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sockBase = runwayPoint(field, 46, field.width / 2 + 16, 0);
  const sockTop = { ...sockBase, y: sockBase.y + 7 };
  strokeWorldLine(ctx, cam, width, height, sockBase, sockTop, '#f2e9d4', 2);
  const wind = scene.weatherSample?.wind ?? { x: 4, z: 0 };
  const windAngle = Math.atan2(wind.x, wind.z);
  const sockEnd = { x: sockTop.x + Math.sin(windAngle) * 9, y: sockTop.y - 2.4, z: sockTop.z + Math.cos(windAngle) * 9 };
  const sockA = projectPoint(cam, sockTop, width, height);
  const sockB = projectPoint(cam, sockEnd, width, height);
  if (sockA && sockB) {
    const nx = -(sockB.y - sockA.y);
    const ny = sockB.x - sockA.x;
    const length = Math.hypot(nx, ny) || 1;
    const w = Math.max(2, Math.abs(sockB.x - sockA.x) * 0.12);
    ctx.fillStyle = '#f6a623';
    ctx.beginPath();
    ctx.moveTo(sockA.x + (nx / length) * w, sockA.y + (ny / length) * w);
    ctx.lineTo(sockA.x - (nx / length) * w, sockA.y - (ny / length) * w);
    ctx.lineTo(sockB.x, sockB.y);
    ctx.closePath();
    ctx.fill();
  }

  const tower = runwayPoint(field, 70, -field.width / 2 - 44, 0);
  drawBox(ctx, cam, width, height, { x: tower.x, z: tower.z, y: field.elev, w: 10, d: 10, h: 24, wall: '#f7ecd4', roof: '#e2603f' });
  const glass = runwayPoint(field, 70, -field.width / 2 - 44, 0);
  drawBox(ctx, cam, width, height, { x: glass.x, z: glass.z, y: field.elev + 24, w: 12, d: 12, h: 5, wall: '#9fe6e2', roof: '#0f9f9a' });

  for (const side of [-1, 1]) {
    const hangar = runwayPoint(field, 170 + side * 40, side * (field.width / 2 + 54), 0);
    drawBox(ctx, cam, width, height, { x: hangar.x, z: hangar.z, y: field.elev, w: 34, d: 24, h: 11, wall: '#f6e7c8', roof: '#e2603f' });
  }

  for (let i = 0; i <= 10; i += 1) {
    const along = (i / 10) * field.length;
    for (const side of [-1, 1]) {
      const p = runwayPoint(field, along, side * (field.width / 2 + 3), 0.5);
      const screen = projectPoint(cam, p, width, height);
      if (!screen) continue;
      ctx.fillStyle = scene.night ? 'rgba(255, 234, 168, 0.92)' : 'rgba(255, 252, 236, 0.75)';
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, Math.max(1.2, (42 + (scene.nightLights ?? 0) * 30) / screen.z), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (scene.night) {
    for (let i = 0; i <= 10; i += 1) {
      const along = (i / 10) * field.length;
      for (const side of [-1, 1]) {
        const p = runwayPoint(field, along, side * (field.width / 2 + 3), 0.6);
        const screen = projectPoint(cam, p, width, height);
        if (!screen) continue;
        const pulse = 0.5 + Math.sin(scene.time * 3 + i) * 0.3;
        ctx.fillStyle = `rgba(255, 230, 150, ${0.5 + pulse * 0.4})`;
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, Math.max(1.4, 60 / screen.z), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const threshold = runwayPoint(field, 0, 0, 0);
  const labelPoint = projectPoint(cam, { x: threshold.x, y: field.elev + 2, z: threshold.z }, width, height);
  if (labelPoint && labelPoint.z < 2400 && labelPoint.z > 900) {
    ctx.save();
    ctx.font = `700 ${clamp(900 / labelPoint.z, 10, 22)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(18, 60, 70, 0.9)';
    ctx.strokeStyle = 'rgba(255, 246, 224, 0.9)';
    ctx.lineWidth = 3;
    ctx.textAlign = 'center';
    ctx.strokeText(`${field.id} ${field.name}`, labelPoint.x, labelPoint.y - 10);
    ctx.fillText(`${field.id} ${field.name}`, labelPoint.x, labelPoint.y - 10);
    ctx.restore();
  }
}

function drawBox(ctx, cam, width, height, box) {
  const hw = box.w / 2;
  const hd = box.d / 2;
  const cos = Math.cos(box.yaw ?? 0);
  const sin = Math.sin(box.yaw ?? 0);
  const rotate = (x, z) => [x * cos - z * sin, x * sin + z * cos];
  const p = (x, y, z) => {
    const [rx, rz] = rotate(x, z);
    return { x: box.x + rx, y: box.y + y, z: box.z + rz };
  };
  const corners = [
    p(-hw, 0, -hd), p(hw, 0, -hd), p(hw, 0, hd), p(-hw, 0, hd),
    p(-hw, box.h, -hd), p(hw, box.h, -hd), p(hw, box.h, hd), p(-hw, box.h, hd),
  ];
  const faces = [
    { points: [corners[4], corners[5], corners[6], corners[7]], color: box.roof },
    { points: [corners[0], corners[1], corners[5], corners[4]], color: box.wall },
    { points: [corners[1], corners[2], corners[6], corners[5]], color: shadeColor(box.wall, 0.86) },
    { points: [corners[2], corners[3], corners[7], corners[6]], color: box.wall },
    { points: [corners[3], corners[0], corners[4], corners[7]], color: shadeColor(box.wall, 0.86) },
  ];
  for (const face of faces) fillPolygon(ctx, cam, width, height, face.points, face.color, 'rgba(40, 70, 70, 0.18)', 0.8);
}

function shadeColor(hex, factor) {
  const value = hex.replace('#', '');
  const r = Math.min(255, Math.round(parseInt(value.slice(0, 2), 16) * factor));
  const g = Math.min(255, Math.round(parseInt(value.slice(2, 4), 16) * factor));
  const b = Math.min(255, Math.round(parseInt(value.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function drawTown(ctx, width, height, cam, scene) {
  const items = [];
  for (const building of scene.world.town) {
    items.push({ ...building, y: 4 });
  }
  for (const stall of scene.world.market) {
    items.push({ ...stall, y: 4, wall: '#f6d9a8', roof: stall.roof });
  }
  items.sort((a, b) => Math.hypot(b.x - cam.pos.x, b.z - cam.pos.z) - Math.hypot(a.x - cam.pos.x, a.z - cam.pos.z));
  for (const building of items) drawBox(ctx, cam, width, height, building);
  for (const stall of scene.world.market) {
    const roof = [
      { x: stall.x - stall.w / 2, y: stall.y + stall.h + 3, z: stall.z },
      { x: stall.x, y: stall.y + stall.h + 6.5, z: stall.z - stall.d / 2 },
      { x: stall.x + stall.w / 2, y: stall.y + stall.h + 3, z: stall.z },
      { x: stall.x, y: stall.y + stall.h + 6.5, z: stall.z + stall.d / 2 },
    ];
    fillPolygon(ctx, cam, width, height, roof, stall.roof, 'rgba(120, 60, 30, 0.35)', 1);
  }
}

function drawLighthouse(ctx, width, height, cam, scene) {
  const base = { x: LIGHTHOUSE.x, y: 2.5, z: LIGHTHOUSE.z };
  const top = { x: LIGHTHOUSE.x, y: 2.5 + LIGHTHOUSE.height, z: LIGHTHOUSE.z };
  const pBase = projectPoint(cam, base, width, height);
  const pTop = projectPoint(cam, top, width, height);
  if (!pBase || !pTop) return;
  const f = focalLength(height, cam.fov);
  const widthBase = (f * 5.5) / pBase.z;
  const widthTop = (f * 3.4) / pTop.z;
  const bands = 6;
  for (let i = 0; i < bands; i += 1) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const y0 = lerp(pBase.y, pTop.y, t0);
    const y1 = lerp(pBase.y, pTop.y, t1);
    const w0 = lerp(widthBase, widthTop, t0);
    const w1 = lerp(widthBase, widthTop, t1);
    ctx.fillStyle = i % 2 === 0 ? '#fff6e2' : '#e2603f';
    ctx.beginPath();
    ctx.moveTo(pBase.x - w0, y0);
    ctx.lineTo(pBase.x + w0, y0);
    ctx.lineTo(pBase.x + w1, y1);
    ctx.lineTo(pBase.x - w1, y1);
    ctx.closePath();
    ctx.fill();
  }
  const lampY = pTop.y - (f * 3) / pTop.z;
  const glow = ctx.createRadialGradient(pTop.x, lampY, 0, pTop.x, lampY, Math.max(8, widthTop * 4));
  glow.addColorStop(0, 'rgba(255, 250, 210, 0.95)');
  glow.addColorStop(0.4, 'rgba(255, 224, 140, 0.5)');
  glow.addColorStop(1, 'rgba(255, 220, 130, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pTop.x, lampY, Math.max(8, widthTop * 4), 0, Math.PI * 2);
  ctx.fill();
}

function drawBoats(ctx, width, height, cam, scene) {
  for (const boat of scene.world.boats) {
    const p = projectPoint(cam, { x: boat.x, y: 0.8, z: boat.z }, width, height);
    if (!p || p.z > 5200) continue;
    const f = focalLength(height, cam.fov);
    const size = (f * boat.length) / p.z;
    if (size < 1.5) continue;
    const heading = (boat.heading * Math.PI) / 180;
    const dx = Math.sin(heading) * size * 0.5;
    const dz = Math.cos(heading) * size * 0.22;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = boat.hull;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.55, size * 0.2, heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = Math.max(0.8, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.1);
    ctx.lineTo(0, -size * 0.85);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 250, 235, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.78);
    ctx.lineTo(size * 0.34, -size * 0.5);
    ctx.lineTo(0, -size * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-dx * 0.7, -dz, size * 0.7, size * 0.12, heading, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawVillage(ctx, width, height, cam, scene) {
  const intensity = scene.burning ?? 0;
  for (const house of scene.world.villageHouses) {
    drawBox(ctx, cam, width, height, { ...house, y: 2.5, wall: '#e9d3ad', roof: house.roof });
  }
  if (intensity <= 0) return;
  const f = focalLength(height, cam.fov);
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const x = scene.world.village.x + Math.cos(angle) * 60;
    const z = scene.world.village.z + Math.sin(angle) * 60;
    const p = projectPoint(cam, { x, y: 8, z }, width, height);
    if (!p) continue;
    const radius = Math.max(4, (f * 7 * intensity) / p.z);
    const flicker = 0.7 + Math.sin(scene.time * 9 + i * 1.7) * 0.3;
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius * 2.2);
    glow.addColorStop(0, `rgba(255, 240, 180, ${0.85 * intensity})`);
    glow.addColorStop(0.35, `rgba(255, 156, 60, ${0.7 * intensity * flicker})`);
    glow.addColorStop(1, 'rgba(220, 70, 30, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 214, 120, ${0.85 * intensity})`;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - radius * flicker);
    ctx.lineTo(p.x + radius * 0.5, p.y + radius * 0.4);
    ctx.lineTo(p.x - radius * 0.5, p.y + radius * 0.4);
    ctx.closePath();
    ctx.fill();
    const smoke = projectPoint(cam, { x, y: 26 + Math.sin(scene.time + i) * 4, z }, width, height);
    if (smoke) {
      ctx.fillStyle = `rgba(96, 92, 84, ${0.22 * intensity})`;
      ctx.beginPath();
      ctx.arc(smoke.x, smoke.y, radius * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTargets(ctx, width, height, cam, scene) {
  const mission = scene.mission;
  if (!mission) return;
  const target = mission.target;
  if (!target) return;
  if (mission.sortie.type === 'airdrop' || mission.sortie.type === 'sar') {
    const radius = target.r;
    fillPolygon(ctx, cam, width, height, groundDisc(cam, target.x, target.z, radius, 0.5, 24), 'rgba(255, 122, 89, 0.18)', 'rgba(255, 122, 89, 0.85)', 2);
    const p = projectPoint(cam, { x: target.x, y: 1, z: target.z }, width, height);
    if (p) {
      ctx.save();
      ctx.strokeStyle = '#ff6b4a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 12, p.y);
      ctx.lineTo(p.x + 12, p.y);
      ctx.moveTo(p.x, p.y - 12);
      ctx.lineTo(p.x, p.y + 12);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (mission.sortie.type === 'sar') {
    const p = projectPoint(cam, { x: target.x, y: 4, z: target.z }, width, height);
    if (p) {
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26);
      glow.addColorStop(0, 'rgba(255, 90, 70, 0.7)');
      glow.addColorStop(1, 'rgba(255, 90, 70, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRings(ctx, width, height, cam, scene) {
  const mission = scene.mission;
  if (!mission) return;
  const f = focalLength(height, cam.fov);
  for (let i = 0; i < mission.rings.length; i += 1) {
    const ring = mission.rings[i];
    if (ring.passed) continue;
    const p = projectPoint(cam, { x: ring.x, y: ring.y, z: ring.z }, width, height);
    if (!p) continue;
    const radius = (f * ring.r) / p.z;
    if (radius < 2) continue;
    const next = i === mission.nextRing;
    const pulse = 0.75 + Math.sin(scene.time * 3.2 + i) * 0.12;
    ctx.save();
    const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.55, p.x, p.y, radius * 1.7);
    glow.addColorStop(0, next ? 'rgba(255, 232, 120, 0)' : 'rgba(255, 232, 120, 0)');
    glow.addColorStop(0.6, next ? 'rgba(255, 214, 90, 0.16)' : 'rgba(255, 214, 90, 0.1)');
    glow.addColorStop(1, 'rgba(255, 210, 80, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = next ? '#ffe066' : 'rgba(255, 224, 102, 0.55)';
    ctx.lineWidth = Math.max(1.5, radius * 0.09);
    ctx.shadowColor = 'rgba(255, 214, 70, 0.9)';
    ctx.shadowBlur = Math.max(4, radius * 0.4);
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 250, 220, 0.85)';
    ctx.lineWidth = Math.max(0.8, radius * 0.03);
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 0.93, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function transformMesh(spec, pos, yaw, pitch, roll) {
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  return (point) => {
    const x0 = point[0];
    const y0 = point[1];
    const z0 = point[2];
    const x1 = x0 * cr + y0 * sr;
    const y1 = -x0 * sr + y0 * cr;
    const y2 = y1 * cp + z0 * sp;
    const z2 = -y1 * sp + z0 * cp;
    const x3 = x1 * cy + z2 * sy;
    const z3 = -x1 * sy + z2 * cy;
    return { x: pos.x + x3, y: pos.y + y2, z: pos.z + z3 };
  };
}

function drawMeshFaces(ctx, cam, width, height, faces, transform, opts = {}) {
  const cameraFaces = [];
  for (const face of faces) {
    const world = face.p.map(transform);
    const points = world.map((p) => cameraSpace(cam, p));
    const clipped = clipNear(points);
    if (clipped.length < 3) continue;
    const depth = clipped.reduce((sum, p) => sum + p.z, 0) / clipped.length;
    cameraFaces.push({ face, clipped, depth });
  }
  cameraFaces.sort((a, b) => b.depth - a.depth);
  for (const { face, clipped } of cameraFaces) {
    ctx.beginPath();
    clipped.forEach((point, index) => {
      const screen = projectCamera(cam, point, width, height);
      if (index === 0) ctx.moveTo(screen.x, screen.y);
      else ctx.lineTo(screen.x, screen.y);
    });
    ctx.closePath();
    const a = face.p[0];
    const b = face.p[1];
    const c = face.p[2];
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const length = Math.hypot(nx, ny, nz) || 1;
    const brightness = 0.62 + 0.46 * Math.abs((nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / length);
    ctx.fillStyle = opts.tint ? mixColor(face.c, opts.tint, opts.tintAmount ?? 0.3) : shadeColor(face.c, brightness);
    ctx.fill();
    if (opts.outline !== false) {
      ctx.strokeStyle = 'rgba(18, 48, 56, 0.32)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }
}

function mixColor(a, b, t) {
  const av = a.replace('#', '');
  const bv = b.replace('#', '');
  const mix = (i) => Math.round(parseInt(av.slice(i, i + 2), 16) * (1 - t) + parseInt(bv.slice(i, i + 2), 16) * t);
  return `#${mix(0).toString(16).padStart(2, '0')}${mix(2).toString(16).padStart(2, '0')}${mix(4).toString(16).padStart(2, '0')}`;
}

export function drawAircraft(ctx, cam, width, height, spec, pos, yaw, pitch, roll, options = {}) {
  const transform = transformMesh(spec, pos, yaw, pitch, roll);
  drawMeshFaces(ctx, cam, width, height, spec.mesh.faces, transform, options);
  const f = focalLength(height, cam.fov);
  const props = [spec.mesh.prop, spec.mesh.prop2, spec.mesh.prop3].filter(Boolean);
  for (const prop of props) {
    const center = transform([prop.x, prop.y, prop.z]);
    const p = projectPoint(cam, center, width, height);
    if (!p) continue;
    const radius = (f * prop.radius) / p.z;
    if (radius < 1) continue;
    const phase = (options.propPhase ?? 0) * (prop.x === 0 ? 1 : 1.1);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = options.propAlpha ?? 0.22;
    const disc = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
    disc.addColorStop(0, 'rgba(220, 240, 245, 0.5)');
    disc.addColorStop(0.7, 'rgba(190, 220, 230, 0.18)');
    disc.addColorStop(1, 'rgba(180, 210, 220, 0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = 'rgba(40, 60, 66, 0.7)';
    ctx.lineWidth = Math.max(1, radius * 0.07);
    for (let i = 0; i < 2; i += 1) {
      const angle = phase + i * Math.PI;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * radius * 0.94, Math.sin(angle) * radius * 0.94);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const light of spec.mesh.lights ?? []) {
    const p = projectPoint(cam, transform(light.p), width, height);
    if (!p) continue;
    const radius = Math.max(1.4, (f * 0.32) / p.z);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius * 4);
    glow.addColorStop(0, light.c);
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawShadow(ctx, cam, width, height, spec, flight, ground) {
  const p = projectPoint(cam, { x: flight.pos.x, y: ground + 0.3, z: flight.pos.z }, width, height);
  if (!p) return;
  const f = focalLength(height, cam.fov);
  const radius = (f * 6) / p.z;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-flight.yaw);
  ctx.fillStyle = 'rgba(18, 64, 70, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.5, radius * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFrontWalls(ctx, width, height, cam, scene) {
  const items = [];
  for (const front of scene.weather.fronts) {
    const distance = Math.hypot(front.x - cam.pos.x, front.z - cam.pos.z);
    if (distance > 9000 || distance < 40) continue;
    const info = FRONT_KINDS[front.kind];
    items.push({ front, info, distance });
  }
  items.sort((a, b) => b.distance - a.distance);
  for (const { front, info } of items) {
    const angle = Math.atan2(front.x - cam.pos.x, front.z - cam.pos.z);
    const perpendicular = angle + Math.PI / 2;
    const half = front.r * 0.9;
    const a = {
      x: front.x + Math.sin(perpendicular) * half, y: 0, z: front.z + Math.cos(perpendicular) * half,
    };
    const b = {
      x: front.x - Math.sin(perpendicular) * half, y: 0, z: front.z - Math.cos(perpendicular) * half,
    };
    const heightWorld = front.kind === 'dust' ? 420 : front.kind === 'rain' ? 520 : 300;
    const pa = projectPoint(cam, a, width, height);
    const pb = projectPoint(cam, b, width, height);
    const paTop = projectPoint(cam, { ...a, y: heightWorld }, width, height);
    const pbTop = projectPoint(cam, { ...b, y: heightWorld }, width, height);
    if (!pa || !pb || !paTop || !pbTop) continue;
    const gradient = ctx.createLinearGradient(0, Math.min(paTop.y, pbTop.y), 0, Math.max(pa.y, pb.y));
    if (front.kind === 'dust') {
      gradient.addColorStop(0, 'rgba(226, 178, 96, 0.05)');
      gradient.addColorStop(0.5, 'rgba(214, 158, 76, 0.28)');
      gradient.addColorStop(1, 'rgba(198, 142, 66, 0.42)');
    } else if (front.kind === 'rain') {
      gradient.addColorStop(0, 'rgba(96, 128, 150, 0.1)');
      gradient.addColorStop(0.5, 'rgba(76, 108, 130, 0.3)');
      gradient.addColorStop(1, 'rgba(58, 88, 108, 0.42)');
    } else {
      gradient.addColorStop(0, 'rgba(230, 255, 248, 0.03)');
      gradient.addColorStop(0.6, 'rgba(210, 250, 240, 0.16)');
      gradient.addColorStop(1, 'rgba(190, 244, 232, 0.24)');
    }
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.lineTo(pbTop.x, pbTop.y);
    ctx.lineTo(paTop.x, paTop.y);
    ctx.closePath();
    ctx.fill();
  }
}

export function spawnParticle(particles, particle) {
  particles.push({
    vx: 0, vy: 0, vz: 0, life: 1, maxLife: 1, size: 1, color: '#fff', gravity: 0, kind: 'dot',
    ...particle,
  });
  if (particles.length > 260) particles.splice(0, particles.length - 260);
}

export function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.vy -= p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= 0.99;
    p.vz *= 0.99;
  }
}

function drawParticles(ctx, width, height, cam, particles) {
  for (const particle of particles) {
    const p = projectPoint(cam, particle, width, height);
    if (!p) continue;
    const f = focalLength(height, cam.fov);
    const radius = Math.max(1, (f * particle.size) / p.z);
    ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1) * (particle.alpha ?? 0.8);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function updateChaseCamera(cam, flight, dt, options = {}) {
  const forward = {
    x: Math.sin(flight.yaw) * Math.cos(flight.pitch),
    y: Math.sin(flight.pitch),
    z: Math.cos(flight.yaw) * Math.cos(flight.pitch),
  };
  const distance = options.distance ?? 15.5;
  const height = options.height ?? 2.4;
  const ground = options.groundHeight ?? 0;
  const desired = {
    x: flight.pos.x - forward.x * distance,
    y: Math.max(ground + 3.2, flight.pos.y - forward.y * distance + height),
    z: flight.pos.z - forward.z * distance,
  };
  cam.pos.x = damp(cam.pos.x, desired.x, 7, dt);
  cam.pos.y = damp(cam.pos.y, desired.y, 7, dt);
  cam.pos.z = damp(cam.pos.z, desired.z, 7, dt);
  const look = {
    x: flight.pos.x + forward.x * 2.0,
    y: flight.pos.y + forward.y * 2.0 + 0.15,
    z: flight.pos.z + forward.z * 2.0,
  };
  const dx = look.x - cam.pos.x;
  const dy = look.y - cam.pos.y;
  const dz = look.z - cam.pos.z;
  const horizontal = Math.hypot(dx, dz) || 1;
  cam.yaw = damp(cam.yaw, Math.atan2(dx, dz), 8, dt);
  cam.pitch = damp(cam.pitch, Math.atan2(dy, horizontal), 8, dt);
  cam.roll = damp(cam.roll, flight.roll * 0.34, 6, dt);
  cam.fov = options.fov ?? 64;
  return cam;
}

export function updateCockpitCamera(cam, flight, dt) {
  const forward = {
    x: Math.sin(flight.yaw) * Math.cos(flight.pitch),
    y: Math.sin(flight.pitch),
    z: Math.cos(flight.yaw) * Math.cos(flight.pitch),
  };
  cam.pos.x = flight.pos.x + forward.x * 1.35;
  cam.pos.y = flight.pos.y + 1.05;
  cam.pos.z = flight.pos.z + forward.z * 1.35;
  cam.yaw = flight.yaw;
  cam.pitch = flight.pitch;
  cam.roll = flight.roll;
  cam.fov = 72;
  return cam;
}

export function updateTowerCamera(cam, flight, field, dt) {
  const tower = runwayPoint(field, 70, -field.width / 2 - 44, 30);
  cam.pos.x = damp(cam.pos.x, tower.x, 4, dt);
  cam.pos.y = damp(cam.pos.y, tower.y, 4, dt);
  cam.pos.z = damp(cam.pos.z, tower.z, 4, dt);
  const dx = flight.pos.x - cam.pos.x;
  const dy = flight.pos.y - cam.pos.y;
  const dz = flight.pos.z - cam.pos.z;
  cam.yaw = damp(cam.yaw, Math.atan2(dx, dz), 5, dt);
  cam.pitch = damp(cam.pitch, Math.atan2(dy, Math.hypot(dx, dz)), 5, dt);
  cam.roll = damp(cam.roll, 0, 5, dt);
  cam.fov = 42;
  return cam;
}

/** Draws the whole world for one frame. The scene carries the flight, mission, weather and view. */
export function renderWorld(ctx, width, height, scene) {
  const cam = scene.camera;
  drawSkyAndWater(ctx, width, height, cam, scene);
  drawSun(ctx, width, height, cam, scene);
  drawClouds(ctx, width, height, cam, scene.time);
  drawMainland(ctx, width, height, cam);
  drawPlateau(ctx, width, height, cam);
  drawIslands(ctx, width, height, cam, scene);
  drawWaterStreaks(ctx, width, height, cam, scene.time, scene);
  drawTown(ctx, width, height, cam, scene);
  drawLighthouse(ctx, width, height, cam, scene);

  const fields = AIRFIELDS
    .map((field) => ({ field, distance: Math.hypot(field.x - cam.pos.x, field.z - cam.pos.z) }))
    .filter((item) => item.distance < 9000)
    .sort((a, b) => b.distance - a.distance);
  for (const { field } of fields) drawRunway(ctx, width, height, cam, field, scene);
  drawBoats(ctx, width, height, cam, scene);
  drawVillage(ctx, width, height, cam, scene);
  drawTargets(ctx, width, height, cam, scene);
  drawFrontWalls(ctx, width, height, cam, scene);
  drawRings(ctx, width, height, cam, scene);

  if (scene.rivalPosition && scene.rivalSpec) {
    drawAircraft(ctx, cam, width, height, scene.rivalSpec, scene.rivalPosition, scene.rivalPosition.yaw ?? 0, scene.rivalPosition.pitch ?? 0, 0, {
      propPhase: scene.time * 12, propAlpha: 0.16,
    });
  }

  if (scene.view !== 'cockpit' && scene.flight) {
    const flight = scene.flight;
    drawShadow(ctx, cam, width, height, scene.flight.spec, flight, scene.groundHeight);
    drawAircraft(ctx, cam, width, height, scene.flight.spec, flight.pos, flight.yaw, flight.pitch, flight.roll, {
      propPhase: flight.propPhase,
      propAlpha: flight.throttle > 0.05 ? 0.24 : 0.06,
    });
  }

  drawParticles(ctx, width, height, cam, scene.particles ?? []);
  if (scene.weatherSample) {
    drawWeatherOverlay(ctx, width, height, scene.weather, scene.weatherSample, scene.time, cam.roll);
  }
  if (scene.visibilityTint) {
    ctx.fillStyle = scene.visibilityTint;
    ctx.fillRect(0, 0, width, height);
  }
}

export function drawMinimapAircraft(ctx, x, y, heading, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-(heading * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 5);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fillStyle = '#ff6b4a';
  ctx.fill();
  ctx.strokeStyle = '#fff6e2';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

export function cloudSeedInfo() {
  return { light: LIGHT };
}
