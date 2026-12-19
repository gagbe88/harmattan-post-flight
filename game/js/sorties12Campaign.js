// The twelve sortie campaign: each sortie has a briefing, objectives, its own route of rings and
// targets, its own weather seed and fuel load, and a graded debrief. The runtime here checks rings,
// pickups, airdrops, water scoops, flare drops, divert calls and the landing, then turns all of it
// into a score, a letter grade and the earnings the hangar spends.

import { FIELD_BY_ID, nearestAirfield, runwayFrame, runwayPoint } from './lagoonTerrainAndAirfields.js';
import { clamp, bearingBetween, distance2D, distance3D } from './mathUtils.js';
import { makeRandom, streamFor } from './seededRandom.js';
import { gradeLanding } from './landingGraderPapi.js';
import { repairBill } from './damage6PartsAndRepairs.js';
import { createRival, rivalResult, routeLengthOf } from './rivalCourierRace.js';
import { createWeather, updateWeather } from './weather3Fronts.js';

export const SORTIES = [
  {
    id: 1, code: 'S01', title: 'Mail run to Harbour Town', type: 'mail', aircraft: 'kestrel',
    start: 'KOR', land: 'HBR', rings: 3, ringAlt: 165, timeLimit: 420, fuel: 0.82, cargo: 120,
    weatherSeed: 'mail-1', difficulty: 'Easy',
    brief: 'Three mail sacks for the harbour market. Follow the lagoon line, keep the mangrove islands on your right, and put it down at Harbour Town before the market closes.',
    tips: 'Hold about 65 percent throttle, trim the climb, and start the descent two rings out.',
  },
  {
    id: 2, code: 'S02', title: 'Ring slalom over the mangroves', type: 'slalom', aircraft: 'acacia',
    start: 'KOR', land: 'KOR', rings: 8, ringAlt: 130, timeLimit: 480, fuel: 0.7, cargo: 40,
    weatherSeed: 'slalom-2', difficulty: 'Easy',
    brief: 'The flying club has strung eight rings through the mangrove creeks. Thread them in order, keep the wings level, and come home to Kora Lagoon.',
    tips: 'A firm bank and a small pull is quicker than a wide sweep. Watch the stall horn in the turns.',
  },
  {
    id: 3, code: 'S03', title: 'Medevac pickup at Pelican Cay', type: 'medevac', aircraft: 'pelican',
    start: 'KOR', land: 'KOR', pickup: 'PLC', rings: 3, ringAlt: 190, timeLimit: 600, fuel: 0.8, cargo: 60,
    weatherSeed: 'medevac-3', difficulty: 'Medium',
    brief: 'A fisherman at Pelican Cay needs the clinic. Land at the cay, take the stretcher aboard, then fly the three clinic rings back to Kora Lagoon.',
    tips: 'The Pelican strip is short and narrow. Cross the numbers at 62 knots and use full flap.',
  },
  {
    id: 4, code: 'S04', title: 'Parcel airdrop at Saltpan market', type: 'airdrop', aircraft: 'acacia',
    start: 'SLT', land: 'SLT', rings: 2, ringAlt: 200, timeLimit: 420, fuel: 0.7, cargo: 200,
    weatherSeed: 'airdrop-4', difficulty: 'Medium',
    brief: 'The market at Saltpan has no runway long enough for the sacks. Fly the two rings, line up on the orange marker and drop the parcel from low and slow.',
    tips: 'Drop below 250 metres and inside 120 metres of the marker. Press Space over the target.',
  },
  {
    id: 5, code: 'S05', title: 'Water scoop and fire drop', type: 'fire', aircraft: 'kestrel',
    start: 'MGP', land: 'MGP', rings: 2, ringAlt: 150, timeLimit: 540, fuel: 0.85, cargo: 40,
    weatherSeed: 'fire-5', difficulty: 'Medium',
    brief: 'The stilt village at Village Cay is burning. Scoop water from the lagoon at mast height, then make two low drops on the smoke. Land back at Mangrove Point.',
    tips: 'Fly below 30 metres over open water to scoop. Fill the tank, then cross the village under 140 metres.',
  },
  {
    id: 6, code: 'S06', title: 'Low fuel ferry with a divert call', type: 'ferry', aircraft: 'courier',
    start: 'PLC', land: 'HBR', divert: 'MGP', rings: 2, ringAlt: 230, timeLimit: 420, fuel: 0.1, cargo: 180,
    weatherSeed: 'ferry-6', difficulty: 'Hard',
    brief: 'The Courier Twin is fuelled for the harbour run with almost nothing spare. Fly the two rings, watch the bingo call, and press V to declare the divert to Mangrove Point if the fuel says so.',
    tips: 'Bingo is the fuel to reach the alternate plus reserve. A divert call is free. Running dry is not.',
  },
  {
    id: 7, code: 'S07', title: 'Storm front crossing', type: 'storm', aircraft: 'pelican',
    start: 'MGP', land: 'HBR', divert: 'PLC', rings: 4, ringAlt: 210, timeLimit: 480, fuel: 0.72, cargo: 220,
    weatherSeed: 'storm-7', difficulty: 'Hard',
    brief: 'A rain squall sits across the harbour approach. Fly the four rings through the front, then decide: land at Harbour Town or call the divert to Pelican Cay. Press V for the divert.',
    tips: 'In the squall the wings shake and the runway moves. Add five knots and keep the centreline.',
  },
  {
    id: 8, code: 'S08', title: 'Night beacon run', type: 'night', aircraft: 'kestrel',
    start: 'MGP', land: 'PLC', rings: 3, ringAlt: 240, timeLimit: 480, fuel: 0.75, cargo: 80,
    weatherSeed: 'night-8', difficulty: 'Medium', night: true,
    brief: 'The clinic needs the last vaccine box tonight. Follow the three lit rings over the dark water, find the Pelican Cay beacons and land on the lit strip.',
    tips: 'Beacons mark the threshold. Fly the PAPI, and do not chase the lights below 100 metres.',
  },
  {
    id: 9, code: 'S09', title: 'Short field landing at Plateau Gate', type: 'shortfield', aircraft: 'acacia',
    start: 'KOR', land: 'PLT', rings: 2, ringAlt: 260, timeLimit: 480, fuel: 0.68, cargo: 90,
    weatherSeed: 'short-9', difficulty: 'Hard',
    brief: 'A survey team on the red plateau needs its gear. The Plateau Gate strip is high, short and drops away at the north end. Land inside the first 300 metres.',
    tips: 'Full flap, 60 knots, aim at the numbers. Brakes on the rollout and keep the tail down.',
  },
  {
    id: 10, code: 'S10', title: 'Rival courier race to Harbour Town', type: 'race', aircraft: 'courier',
    start: 'KOR', land: 'HBR', rings: 4, ringAlt: 220, timeLimit: 420, fuel: 0.85, cargo: 300,
    weatherSeed: 'race-10', difficulty: 'Medium', rival: true,
    brief: 'A rival courier has the same four sacks and the same route. Four rings, then Harbour Town. Beat the other aircraft and the contract is yours.',
    tips: 'The rival runs a steady pace. Cut the rings tight and keep the throttle forward.',
  },
  {
    id: 11, code: 'S11', title: 'Search and rescue flare drop', type: 'sar', aircraft: 'pelican',
    start: 'PLC', land: 'PLC', rings: 2, ringAlt: 180, timeLimit: 480, fuel: 0.7, cargo: 70,
    weatherSeed: 'sar-11', difficulty: 'Medium',
    brief: 'A fishing boat is missing east of Pelican Cay. Fly the two search rings, find the hull, and drop a flare inside 180 metres. Then land back at Pelican Cay.',
    tips: 'The flare goes out of the belly. Get low, slow and overhead before you press Space.',
  },
  {
    id: 12, code: 'S12', title: 'Final harmattan evacuation', type: 'final', aircraft: 'pelican',
    start: 'SLT', land: 'KOR', rings: 6, ringAlt: 230, timeLimit: 600, fuel: 0.8, cargo: 280,
    weatherSeed: 'final-12', difficulty: 'Hard',
    brief: 'The harmattan wall is coming across the lagoon and the saltpan families are leaving. Fly the six evacuation rings through the dust, then land at Kora Lagoon with the wind across the strip.',
    tips: 'The dust cuts visibility to a few kilometres. Trust the heading, the rings and the PAPI.',
  },
];

