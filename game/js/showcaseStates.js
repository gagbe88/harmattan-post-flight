// The showcase states the game offers from its campaign screen and from hash routes (#shot=cover,
// #shot=cockpit, #shot=campaign, #shot=debrief). Each one sets up a real, seeded game state, so the
// screenshots are renders of the game's own code. The module also holds the simple autopilot the
// showcase and the automated flight test use to fly a ring and a landing through the real physics.

import { aircraftById } from './aircraft4Hangar.js';
import { createFlightState } from './flightModelStallAndWind.js';
import { createCamera, updateChaseCamera, updateCockpitCamera } from './renderBrightLagoon.js';
import { createMission, makeCampaignState, sortieById, applyDebriefToCampaign, finishMission } from './sorties12Campaign.js';
import { FIELD_BY_ID, groundHeightAt, nearestAirfield, runwayFrame } from './lagoonTerrainAndAirfields.js';
import { sampleWeather } from './weather3Fronts.js';
import { gradeLanding } from './landingGraderPapi.js';
import { createRecorder, seededRecorder } from './flightRecorderDebrief.js';
import { createRival } from './rivalCourierRace.js';
import { createHangar, refitEffects } from './refits18Workshop.js';
import { earnedMedals } from './medals24Feats.js';
import { bearingBetween, clamp, DEG, distance2D, wrapAngle } from './mathUtils.js';

function settleChase(camera, flight, groundHeight) {
  camera.pos.x = flight.pos.x;
  camera.pos.y = flight.pos.y + 6;
  camera.pos.z = flight.pos.z;
  camera.yaw = flight.yaw;
  camera.pitch = flight.pitch;
  for (let i = 0; i < 40; i += 1) updateChaseCamera(camera, flight, 0.08, { groundHeight });
  return camera;
}

function setWeatherForShowcase(mission, kind) {
  const dust = mission.weather.fronts.find((front) => front.kind === 'dust');
  const rain = mission.weather.fronts.find((front) => front.kind === 'rain');
  const breeze = mission.weather.fronts.find((front) => front.kind === 'breeze');
  if (kind === 'cover') {
    dust.x = -2450; dust.z = 650; dust.vx = 5; dust.vz = 1;
    rain.x = 3600; rain.z = -1500;
    breeze.x = 2400; breeze.z = -2600;
  }
  if (kind === 'cockpit') {
    dust.x = -4200; dust.z = 3400;
    rain.x = 4200; rain.z = -2600;
    breeze.x = -3000; breeze.z = -1200;
  }
}

export function setupCover(game, params = {}) {
  const spec = aircraftById('kestrel');
  const sortie = sortieById(1);
  const mission = createMission(sortie, { upgrades: refitEffects(game.hangar), aircraftSpec: spec });
  setWeatherForShowcase(mission, 'cover');
  const yaw = 240 * DEG;
  const flight = createFlightState(spec, {
    x: 1200, y: 200, z: 1950, yaw, pitch: -0.035, roll: 0.08, speed: 43, throttle: 0.62,
    gearDown: false, flaps: 1, fuelLeft: 84, fuelRight: 92,
    upgrades: refitEffects(game.hangar),
    damage: { gear: 0.18, prop: 0.1, rightWing: 0.06 },
  });
  flight.agl = flight.pos.y - groundHeightAt(flight.pos.x, flight.pos.z);
  flight.displaySpeed = flight.speed;
  const ahead = {
    x: flight.pos.x + Math.sin(yaw) * 390,
    y: 225,
    z: flight.pos.z + Math.cos(yaw) * 390,
    r: 54,
    passed: false,
  };
  mission.rings = [
    { x: 1380, y: 214, z: 2110, r: 52, passed: true },
    { x: 1470, y: 204, z: 2220, r: 52, passed: true },
    ahead,
  ];
  mission.nextRing = 2;
  mission.ringsPassed = 2;
  const ringObjective = mission.objectives.find((objective) => objective.id === 'rings');
  if (ringObjective) {
    ringObjective.progress = 2;
    ringObjective.total = 3;
    ringObjective.label = 'Fly the 3 route rings';
  }
  mission.elapsed = 132;
  mission.rival.active = true;
  mission.rival.progress = 0.58;
  mission.rival.covered = mission.rival.routeLength * 0.58;
  mission.banner = null;
  game.mission = mission;
  game.flight = flight;
  game.sortie = sortie;
  game.view = 'chase';
  game.autopilot = params.auto ? 'level' : null;
  game.autopilotAltitude = flight.pos.y;
  game.freeze = !params.auto;
  game.particles = [];
  game.recorder = createRecorder();
  game.weatherSample = sampleWeather(mission.weather, flight.pos.x, flight.pos.z);
  game.camera = settleChase(createCamera(), flight, 2.5);
  game.mode = 'flight';
  game.debrief = null;
  game.showcase = 'cover';
  return { screen: 'flight', autopilot: Boolean(params.auto) };
}

