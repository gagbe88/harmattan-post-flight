// The bright turquoise lagoon, the mangrove delta, the savanna coast, the red plateau, the six
// named lagoon airfields, the harbour town, the lighthouse, the fishing boats and the stilt village
// that the fire sortie saves. Pure data plus the queries the flight model needs: what is under a
// point, how high the ground is there, and where the runway frames sit.

import { distance2D, pointInPolygon, wrapDegrees } from './mathUtils.js';
import { streamFor } from './seededRandom.js';

export const WORLD_RADIUS = 7200;

export const AIRFIELDS = [
  {
    id: 'KOR', name: 'Kora Lagoon', x: -900, z: 300, elev: 3, heading: 90, length: 1200, width: 34,
    surface: 'asphalt', tower: true, beacon: true, town: false,
    note: 'The post office hub, long asphalt, hangars and a control tower.',
  },
  {
    id: 'HBR', name: 'Harbour Town', x: 250, z: 1750, elev: 4, heading: 270, length: 1050, width: 32,
    surface: 'asphalt', tower: true, beacon: true, town: true,
    note: 'Coastal strip beside the market, the lighthouse and the fishing fleet.',
  },
  {
    id: 'MGP', name: 'Mangrove Point', x: 1500, z: 1050, elev: 3, heading: 45, length: 900, width: 26,
    surface: 'coral', tower: false, beacon: true, town: false,
    note: 'Coral strip cut through the mangroves, short and lively in a crosswind.',
  },
  {
    id: 'PLC', name: 'Pelican Cay', x: 2300, z: -600, elev: 3, heading: 120, length: 820, width: 24,
    surface: 'coral', tower: false, beacon: true, town: false,
    note: 'A narrow cay strip with the sea at both ends and a palm windbreak.',
  },
  {
    id: 'SLT', name: 'Saltpan Strip', x: -2300, z: -800, elev: 2, heading: 60, length: 850, width: 26,
    surface: 'dirt', tower: false, beacon: false, town: false,
    note: 'Hard salt dirt, dust on every touchdown, the market parcels land here.',
  },
  {
    id: 'PLT', name: 'Plateau Gate', x: 2900, z: 2700, elev: 140, heading: 10, length: 950, width: 30,
    surface: 'dirt', tower: false, beacon: true, town: false,
    note: 'A red plateau shelf, high and short, with a hard drop at the north end.',
  },
];

export const FIELD_BY_ID = new Map(AIRFIELDS.map((field) => [field.id, field]));

export const MAINLAND = [
  [-7200, 2080], [-4200, 2220], [-2900, 2060], [-1700, 2180], [-700, 2070], [260, 2140],
  [900, 2280], [1700, 2180], [2500, 2320], [3400, 2420], [4700, 2280], [7200, 2380],
  [7200, 7200], [-7200, 7200],
];

export const PLATEAU = [
  [1680, 2680], [2280, 2500], [3120, 2470], [4020, 2740], [4620, 3400], [4520, 4260],
  [3500, 4780], [2380, 4480], [1820, 3720],
];

/** Island blobs are circles in x and z; a few of them together make each island. */
export const ISLAND_DEFS = [
  { name: 'Kora Atoll', cx: -900, cz: 300, blobs: [[0, 0, 820], [610, 240, 300], [-520, -340, 360], [300, -430, 220]] },
  { name: 'Harbour Isle', cx: 250, cz: 1750, blobs: [[0, 0, 700], [420, 210, 260], [-380, 240, 300], [90, -380, 240]] },
  { name: 'Mangrove Point', cx: 1500, cz: 1050, blobs: [[0, 0, 560], [330, 270, 260], [-300, 180, 220]] },
  { name: 'Pelican Cay', cx: 2300, cz: -600, blobs: [[0, 0, 520], [-230, 190, 190], [250, -140, 170]] },
  { name: 'Saltpan Isle', cx: -2300, cz: -800, blobs: [[0, 0, 560], [320, 210, 240], [-280, -200, 230]] },
  { name: 'Driftwood Cay', cx: -1750, cz: -1350, blobs: [[0, 0, 330], [190, 120, 150]] },
  { name: 'Egret Rock', cx: 620, cz: -1450, blobs: [[0, 0, 270], [-150, -100, 140]] },
  { name: 'Oyster Bank', cx: 1250, cz: -260, blobs: [[0, 0, 300], [220, -120, 130]] },
  { name: 'Palm Spit', cx: -360, cz: 930, blobs: [[0, 0, 330], [-180, 150, 140]] },
  { name: 'Heron Island', cx: 520, cz: 380, blobs: [[0, 0, 250], [140, 130, 120]] },
  { name: 'Cormorant Reef', cx: -2050, cz: 900, blobs: [[0, 0, 290], [-160, 140, 130]] },
  { name: 'Sandbar East', cx: 2760, cz: 640, blobs: [[0, 0, 240], [130, -110, 120]] },
  { name: 'Turtle Back', cx: -1260, cz: -360, blobs: [[0, 0, 250], [150, 90, 110]] },
  { name: 'Beacon Isle', cx: 1840, cz: 1720, blobs: [[0, 0, 280], [150, 140, 120]] },
  { name: 'Mudflat Key', cx: -560, cz: -980, blobs: [[0, 0, 260], [-140, 130, 120]] },
  { name: 'Long Key', cx: 1000, cz: 1980, blobs: [[0, 0, 240], [190, 40, 130]] },
  { name: 'Lighthouse Rock', cx: 760, cz: 1520, blobs: [[0, 0, 105]] },
  { name: 'Village Cay', cx: 1120, cz: 1320, blobs: [[0, 0, 210], [120, 90, 110]] },
];