export const SORTIE_BY_ID = new Map(SORTIES.map((sortie) => [sortie.id, sortie]));

export function sortieById(id) {
  return SORTIE_BY_ID.get(id) ?? SORTIES[0];
}

export function sortieAircraftChoices(sortie) {
  return ['kestrel', 'acacia', 'courier', 'pelican'];
}

function ringBetween(from, to, t, lateral, altitude) {
  const x = from.x + (to.x - from.x) * t;
  const z = from.z + (to.z - from.z) * t;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  const nx = dz / length;
  const nz = -dx / length;
  return { x: x + nx * lateral, z: z + nz * lateral, y: altitude, r: 48 };
}

const SLALOM_POINTS = [
  [220, 640], [660, 300], [1160, 470], [1520, 900],
  [1220, 1340], [780, 1120], [380, 1320], [60, 980],
];

export function buildMissionRoute(sortie, seed = sortie.weatherSeed) {
  const startField = FIELD_BY_ID.get(sortie.start);
  const landingField = FIELD_BY_ID.get(sortie.land);
  const random = streamFor(seed, 'route');
  const startYaw = (startField.heading * Math.PI) / 180;
  const departure = runwayPoint(startField, startField.length * 0.5 + 760, 0, startField.elev + 175);
  const startPosition = {
    x: departure.x, y: departure.y, z: departure.z, yaw: startYaw,
    speed: 0, throttle: 0.68,
  };
  const landingThreshold = runwayFrame(landingField).threshold;
  const destination = { x: landingThreshold.x, z: landingThreshold.z, y: landingField.elev + 70 };

  const rings = [];
  if (sortie.type === 'slalom') {
    for (let i = 0; i < SLALOM_POINTS.length; i += 1) {
      const [x, z] = SLALOM_POINTS[i];
      rings.push({ x, z, y: sortie.ringAlt + Math.sin(i * 1.7) * 26, r: 52 });
    }
  } else if (sortie.type === 'medevac') {
    const pickup = FIELD_BY_ID.get(sortie.pickup);
    const pickupThreshold = runwayFrame(pickup).threshold;
    for (let i = 0; i < sortie.rings; i += 1) {
      const t = (i + 1) / (sortie.rings + 1);
      rings.push(ringBetween({ x: pickupThreshold.x, z: pickupThreshold.z }, destination, t, Math.sin(i * 1.9 + 0.5) * 330, sortie.ringAlt + Math.sin(i) * 22));
    }
  } else if (sortie.type === 'fire') {
    const village = { x: 1120, z: 1320 };
    for (let i = 0; i < sortie.rings; i += 1) {
      const t = (i + 1) / (sortie.rings + 1);
      rings.push(ringBetween({ x: startPosition.x, z: startPosition.z }, village, t, 240 + random() * 120, sortie.ringAlt + i * 12));
    }
  } else if (sortie.type === 'sar') {
    const boat = { x: 1960, z: -1520 };
    for (let i = 0; i < sortie.rings; i += 1) {
      const t = (i + 1) / (sortie.rings + 1);
      rings.push(ringBetween({ x: startPosition.x, z: startPosition.z }, boat, t, 260, sortie.ringAlt + i * 20));
    }
  } else {
    for (let i = 0; i < sortie.rings; i += 1) {
      const t = (i + 1) / (sortie.rings + 1);
      const swing = sortie.type === 'race' ? 180 : 320;
      rings.push(ringBetween({ x: startPosition.x, z: startPosition.z }, destination, t, Math.sin(i * 1.6 + 0.7) * swing + (random() - 0.5) * 80, sortie.ringAlt + Math.sin(i * 1.3) * 28));
    }
  }

  const target = targetForSortie(sortie);
  const route = [
    { x: startPosition.x, y: startPosition.y, z: startPosition.z },
    ...rings.map((ring) => ({ x: ring.x, y: ring.y, z: ring.z })),
    target ? { x: target.x, y: sortie.ringAlt, z: target.z } : null,
    { x: destination.x, y: destination.y, z: destination.z },
  ].filter(Boolean);

  return { startField, landingField, startPosition, rings, target, route, destination };
}