export function setupCockpit(game, params = {}) {
  const spec = aircraftById('kestrel');
  const sortie = sortieById(1);
  const mission = createMission(sortie, { upgrades: refitEffects(game.hangar), aircraftSpec: spec });
  setWeatherForShowcase(mission, 'cockpit');
  const field = FIELD_BY_ID.get('HBR');
  const threshold = runwayFrame(field).threshold;
  const yaw = (field.heading * Math.PI) / 180;
  const along = 200;
  const position = {
    x: threshold.x - Math.sin(yaw) * along,
    y: field.elev + along * Math.tan((3 * Math.PI) / 180) + 2.0,
    z: threshold.z - Math.cos(yaw) * along,
  };
  const flight = createFlightState(spec, {
    x: position.x, y: position.y, z: position.z, yaw, pitch: 0, roll: 0, speed: 30.5,
    throttle: 0.38, gearDown: true, flaps: 2, fuelLeft: 46, fuelRight: 38,
    upgrades: refitEffects(game.hangar),
    damage: { engine: 0.12, gear: 0.18, prop: 0.08, leftWing: 0.04 },
  });
  flight.agl = flight.pos.y - groundHeightAt(flight.pos.x, flight.pos.z);
  flight.displaySpeed = flight.speed;
  mission.rings = mission.rings.map((ring) => ({ ...ring, passed: true }));
  mission.nextRing = mission.rings.length;
  mission.ringsPassed = mission.rings.length;
  const ringObjective = mission.objectives.find((objective) => objective.id === 'rings');
  if (ringObjective) {
    ringObjective.done = true;
    ringObjective.progress = ringObjective.total;
  }
  mission.elapsed = 246;
  mission.banner = { text: 'Cleared to land, two white two red', until: 999 };
  game.mission = mission;
  game.flight = flight;
  game.sortie = sortie;
  game.view = 'cockpit';
  game.autopilot = params.auto ? 'approach' : null;
  game.freeze = !params.auto;
  game.particles = [];
  game.recorder = createRecorder();
  game.weatherSample = sampleWeather(mission.weather, flight.pos.x, flight.pos.z);
  game.camera = createCamera();
  updateCockpitCamera(game.camera, flight, 1);
  game.mode = 'flight';
  game.debrief = null;
  game.showcase = 'cockpit';
  return { screen: 'flight', autopilot: Boolean(params.auto) };
}