export const LIGHTHOUSE = { x: 760, z: 1520, height: 44 };

export const STILT_VILLAGE = { x: 1120, z: 1320, houses: 14 };

export const SAR_BOAT = { x: 1960, z: -1520, heading: 25 };

const BUILDING_PALETTES = [
  { wall: '#f6e7c8', roof: '#e2603f' },
  { wall: '#fff3dc', roof: '#f2a03d' },
  { wall: '#f4d9b0', roof: '#0f9f9a' },
  { wall: '#fbe9d2', roof: '#d9553c' },
  { wall: '#f0dcbc', roof: '#c98a3c' },
];

/** The frame of a runway: its unit direction, its right hand normal and its landing threshold. */
export function runwayFrame(field) {
  const heading = (field.heading * Math.PI) / 180;
  const dir = { x: Math.sin(heading), z: Math.cos(heading) };
  const right = { x: dir.z, z: -dir.x };
  const threshold = { x: field.x - dir.x * field.length * 0.5, z: field.z - dir.z * field.length * 0.5 };
  return { dir, right, threshold };
}

/** World position on a runway: `along` metres from the threshold, `lateral` metres right of centre. */
export function runwayPoint(field, along, lateral, height = 0) {
  const { dir, right, threshold } = runwayFrame(field);
  return {
    x: threshold.x + dir.x * along + right.x * lateral,
    y: field.elev + height,
    z: threshold.z + dir.z * along + right.z * lateral,
  };
}

/** Where a world point sits in a runway's frame: metres along from the threshold and metres right. */
export function runwayOffset(field, x, z) {
  const { dir, right, threshold } = runwayFrame(field);
  const dx = x - threshold.x;
  const dz = z - threshold.z;
  return { along: dx * dir.x + dz * dir.z, lateral: dx * right.x + dz * right.z };
}

export function isOnRunway(field, x, z, margin = 0) {
  const { along, lateral } = runwayOffset(field, x, z);
  return along >= -margin && along <= field.length + margin && Math.abs(lateral) <= field.width * 0.5 + margin;
}

export function nearestAirfield(x, z) {
  let best = AIRFIELDS[0];
  let bestDistance = Infinity;
  for (const field of AIRFIELDS) {
    const d = distance2D(x, z, field.x, field.z);
    if (d < bestDistance) {
      best = field;
      bestDistance = d;
    }
  }
  return { field: best, distance: bestDistance };
}

/** Landing bearing for a field, the direction the runway points when landing. */
export function landingHeading(field) {
  return wrapDegrees(field.heading);
}