function targetForSortie(sortie) {
  if (sortie.type === 'airdrop') return { x: -2180, z: -650, r: 90, kind: 'drop', label: 'Saltpan market marker' };
  if (sortie.type === 'fire') return { x: 1120, z: 1320, r: 230, kind: 'fire', label: 'Burning stilt village' };
  if (sortie.type === 'sar') return { x: 1960, z: -1520, r: 180, kind: 'flare', label: 'Missing fishing boat' };
  return null;
}

function objectiveList(sortie, landingField, upgrades = {}) {
  const objectives = [];
  if (sortie.type === 'medevac') {
    objectives.push({ id: 'pickup', label: `Land at ${FIELD_BY_ID.get(sortie.pickup).name} for the patient`, done: false, points: 120 + Math.round(60 * (upgrades.medevac ?? 0)) });
  }
  if (sortie.rings > 0) {
    objectives.push({ id: 'rings', label: `Fly the ${sortie.rings} route rings`, done: false, points: sortie.rings * 40, progress: 0, total: sortie.rings });
  }
  if (sortie.type === 'airdrop') objectives.push({ id: 'drop', label: 'Drop the parcel inside 120 m of the market marker', done: false, points: 160 });
  if (sortie.type === 'fire') {
    objectives.push({ id: 'scoop', label: 'Scoop a full tank from the lagoon', done: false, points: 90 });
    objectives.push({ id: 'drop', label: 'Make two water drops on the village', done: false, points: 280, progress: 0, total: 2 });
  }
  if (sortie.type === 'sar') objectives.push({ id: 'drop', label: 'Drop the flare inside 180 m of the boat', done: false, points: 180 });
  if (sortie.type === 'race') objectives.push({ id: 'race', label: 'Beat the rival courier', done: false, points: 180 });
  if (sortie.divert) objectives.push({ id: 'divert', label: `Call the divert to ${FIELD_BY_ID.get(sortie.divert).name} if fuel is short`, done: false, points: 60, optional: true });
  objectives.push({ id: 'land', label: `Land at ${landingField.name}`, done: false, points: 200 });
  return objectives;
}