export function setupCampaign(game) {
  const campaign = makeCampaignState('showcase-campaign');
  campaign.currentSortie = 7;
  campaign.wallet = 3240;
  campaign.earnings = 5210;
  for (let id = 1; id <= 6; id += 1) campaign.completed[id] = true;
  campaign.bestGrades = { 1: 'A', 2: 'B', 3: 'A', 4: 'S', 5: 'B', 6: 'C' };
  campaign.stats = {
    sorties: 6, rings: 26, landings: 6, bestLanding: 88, racesWon: 0, damageFree: 2,
    diverts: 1, nightLandings: 0, dustLandings: 0, refits: 8, crashes: 0, fireDrops: 2,
    maxFireDrops: 2, bestDropAccuracy: 34, bestFlareAccuracy: 52,
  };
  campaign.medals = earnedMedals(campaign).map((medal) => medal.id);
  game.campaign = campaign;
  game.hangar = createHangar(['floats', 'tune', 'balance', 'spar', 'injector', 'auxtank', 'brakes', 'radar']);
  campaign.stats.refits = game.hangar.owned.size;
  game.mode = 'campaign';
  game.debrief = null;
  game.showcase = 'campaign';
  game.freeze = true;
  return { screen: 'campaign' };
}

export function setupDebrief(game) {
  const spec = aircraftById('courier');
  const sortie = sortieById(10);
  const mission = createMission(sortie, { upgrades: refitEffects(game.hangar), aircraftSpec: spec });
  const field = FIELD_BY_ID.get('HBR');
  const threshold = runwayFrame(field).threshold;
  const yaw = (field.heading * Math.PI) / 180;
  const flight = createFlightState(spec, {
    x: threshold.x - Math.sin(yaw) * 260, y: field.elev + 1, z: threshold.z - Math.cos(yaw) * 260,
    yaw, speed: 29, throttle: 0.1, gearDown: true, flaps: 3, fuelLeft: 38, fuelRight: 46,
    upgrades: refitEffects(game.hangar),
    damage: { gear: 0.22, prop: 0.12, leftWing: 0.08, engine: 0.04 },
  });
  flight.agl = flight.pos.y - groundHeightAt(flight.pos.x, flight.pos.z);
  flight.displaySpeed = flight.speed;
  mission.rings = mission.rings.map((ring) => ({ ...ring, passed: true }));
  mission.nextRing = mission.rings.length;
  mission.ringsPassed = mission.rings.length;
  mission.elapsed = 236;
  mission.completed = true;
  mission.pickupDone = true;
  mission.landing = gradeLanding({
    field,
    x: threshold.x + Math.sin(yaw) * 220,
    z: threshold.z + Math.cos(yaw) * 220,
    sinkRate: -1.1,
    speed: 29,
    spec,
    crosswind: 6,
    onRunway: true,
  });
  mission.landedField = field;
  for (const objective of mission.objectives) objective.done = true;
  mission.rival.finished = true;
  mission.rival.progress = 1;
  mission.rival.covered = mission.rival.routeLength;
  mission.rival.finishTime = 242;
  mission.rival.time = 242;
  mission.rivalResult = {
    name: mission.rival.name,
    rivalTime: 242,
    playerTime: 236,
    margin: 6,
    winner: 'you',
    label: `You beat ${mission.rival.name} by 6.0 seconds`,
  };
  const debrief = finishMission(mission, flight);
  debrief.recorder = seededRecorder(10);
  debrief.rival = mission.rivalResult;
  debrief.nextSortie = sortieById(11);
  game.debrief = debrief;
  game.mission = mission;
  game.flight = flight;
  game.recorder = debrief.recorder;
  game.mode = 'debrief';
  game.showcase = 'debrief';
  game.freeze = true;
  return { screen: 'debrief' };
}

export function applyShowcase(game, name, params = {}) {
  if (name === 'cover') return setupCover(game, params);
  if (name === 'cockpit') return setupCockpit(game, params);
  if (name === 'campaign') return setupCampaign(game);
  if (name === 'debrief') return setupDebrief(game);
  return setupCampaign(game);
}

