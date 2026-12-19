// Three weather fronts that move across the lagoon: the harmattan dust wall, the rain squall and
// the sea breeze. Each one carries its own wind, turbulence, visibility and colour, and the same
// data drives the flight model, the sky, the minimap, the weather map and the briefing.

import { clamp, smoothstep } from './mathUtils.js';
import { AIRFIELDS, ISLAND_DEFS, WORLD_RADIUS } from './lagoonTerrainAndAirfields.js';
import { streamFor } from './seededRandom.js';

export const FRONT_KINDS = {
  dust: {
    label: 'Harmattan dust wall', short: 'DUST', color: '#d9a441', tint: 'rgba(214, 160, 76, 0.26)',
    radius: 2500, speed: 9, wind: 13, turbulence: 0.62, visibility: 0.34,
    blurb: 'A dry amber wall off the savanna. Visibility falls, the air shakes, the wind pushes north.',
  },
  rain: {
    label: 'Rain squall', short: 'RAIN', color: '#4f7f9e', tint: 'rgba(60, 96, 122, 0.3)',
    radius: 1750, speed: 6, wind: 10, turbulence: 0.55, visibility: 0.5,
    blurb: 'A blue grey curtain off the sea. Wet air, gusty on the runway, a low cloud base.',
  },
  breeze: {
    label: 'Sea breeze', short: 'BREEZE', color: '#7fd7c4', tint: 'rgba(150, 226, 212, 0.16)',
    radius: 2200, speed: 4.5, wind: 7.5, turbulence: 0.34, visibility: 0.88,
    blurb: 'A clean onshore flow. Good visibility and a steady crosswind to test the landing.',
  },
};

const BASE_WIND = { x: -5.4, z: 1.6 };

export function createWeather(seed = 'harmattan', elapsed = 0) {
  const random = streamFor(seed, 'weather');
  const fronts = [
    { kind: 'dust', x: -3400, z: 3100, vx: 9, vz: -2.4, phase: random() * 6.28 },
    { kind: 'rain', x: 2050, z: -1900, vx: 3.4, vz: 5.6, phase: random() * 6.28 },
    { kind: 'breeze', x: -1000, z: -2500, vx: 2.6, vz: 4.2, phase: random() * 6.28 },
  ];
  const weather = { seed, time: elapsed, fronts: fronts.map((front) => ({ ...front, r: FRONT_KINDS[front.kind].radius })) };
  updateWeather(weather, elapsed);
  return weather;
}

export function updateWeather(weather, dt) {
  weather.time += dt;
  for (const front of weather.fronts) {
    front.x += front.vx * dt;
    front.z += front.vz * dt;
    if (front.x > WORLD_RADIUS) front.vx = -Math.abs(front.vx);
    if (front.x < -WORLD_RADIUS) front.vx = Math.abs(front.vx);
    if (front.z > WORLD_RADIUS) front.vz = -Math.abs(front.vz);
    if (front.z < -WORLD_RADIUS) front.vz = Math.abs(front.vz);
  }
}

export function frontStrength(front, x, z) {
  const d = Math.hypot(x - front.x, z - front.z);
  return 1 - smoothstep(front.r * 0.45, front.r, d);
}

/** The weather at a point: wind vector, gust, turbulence, visibility and which fronts reach it. */
export function sampleWeather(weather, x, z) {
  let windX = BASE_WIND.x;
  let windZ = BASE_WIND.z;
  let gust = 0;
  let turbulence = 0.08;
  let visibility = 1;
  let dust = 0;
  let rain = 0;
  let breeze = 0;
  const active = [];
  for (const front of weather.fronts) {
    const strength = frontStrength(front, x, z);
    if (strength <= 0.001) continue;
    const kind = FRONT_KINDS[front.kind];
    active.push({ kind: front.kind, strength });
    const wobble = Math.sin(weather.time * 0.7 + front.phase) * 0.35 + 0.65;
    windX += front.vx * 0.9 * strength * wobble;
    windZ += front.vz * 0.9 * strength * wobble;
    gust += kind.wind * strength * 0.55;
    turbulence += kind.turbulence * strength;
    visibility *= 1 - (1 - kind.visibility) * strength;
    if (front.kind === 'dust') dust = Math.max(dust, strength);
    if (front.kind === 'rain') rain = Math.max(rain, strength);
    if (front.kind === 'breeze') breeze = Math.max(breeze, strength);
  }
  return {
    wind: { x: windX, z: windZ },
    gust,
    turbulence: clamp(turbulence, 0, 1.1),
    visibility: clamp(visibility, 0.18, 1),
    dust,
    rain,
    breeze,
    active,
    windSpeed: Math.hypot(windX, windZ),
    windFrom: (Math.atan2(-windX, -windZ) * 180) / Math.PI,
  };
}

export function frontAt(weather, x, z) {
  let strongest = null;
  for (const front of weather.fronts) {
    const strength = frontStrength(front, x, z);
    if (strength > 0.05 && (strongest === null || strength > strongest.strength)) {
      strongest = { ...front, strength, kindInfo: FRONT_KINDS[front.kind] };
    }
  }
  return strongest;
}