export function createMission(sortie, { upgrades = {}, aircraftSpec, rivalActive = true } = {}) {
  const route = buildMissionRoute(sortie);
  const landingField = route.landingField;
  const weather = createWeather(sortie.weatherSeed);
  arrangeWeatherForSortie(weather, sortie, route);
  const rival = createRival({
    seed: sortie.id * 31 + 7,
    routeLength: routeLengthOf(route),
    speed: aircraftSpec?.cruise ?? 46,
    active: Boolean(sortie.rival) && rivalActive,
  });
  const mission = {
    sortie,
    route,
    startField: route.startField,
    landingField,
    divertField: sortie.divert ? FIELD_BY_ID.get(sortie.divert) : null,
    pickupField: sortie.pickup ? FIELD_BY_ID.get(sortie.pickup) : null,
    rings: route.rings.map((ring) => ({ ...ring, passed: false })),
    nextRing: 0,
    ringsPassed: 0,
    target: route.target,
    objectives: objectiveList(sortie, landingField, upgrades),
    upgrades,
    elapsed: 0,
    timeLimit: sortie.timeLimit,
    completed: false,
    failed: false,
    crashed: false,
    divertDeclared: false,
    pickupDone: !sortie.pickup,
    dropDone: false,
    dropAccuracy: null,
    scoop: 0,
    tankFull: false,
    fireDrops: 0,
    landing: null,
    landedField: null,
    wrongField: false,
    rival,
    weather,
    events: [],
    startPosition: route.startPosition,
    score: 0,
    earnings: 0,
    grade: 'D',
    notes: [],
    stats: {},
  };
  mission.weather = weather;
  return mission;
}

/** Puts the story's front where the sortie needs it: a squall on the storm run, dust on the last run. */
function arrangeWeatherForSortie(weather, sortie, route) {
  const destination = route.destination;
  if (sortie.type === 'storm') {
    const rain = weather.fronts.find((front) => front.kind === 'rain');
    rain.x = destination.x - 900;
    rain.z = destination.z - 700;
    rain.vx = 2.2;
    rain.vz = 1.4;
  }
  if (sortie.type === 'final') {
    const dust = weather.fronts.find((front) => front.kind === 'dust');
    dust.x = destination.x - 1400;
    dust.z = destination.z - 900;
    dust.vx = 5.4;
    dust.vz = 1.2;
  }
  if (sortie.type === 'night') {
    for (const front of weather.fronts) {
      front.x += 1600;
      front.z -= 1200;
    }
  }
  if (sortie.type === 'ferry') {
    const breeze = weather.fronts.find((front) => front.kind === 'breeze');
    breeze.x = route.startPosition.x;
    breeze.z = route.startPosition.z;
  }
}