/** Autopilot for the showcase and the flight test: real controls through the real flight model. */
export function autopilotControls(game) {
  const { flight, mission } = game;
  if (!flight || !mission) return null;
  if (game.autopilot === 'level') {
    const targetY = game.autopilotAltitude ?? flight.pos.y;
    return {
      pitchAxis: clamp((targetY - flight.pos.y) * 0.02 - flight.vs * 0.08, -0.4, 0.5),
      rollAxis: clamp(-flight.roll * 2, -0.4, 0.4),
      yawAxis: 0,
      throttle: clamp(0.5 + (43 - flight.speed) * 0.06, 0.2, 0.9),
      brake: 0,
    };
  }
  const landingField = mission.landingField;
  const threshold = runwayFrame(landingField).threshold;
  let target = null;
  let targetAlt = flight.pos.y;
  let landing = false;
  if (mission.pickupField && !mission.pickupDone) {
    const pickupThreshold = runwayFrame(mission.pickupField).threshold;
    target = { x: pickupThreshold.x, z: pickupThreshold.z };
    landing = true;
  } else if (mission.nextRing < mission.rings.length) {
    const ring = mission.rings[mission.nextRing];
    target = { x: ring.x, z: ring.z };
    targetAlt = ring.y;
  } else {
    target = { x: threshold.x, z: threshold.z };
    landing = true;
  }
  const distance = distance2D(flight.pos.x, flight.pos.z, target.x, target.z);
  const bearing = bearingBetween(flight.pos.x, flight.pos.z, target.x, target.z);
  let desiredYaw = bearing * DEG;
  if (landing && distance < 2600) desiredYaw = (landingField.heading * Math.PI) / 180;
  const headingError = wrapAngle(desiredYaw - flight.yaw);
  let rollAxis = clamp(headingError * 1.9, -0.85, 0.85);
  if (Math.abs(flight.roll) > 45 * DEG) rollAxis = -Math.sign(flight.roll) * 0.5;

  const approachSpeed = Math.max(flight.spec.approach * 1.06, flight.stallSpeed * 1.32);
  let targetSpeed = flight.spec.cruise;
  if (landing) {
    const along = distance2D(flight.pos.x, flight.pos.z, threshold.x, threshold.z);
    targetAlt = landingField.elev + Math.max(1.2, along * Math.tan((3 * Math.PI) / 180) + 1.2);
    targetSpeed = approachSpeed;
    if (along < 900) flight.gearDown = true;
    if (along < 3600) flight.flaps = Math.max(flight.flaps, 2);
    if (along < 1100) flight.flaps = 3;
  } else {
    flight.gearDown = flight.spec.gearRetractable ? false : flight.gearDown;
    flight.flaps = 0;
  }
  if (flight.onGround) {
    const atPickup = mission.pickupField && !mission.pickupDone && distance < 500;
    if (mission.completed) {
      return { pitchAxis: 0, rollAxis: 0, yawAxis: 0, throttle: 0, brake: 1 };
    }
    return {
      pitchAxis: atPickup ? 0 : 0.65,
      rollAxis: 0,
      yawAxis: 0,
      throttle: 1,
      brake: atPickup ? 0.8 : 0,
    };
  }
  let desiredVs = clamp((targetAlt - flight.pos.y) * 0.12, -3.2, 3.2);
  if (landing) desiredVs -= flight.speed * 0.052;
  let pitchAxis = clamp((desiredVs - flight.vs) * 0.12, -0.38, 0.5);
  if (landing && distance < 55 && flight.agl < 7) {
    desiredVs = -0.35;
    pitchAxis = clamp((desiredVs - flight.vs) * 0.22, -0.2, 0.55);
  }
  if (flight.speed < flight.stallSpeed * 1.18) {
    pitchAxis = Math.min(pitchAxis, 0.15);
    targetSpeed = Math.max(targetSpeed, flight.stallSpeed * 1.3);
  }
  const throttle = clamp(0.34 + (targetSpeed - flight.speed) * 0.09, 0, 1);
  if (Math.abs(flight.fuelLeft - flight.fuelRight) > flight.tank * 0.1) {
    flight.tankSelector = flight.tankSelector === 'left' ? 'right' : 'left';
  }
  return { pitchAxis, rollAxis, yawAxis: 0, throttle, brake: 0 };
}

export function showcaseHash() {
  return ['cover', 'cockpit', 'campaign', 'debrief'];
}