export function createWorld(seed = 'harmattan') {
  const random = streamFor(seed, 'world');
  const islands = ISLAND_DEFS.map((def) => {
    const trees = [];
    const treeCount = Math.round(30 + def.blobs.reduce((sum, blob) => sum + blob[2], 0) / 34);
    for (let i = 0; i < treeCount; i += 1) {
      const blob = def.blobs[Math.floor(random() * def.blobs.length)];
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * blob[2] * 0.82;
      const x = def.cx + blob[0] + Math.cos(angle) * radius;
      const z = def.cz + blob[1] + Math.sin(angle) * radius;
      trees.push({ x, z, height: 5 + random() * 9, radius: 2.4 + random() * 3.4, tone: random() });
    }
    return { ...def, trees };
  });

  const town = [];
  const market = [];
  const townCentre = { x: 430, z: 1640 };
  for (let i = 0; i < 42; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 80 + Math.sqrt(random()) * 420;
    const x = townCentre.x + Math.cos(angle) * radius;
    const z = townCentre.z + Math.sin(angle) * radius * 0.72;
    if (isOnRunway(FIELD_BY_ID.get('HBR'), x, z, 24)) continue;
    const palette = BUILDING_PALETTES[Math.floor(random() * BUILDING_PALETTES.length)];
    const height = 6 + random() * 16;
    town.push({
      x, z, w: 12 + random() * 20, d: 12 + random() * 18, h: height,
      wall: palette.wall, roof: palette.roof, yaw: random() * Math.PI,
    });
    if (i % 6 === 0) {
      market.push({ x: x + 12, z: z + 8, w: 16 + random() * 10, d: 10 + random() * 8, h: 5, roof: random() < 0.5 ? '#f2a03d' : '#e2603f' });
    }
  }

  const boats = [];
  const boatSpots = [
    [340, 1500], [470, 1450], [610, 1430], [860, 1560], [1000, 1920], [700, 1900],
    [-520, 720], [-700, 980], [-1150, 760], [1420, 760], [1660, 640], [2010, -360],
    [-1980, -520], [-2450, -1000], [980, -820], [1740, -1180],
  ];
  for (let i = 0; i < boatSpots.length; i += 1) {
    boats.push({
      x: boatSpots[i][0], z: boatSpots[i][1], heading: random() * 360,
      length: 8 + random() * 7, hull: random() < 0.5 ? '#f6f1e2' : random() < 0.5 ? '#e2603f' : '#0f9f9a',
      phase: random() * Math.PI * 2, moving: random() < 0.35,
    });
  }

  const mainlandTrees = [];
  for (let i = 0; i < 150; i += 1) {
    const x = random.range(-4200, 4200);
    const z = random.range(2250, 5200);
    if (pointInPolygon(x, z, PLATEAU)) continue;
    if (x > 150 && x < 900 && z > 2100 && z < 2350) continue;
    mainlandTrees.push({ x, z, height: 6 + random() * 12, radius: 3 + random() * 4, tone: random() });
  }

  const plateauRocks = [];
  for (let i = 0; i < 46; i += 1) {
    const x = random.range(1900, 4400);
    const z = random.range(2700, 4500);
    if (!pointInPolygon(x, z, PLATEAU)) continue;
    plateauRocks.push({ x, z, height: 2 + random() * 6, radius: 2 + random() * 5 });
  }

  const villageHouses = [];
  for (let i = 0; i < STILT_VILLAGE.houses; i += 1) {
    const angle = (i / STILT_VILLAGE.houses) * Math.PI * 2;
    const radius = 55 + random() * 95;
    villageHouses.push({
      x: STILT_VILLAGE.x + Math.cos(angle) * radius,
      z: STILT_VILLAGE.z + Math.sin(angle) * radius,
      w: 9 + random() * 6, d: 8 + random() * 5, h: 4 + random() * 3,
      roof: random() < 0.5 ? '#e2603f' : '#f2a03d',
    });
  }

  const shallows = [];
  for (let i = 0; i < 34; i += 1) {
    shallows.push({
      x: random.range(-3400, 3400), z: random.range(-2600, 2400),
      rx: 80 + random() * 220, rz: 50 + random() * 150, tone: random(),
    });
  }

  return {
    seed, islands, town, market, boats, mainlandTrees, plateauRocks, villageHouses, shallows,
    lighthouse: LIGHTHOUSE, village: STILT_VILLAGE, sarBoat: SAR_BOAT,
  };
}

/** Ground height in metres at a world point: water 0, islands 2.5, mainland 6, plateau 140. */
export function groundHeightAt(x, z) {
  for (const field of AIRFIELDS) {
    if (isOnRunway(field, x, z, 6)) return field.elev;
  }
  if (pointInPolygon(x, z, PLATEAU)) return 140;
  if (pointInPolygon(x, z, MAINLAND)) return 6;
  for (const island of ISLAND_DEFS) {
    for (const [dx, dz, radius] of island.blobs) {
      if (distance2D(x, z, island.cx + dx, island.cz + dz) < radius) return 2.5;
    }
  }
  return 0;
}

/** What a point is: runway, land or water, used by touchdown and crash handling. */
export function surfaceAt(x, z) {
  for (const field of AIRFIELDS) {
    if (isOnRunway(field, x, z, 2)) return { kind: 'runway', field, height: field.elev };
  }
  const height = groundHeightAt(x, z);
  return { kind: height > 0.5 ? 'land' : 'water', field: null, height };
}

/** The runway the point is over, or the one whose extended centreline it is nearest. */
export function runwayUnder(x, z) {
  let best = null;
  for (const field of AIRFIELDS) {
    const { along, lateral } = runwayOffset(field, x, z);
    if (along < -1400 || along > field.length + 500) continue;
    if (Math.abs(lateral) > 900) continue;
    const score = Math.abs(lateral) + Math.max(0, -along) * 0.2 + Math.max(0, along - field.length) * 0.2;
    if (best === null || score < best.score) best = { field, along, lateral, score };
  }
  return best;
}

/** A scenic viewpoint used by the menu backdrop and the cover showcase. */
export function scenicPoint() {
  return { x: -260, y: 240, z: 560, yaw: 0.72, pitch: -0.16 };
}