function objectiveOf(mission, id) {
  return mission.objectives.find((objective) => objective.id === id);
}

function markObjective(mission, id, done = true) {
  const objective = objectiveOf(mission, id);
  if (objective && !objective.done) {
    objective.done = done;
    mission.events.push({ type: 'objective', id, label: objective.label });
  }
}

/** One mission step: rings in order, scoop, drops, divert call, timeout. Returns the events. */
export function updateMission(mission, flight, dt, input = {}) {
  const events = [];
  if (mission.completed || mission.failed) return events;
  mission.elapsed += dt;
  updateWeather(mission.weather, dt);

  const canRing = mission.pickupDone;
  if (canRing && mission.nextRing < mission.rings.length) {
    const ring = mission.rings[mission.nextRing];
    if (distance3D(flight.pos, ring) < ring.r) {
      ring.passed = true;
      mission.nextRing += 1;
      mission.ringsPassed += 1;
      const objective = objectiveOf(mission, 'rings');
      if (objective) objective.progress = mission.ringsPassed;
      events.push({ type: 'ring', index: mission.ringsPassed, total: mission.rings.length });
      if (mission.ringsPassed >= mission.rings.length) markObjective(mission, 'rings');
    }
  }

  if (mission.sortie.type === 'fire') {
    const overWater = flight.groundSurface?.kind === 'water';
    if (!mission.tankFull && overWater && flight.agl < 32 && flight.speed > 18) {
      mission.scoop = clamp(mission.scoop + dt / (2.6 / (1 + (mission.upgrades.fireTank ?? 0))), 0, 1);
      if (mission.scoop >= 1) {
        mission.tankFull = true;
        markObjective(mission, 'scoop');
        events.push({ type: 'scoop', full: true });
      }
    }
  }

  if (input.action) {
    handleAction(mission, flight, events);
  }

  if (input.divert && !mission.divertDeclared) {
    const radioField = (mission.upgrades.radio ?? 0) > 0 ? nearestAirfield(flight.pos.x, flight.pos.z).field : null;
    const divertField = radioField ?? mission.divertField;
    if (!divertField) return events;
    mission.divertDeclared = true;
    mission.landingField = divertField;
    markObjective(mission, 'divert');
    const land = objectiveOf(mission, 'land');
    if (land) land.label = `Land at ${divertField.name} after the divert`;
    events.push({ type: 'divert', field: divertField });
  }

  if (mission.elapsed > mission.timeLimit) {
    mission.failed = true;
    events.push({ type: 'timeout' });
  }
  mission.events.push(...events);
  return events;
}

function handleAction(mission, flight, events) {
  const type = mission.sortie.type;
  const target = mission.target;
  if (type === 'airdrop' && target) {
    const distance = distance2D(flight.pos.x, flight.pos.z, target.x, target.z);
    if (flight.agl < 300 && distance < 140) {
      mission.dropDone = true;
      mission.dropAccuracy = distance;
      markObjective(mission, 'drop');
      events.push({ type: 'drop', kind: 'parcel', distance });
    } else {
      events.push({ type: 'drop-miss', reason: distance >= 140 ? 'Not over the marker' : 'Too high for the parcel' });
    }
    return;
  }
  if (type === 'sar' && target) {
    const distance = distance2D(flight.pos.x, flight.pos.z, target.x, target.z);
    const radius = 180 * (1 + (flight.upgrades.hoist ?? 0));
    if (flight.agl < 230 && distance < radius) {
      mission.dropDone = true;
      mission.dropAccuracy = distance;
      markObjective(mission, 'drop');
      events.push({ type: 'drop', kind: 'flare', distance });
    } else {
      events.push({ type: 'drop-miss', reason: distance >= radius ? 'Not over the boat' : 'Too high for the flare' });
    }
    return;
  }
  if (type === 'fire' && target) {
    const distance = distance2D(flight.pos.x, flight.pos.z, target.x, target.z);
    if (!mission.tankFull) {
      events.push({ type: 'drop-miss', reason: 'Tank empty, scoop first' });
      return;
    }
    if (flight.agl < 150 && distance < target.r) {
      mission.fireDrops += 1;
      mission.tankFull = false;
      mission.scoop = 0;
      const objective = objectiveOf(mission, 'drop');
      if (objective) objective.progress = mission.fireDrops;
      if (mission.fireDrops >= 2) markObjective(mission, 'drop');
      events.push({ type: 'drop', kind: 'water', distance, drops: mission.fireDrops });
    } else {
      events.push({ type: 'drop-miss', reason: distance >= target.r ? 'Not over the village' : 'Too high for the drop' });
    }
  }
}