export function weatherHeadline(weather) {
  return weather.fronts.map((front) => FRONT_KINDS[front.kind].short).join(' / ');
}

/** A rain, dust or breeze overlay for the camera's point, drawn over the world. */
export function drawWeatherOverlay(ctx, width, height, weather, sample, time, cameraRoll = 0) {
  if (sample.rain > 0.02) {
    ctx.save();
    ctx.globalAlpha = sample.rain * 0.55;
    ctx.strokeStyle = 'rgba(205, 232, 244, 0.85)';
    ctx.lineWidth = 1.4;
    const count = Math.round(80 * sample.rain);
    for (let i = 0; i < count; i += 1) {
      const seed = i * 97.13;
      const x = ((seed * 13.7 + time * 260 * (0.7 + (i % 5) * 0.08)) % (width + 160)) - 80;
      const y = ((seed * 7.3 + time * 900 * (0.6 + (i % 3) * 0.2)) % (height + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 12 - sample.rain * 8, y + 34 + sample.rain * 16);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (sample.dust > 0.02) {
    ctx.save();
    ctx.globalAlpha = sample.dust * 0.5;
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, 'rgba(224, 174, 92, 0.25)');
    gradient.addColorStop(0.6, 'rgba(214, 158, 74, 0.4)');
    gradient.addColorStop(1, 'rgba(198, 138, 60, 0.55)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = sample.dust * 0.7;
    ctx.fillStyle = 'rgba(244, 205, 140, 0.5)';
    for (let i = 0; i < 60 * sample.dust; i += 1) {
      const seed = i * 61.7;
      const x = ((seed * 17.3 + time * 320) % (width + 80)) - 40;
      const y = ((seed * 11.9 + time * 90) % (height + 60)) - 30;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (sample.breeze > 0.02) {
    ctx.save();
    ctx.globalAlpha = sample.breeze * 0.24;
    ctx.strokeStyle = 'rgba(255, 255, 245, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i += 1) {
      const y = ((i * 83.7 + time * 120) % (height + 100)) - 50;
      const x = ((i * 191.3 - time * 380) % (width + 260)) - 130;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 60, y - 12, x + 130, y - 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** The weather map used on the campaign screen and on the HUD minimap. */
export function drawWeatherMap(ctx, x, y, w, h, weather, options = {}) {
  const { aircraft = null, nextTarget = null, showAirfields = true, dark = false, radius = WORLD_RADIUS } = options;
  ctx.save();
  ctx.translate(x, y);
  const toMap = (wx, wz) => [w / 2 + (wx / radius) * (w / 2), h / 2 - (wz / radius) * (h / 2)];
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  const water = ctx.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, dark ? '#0d4b5e' : '#9ff0e4');
  water.addColorStop(1, dark ? '#0a3340' : '#42c9c2');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);

  for (const island of ISLAND_DEFS) {
    for (const [dx, dz, r] of island.blobs) {
      const [cx, cy] = toMap(island.cx + dx, island.cz + dz);
      const scale = w / (radius * 2);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.5, r * scale), 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#2f6f52' : '#4f9b4b';
      ctx.fill();
    }
  }

  for (const front of weather.fronts) {
    const info = FRONT_KINDS[front.kind];
    const [fx, fy] = toMap(front.x, front.z);
    const scale = w / (radius * 2);
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(8, front.r * scale), 0, Math.PI * 2);
    ctx.fillStyle = front.kind === 'dust' ? 'rgba(217, 164, 65, 0.34)' : front.kind === 'rain' ? 'rgba(79, 127, 158, 0.4)' : 'rgba(127, 215, 196, 0.32)';
    ctx.fill();
    ctx.strokeStyle = info.color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (showAirfields) {
    for (const field of AIRFIELDS) {
      const [ax, ay] = toMap(field.x, field.z);
      ctx.beginPath();
      ctx.arc(ax, ay, dark ? 3 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#ffe6a8' : '#123c46';
      ctx.fill();
      if (options.labels) {
        ctx.fillStyle = dark ? '#ffe6a8' : '#123c46';
        ctx.font = `600 ${Math.max(8, Math.round(w / 32))}px system-ui, sans-serif`;
        ctx.fillText(field.id, ax + 4, ay + 3);
      }
    }
  }

  if (nextTarget !== null) {
    const [tx, ty] = toMap(nextTarget.x, nextTarget.z);
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 6, 0, Math.PI * 2);
    ctx.stroke();
    if (aircraft !== null) {
      const [px, py] = toMap(aircraft.x, aircraft.z);
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (aircraft !== null) {
    const [px, py] = toMap(aircraft.x, aircraft.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-(aircraft.heading ?? 0) * Math.PI / 180);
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
  ctx.restore();
}

export function frontLabel(kind) {
  return FRONT_KINDS[kind]?.label ?? kind;
}