/** The touchdown hook: pickup landings, the graded landing and landings at the wrong field. */
export function missionTouchdown(mission, flight, touchdown) {
  const events = [];
  const surface = touchdown.surface;
  let field = touchdown.field ?? null;
  if (field === null) {
    const near = nearestAirfield(touchdown.x, touchdown.z);
    if (near.distance < 420) field = near.field;
  }
  mission.landedField = field;
  if (!mission.pickupDone && mission.pickupField && field?.id === mission.pickupField.id) {
    mission.pickupDone = true;
    markObjective(mission, 'pickup');
    events.push({ type: 'pickup', field });
    mission.events.push(...events);
    return events;
  }
  const wanted = mission.landingField;
  const onWanted = field?.id === wanted.id;
  const landing = gradeLanding({
    field: wanted,
    x: touchdown.x,
    z: touchdown.z,
    sinkRate: touchdown.sinkRate,
    speed: touchdown.speed,
    spec: flight.spec,
    crosswind: touchdown.crosswind,
    onRunway: surface === 'runway' && onWanted,
  });
  mission.landing = landing;
  mission.completed = true;
  if (onWanted) {
    markObjective(mission, 'land');
    events.push({ type: 'landed', field: wanted, landing });
  } else {
    mission.wrongField = true;
    events.push({ type: 'landed-wrong', field, landing });
  }
  if (mission.rival.active) {
    const result = rivalResult(mission.rival, mission.elapsed, true);
    mission.rivalResult = result;
    if (result.winner === 'you') markObjective(mission, 'race');
  }
  mission.events.push(...events);
  return events;
}

export function missionCrash(mission, flight, reason) {
  mission.failed = true;
  mission.crashed = true;
  mission.notes.push(`Aircraft down: ${reason}`);
  mission.events.push({ type: 'crash', reason });
}

/** The complete debrief: objectives, rings, landing, time, damage, rival, score and earnings. */
export function finishMission(mission, flight) {
  const landing = mission.landing;
  const objectives = mission.objectives.map((objective) => ({ ...objective }));
  const objectivePoints = objectives.filter((objective) => objective.done).reduce((sum, objective) => sum + objective.points, 0);
  const ringPoints = mission.ringsPassed * 40;
  const landingPoints = mission.completed && !mission.wrongField && landing ? Math.round(landing.score * 2.4) : 0;
  const timeBonus = mission.completed ? Math.round(clamp((mission.timeLimit - mission.elapsed) / mission.timeLimit, 0, 1) * 120) : 0;
  const damageCost = repairBill(flight.damage);
  const damagePenalty = Math.round(damageCost * 0.35);
  const raceBonus = mission.rivalResult?.winner === 'you' ? 150 : 0;
  const divertBonus = mission.divertDeclared ? 60 : 0;
  const rawScore = objectivePoints + ringPoints + landingPoints + timeBonus + raceBonus + divertBonus - damagePenalty;
  const score = mission.failed ? Math.max(0, Math.round(rawScore * 0.3)) : Math.max(0, Math.round(rawScore));
  const completed = mission.completed && !mission.wrongField && !mission.failed;
  const earnings = Math.round((score * 1.25 + (completed ? 120 : 0)) / 10) * 10;
  const ratio = score / Math.max(240, 200 + mission.sortie.rings * 40 + 400);
  const grade = mission.failed ? 'F' : mission.wrongField ? 'C' : ratio >= 0.95 ? 'S' : ratio >= 0.82 ? 'A' : ratio >= 0.66 ? 'B' : ratio >= 0.5 ? 'C' : 'D';

  const notes = [...mission.notes];
  if (mission.failed) notes.push('Sortie not completed, no contract pay');
  if (mission.wrongField) notes.push(`Landed at ${mission.landedField?.name ?? 'an open field'}, not the contract field`);
  if (landing) notes.push(...landing.notes);
  if (mission.divertDeclared) notes.push(`Divert declared to ${mission.landingField.name}, the call was made in time`);
  if (mission.rivalResult) notes.push(mission.rivalResult.label);
  if (damageCost > 0) notes.push(`Repairs on the six parts come to $${damageCost}`);
  if (mission.sortie.type === 'fire' && mission.fireDrops < 2) notes.push('The village fire is only partly out');
  if (notes.length === 0) notes.push('Clean sortie, no damage and no complaints');

  return {
    sortie: mission.sortie,
    completed,
    failed: mission.failed,
    crashed: mission.crashed,
    wrongField: mission.wrongField,
    time: mission.elapsed,
    timeLimit: mission.timeLimit,
    ringsPassed: mission.ringsPassed,
    ringTotal: mission.rings.length,
    objectives,
    objectivePoints,
    ringPoints,
    landingPoints,
    timeBonus,
    raceBonus,
    divertBonus,
    damagePenalty,
    damageCost,
    score,
    earnings,
    grade,
    landing,
    rival: mission.rivalResult ?? null,
    divertDeclared: mission.divertDeclared,
    landedField: mission.landedField,
    notes,
    damage: { ...flight.damage },
    fuelLeft: flight.fuelLeft + flight.fuelRight,
    dropAccuracy: mission.dropAccuracy,
    fireDrops: mission.fireDrops,
    stats: {
      sortieId: mission.sortie.id,
      type: mission.sortie.type,
      rings: mission.ringsPassed,
      landingGrade: landing?.grade ?? null,
      landingScore: landing?.score ?? 0,
      damageFree: repairBill(flight.damage) === 0,
      raceWon: mission.rivalResult?.winner === 'you',
      divert: mission.divertDeclared,
      night: Boolean(mission.sortie.night),
      dust: mission.sortie.type === 'final',
      completed,
      earnings,
    },
  };
}

/** The next thing the pilot should aim at, for the HUD distance and bearing and the minimap. */
export function nextTargetFor(mission) {
  if (!mission.pickupDone && mission.pickupField) {
    const threshold = runwayFrame(mission.pickupField).threshold;
    return { x: threshold.x, z: threshold.z, label: `Pickup ${mission.pickupField.name}`, kind: 'pickup' };
  }
  if (mission.nextRing < mission.rings.length) {
    const ring = mission.rings[mission.nextRing];
    return { x: ring.x, z: ring.z, label: `Ring ${mission.nextRing + 1} of ${mission.rings.length}`, kind: 'ring' };
  }
  if (mission.target && !mission.dropDone && mission.sortie.type !== 'fire') {
    return { x: mission.target.x, z: mission.target.z, label: mission.target.label, kind: 'target' };
  }
  if (mission.sortie.type === 'fire' && mission.fireDrops < 2) {
    if (!mission.tankFull) return { x: mission.target.x, z: mission.target.z, label: 'Scoop over the lagoon, then the village', kind: 'target' };
    return { x: mission.target.x, z: mission.target.z, label: 'Drop on the village', kind: 'target' };
  }
  const threshold = runwayFrame(mission.landingField).threshold;
  return { x: threshold.x, z: threshold.z, label: `Land ${mission.landingField.name}`, kind: 'landing' };
}

export function targetBearing(mission, flight) {
  const target = nextTargetFor(mission);
  return {
    ...target,
    distance: distance2D(flight.pos.x, flight.pos.z, target.x, target.z),
    bearing: bearingBetween(flight.pos.x, flight.pos.z, target.x, target.z),
  };
}

/** Fuel planner numbers for the briefing card, computed from the same route the mission flies. */
export function planFuel(sortie, spec, upgrades = {}) {
  const route = buildMissionRoute(sortie);
  const start = route.startPosition;
  let distance = 0;
  let previous = { x: start.x, z: start.z };
  for (const ring of route.rings) {
    distance += distance2D(previous.x, previous.z, ring.x, ring.z);
    previous = { x: ring.x, z: ring.z };
  }
  if (route.target) {
    distance += distance2D(previous.x, previous.z, route.target.x, route.target.z);
    previous = { x: route.target.x, z: route.target.z };
  }
  const threshold = runwayFrame(route.landingField).threshold;
  distance += distance2D(previous.x, previous.z, threshold.x, threshold.z) + 900;
  const cruise = spec.cruise;
  const cruiseTime = distance / cruise;
  const burnPerSecond = spec.burn * 0.32 * (0.35 + 0.65 * 0.62) * 1.04;
  const tripBurn = burnPerSecond * cruiseTime;
  const reserve = tripBurn * 0.3 + 6;
  const required = tripBurn + reserve;
  const capacity = (spec.tank + (upgrades.auxFuel ?? 0)) * 2;
  const loaded = capacity * sortie.fuel;
  const bingo = reserve + tripBurn * 0.45;
  const divertField = sortie.divert ? FIELD_BY_ID.get(sortie.divert) : null;
  const divertDistance = divertField ? distance2D(threshold.x, threshold.z, divertField.x, divertField.z) : 0;
  const divertFuel = divertField ? burnPerSecond * (divertDistance / cruise) + 6 : 0;
  return {
    distance,
    cruiseTime,
    tripBurn,
    reserve,
    required,
    capacity,
    loaded,
    bingo,
    divertField,
    divertDistance,
    divertFuel,
    feasible: loaded >= required,
    margin: loaded - required,
    notes: [
      `Route ${Math.round(distance / 1000 * 10) / 10} km at ${Math.round(cruise * 1.94384)} kt cruise`,
      `Trip burn ${tripBurn.toFixed(1)} L, reserve ${reserve.toFixed(1)} L`,
      loaded >= required ? `Loaded ${loaded.toFixed(0)} L, margin ${(loaded - required).toFixed(0)} L` : `Loaded ${loaded.toFixed(0)} L, short by ${(required - loaded).toFixed(0)} L`,
      divertField ? `Bingo ${bingo.toFixed(0)} L, divert to ${divertField.name} needs ${divertFuel.toFixed(0)} L` : `Bingo ${bingo.toFixed(0)} L`,
    ],
  };
}

export function missionProgress(mission) {
  const objectives = mission.objectives;
  const done = objectives.filter((objective) => objective.done).length;
  return { done, total: objectives.length, fraction: done / Math.max(1, objectives.length) };
}

export function sortieStatLine(sortie) {
  return `${sortie.rings} rings, ${FIELD_BY_ID.get(sortie.land).name}, ${sortie.difficulty}`;
}

export function makeCampaignState(seed = 'campaign') {
  const random = makeRandom(seed);
  return {
    currentSortie: 1,
    completed: {},
    bestGrades: {},
    wallet: 1450,
    earnings: 0,
    medals: [],
    stats: {
      sorties: 0, rings: 0, landings: 0, bestLanding: 0, racesWon: 0, damageFree: 0,
      diverts: 0, nightLandings: 0, dustLandings: 0, refits: 0, crashes: 0, fireDrops: 0,
    },
    randomSeed: random() * 1000,
  };
}

export function applyDebriefToCampaign(campaign, debrief) {
  campaign.stats.sorties += 1;
  campaign.stats.rings += debrief.ringsPassed;
  campaign.earnings += debrief.earnings;
  campaign.wallet += debrief.earnings;
  if (debrief.completed) {
    campaign.completed[debrief.sortie.id] = true;
    const best = campaign.bestGrades[debrief.sortie.id];
    const order = { S: 6, A: 5, B: 4, C: 3, D: 2, F: 1 };
    if (!best || (order[debrief.grade] ?? 0) > (order[best] ?? 0)) campaign.bestGrades[debrief.sortie.id] = debrief.grade;
    campaign.currentSortie = Math.min(SORTIES.length, debrief.sortie.id + 1);
  }
  if (debrief.landing) {
    campaign.stats.landings += 1;
    campaign.stats.bestLanding = Math.max(campaign.stats.bestLanding, debrief.landing.score);
    if (debrief.sortie.night) campaign.stats.nightLandings += 1;
    if (debrief.sortie.type === 'final') campaign.stats.dustLandings += 1;
  }
  if (debrief.stats.raceWon) campaign.stats.racesWon += 1;
  if (debrief.stats.damageFree) campaign.stats.damageFree += 1;
  if (debrief.divertDeclared) campaign.stats.diverts += 1;
  if (debrief.crashed) campaign.stats.crashes += 1;
  campaign.stats.fireDrops += debrief.fireDrops;
  return campaign;
}
