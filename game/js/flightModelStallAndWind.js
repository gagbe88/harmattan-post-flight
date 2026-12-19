// The flight model: pitch, roll, yaw, throttle, flaps, gear, brakes, lift and stall, buffet, ground
// effect, crosswind and turbulence, fuel burn by throttle and weight across two tanks, engine heat,
// and the six damaged parts changing the handling. Positions are metres, y is up, yaw 0 is north.

import {
  clamp, damp, DEG, GRAVITY, RAD, forwardVector, wrapAngle, yawToHeading,
} from './mathUtils.js';
import { addDamage, createDamage, damageFromTouchdown, handlingEffects, wearInFlight } from './damage6PartsAndRepairs.js';

export function createFlightState(spec, options = {}) {
  const upgrades = options.upgrades ?? {};
  const tank = spec.tank + (upgrades.auxFuel ?? 0);
  const fuelLeft = options.fuelLeft ?? tank;
  const fuelRight = options.fuelRight ?? tank;
  const flight = {
    spec,
    upgrades,
    pos: { x: options.x ?? 0, y: options.y ?? 200, z: options.z ?? 0 },
    yaw: options.yaw ?? 0,
    pitch: options.pitch ?? 0,
    roll: options.roll ?? 0,
    speed: options.speed ?? spec.cruise * 0.8,
    throttle: options.throttle ?? 0.6,
    flaps: options.flaps ?? 0,
    gearDown: options.gearDown ?? (spec.gearType === 'wheels'),
    brakes: options.brakes ?? 0,
    fuelLeft,
    fuelRight,
    tank,
    cargo: options.cargo ?? 0,
    engineHeat: 0.2,
    damage: options.damage ? { ...createDamage(), ...options.damage } : createDamage(),
    stalled: false,
    buffet: 0,
    onGround: options.onGround ?? false,
    crashed: false,
    vs: 0,
    heading: 0,
    agl: 0,
    weight: spec.mass,
    stallSpeed: spec.stall,
    propPhase: 0,
    time: 0,
    events: [],
    tankSelector: 'left',
    groundSurface: null,
    touchdownInfo: null,
  };
  if (options.gearDown === undefined && spec.gearType === 'wheels') flight.gearDown = true;
  flight.heading = yawToHeading(flight.yaw);
  updateMass(flight);
  return flight;
}

export function fuelTotal(flight) {
  return flight.fuelLeft + flight.fuelRight;
}

export function fuelFraction(flight) {
  return fuelTotal(flight) / Math.max(1, flight.tank * 2);
}

export function updateMass(flight) {
  flight.weight = flight.spec.mass + fuelTotal(flight) * 0.72 + flight.cargo;
}

export function stallSpeedOf(flight) {
  const flapDrop = flight.flaps * 0.7;
  const heavy = Math.sqrt(flight.weight / flight.spec.mass);
  return Math.max(12, flight.spec.stall * heavy - flapDrop + flight.damage.leftWing * 1.4 + flight.damage.rightWing * 1.4);
}

export function pushEvent(flight, event) {
  flight.events.push(event);
}

export function drainEvents(flight) {
  const events = flight.events;
  flight.events = [];
  return events;
}

/**
 * One physics step. `controls` has pitchAxis, rollAxis, yawAxis (each -1..1), throttle (0..1 target)
 * and brake (0..1). `env` gives the sampled weather and the terrain queries.
 */
export function stepFlight(flight, dt, controls, env) {
  if (flight.crashed) return flight;
  const spec = flight.spec;
  const handling = handlingEffects(flight.damage, flight.upgrades);
  updateMass(flight);
  flight.stallSpeed = stallSpeedOf(flight);
  const sample = env.weather;
  const turbulence = sample?.turbulence ?? 0.08;
  const wind = sample?.wind ?? { x: 0, z: 0 };

  flight.throttle = damp(flight.throttle, clamp(controls.throttle ?? flight.throttle, 0, 1), 3.2, dt);
  flight.propPhase += dt * (8 + flight.throttle * 90) * (1 - flight.damage.prop * 0.4);

  const stallFactor = clamp(flight.speed / flight.stallSpeed, 0, 1.45);
  const authority = 0.5 + 0.5 * clamp(stallFactor, 0, 1.2);
  const pitchRate = 34 * DEG * spec.turn * handling.pitchAuthority * authority;
  const rollRate = 88 * DEG * spec.turn * (0.55 + 0.45 * clamp(stallFactor, 0, 1.2)) * (1 - flight.damage.leftWing * 0.2 - flight.damage.rightWing * 0.2);
  const yawRate = 16 * DEG * handling.yawAuthority;

  if (!flight.onGround) {
    flight.pitch += (controls.pitchAxis ?? 0) * pitchRate * dt;
    flight.roll += (controls.rollAxis ?? 0) * rollRate * dt;
    flight.roll += handling.rollBias * 24 * DEG * dt;
    flight.yaw += (controls.yawAxis ?? 0) * yawRate * dt;
    const bankTurn = (GRAVITY * Math.tan(flight.roll)) / Math.max(24, flight.speed);
    flight.yaw += bankTurn * dt * 0.9;

    flight.pitch += (Math.random() - 0.5) * turbulence * dt * 0.45;
    flight.roll += (Math.random() - 0.5) * turbulence * dt * 0.85;
    flight.yaw += (Math.random() - 0.5) * turbulence * dt * 0.16;

    flight.stalled = flight.speed < flight.stallSpeed * 1.02;
    if (flight.stalled) {
      const severity = 1 - clamp(flight.speed / flight.stallSpeed, 0, 1);
      flight.buffet = clamp(0.35 + severity, 0, 1);
      flight.pitch -= (0.25 + severity * 0.75) * 55 * DEG * dt;
      flight.roll += (Math.random() - 0.5) * 22 * DEG * dt * (0.4 + severity);
    } else {
      flight.buffet = damp(flight.buffet, clamp((flight.stallSpeed * 1.22 - flight.speed) / (flight.stallSpeed * 0.25), 0, 0.6), 4, dt);
    }
  } else {
    flight.pitch += (controls.pitchAxis ?? 0) * pitchRate * 0.55 * dt;
    flight.pitch = damp(flight.pitch, 0, 1.2, dt);
    flight.roll = damp(flight.roll, 0, 5, dt);
    flight.buffet = 0;
    flight.stalled = false;
    if (flight.speed > flight.stallSpeed * 0.75) {
      flight.yaw += (controls.yawAxis ?? 0) * 26 * DEG * clamp(1 - flight.speed / 90, 0.2, 1) * dt;
    }
  }
  flight.pitch = clamp(flight.pitch, -58 * DEG, 55 * DEG);
  flight.roll = clamp(flight.roll, -84 * DEG, 84 * DEG);
  flight.yaw = wrapAngle(flight.yaw);

  const density = clamp(1 - flight.pos.y / 9000, 0.55, 1);
  const thrust = spec.thrust * flight.throttle * handling.thrust * (1 + (flight.upgrades.thrust ?? 0)) * density;
  const flapDrag = flight.flaps * 0.055;
  const gearDrag = flight.gearDown ? 0.055 : 0;
  const drag = spec.drag * flight.speed * flight.speed * handling.drag * (1 + flapDrag + gearDrag + flight.damage.gear * 0.12);
  const gravityAlong = GRAVITY * Math.sin(flight.pitch) * 0.55;

  if (flight.onGround) {
    const surface = flight.groundSurface;
    const rolling = surface?.kind === 'runway' ? 0.22 : 1.4;
    const brakeForce = (controls.brake ?? 0) * (3.4 + (flight.upgrades.brakes ?? 0) * 4.2) * (1 + (flight.upgrades.grip ?? 0) * 0.5) * (surface?.kind === 'water' ? 2.4 : 1);
    const accel = (thrust * 0.72) / flight.weight - rolling - brakeForce;
    flight.speed = Math.max(0, flight.speed + accel * dt);
    flight.throttle = Math.max(flight.throttle, 0.02);
  } else {
    const accel = (thrust - drag) / flight.weight - gravityAlong;
    flight.speed = clamp(flight.speed + accel * dt, 10, spec.maxSpeed * 1.12);
  }

  const agl = flight.pos.y - env.groundHeightAt(flight.pos.x, flight.pos.z);
  flight.agl = agl;
  const groundEffect = agl < 14 ? (1 - clamp(agl / 14, 0, 1)) : 0;
  if (!flight.onGround) {
    const lift = clamp(flight.speed / flight.stallSpeed, 0, 1.25) * handling.lift;
    const sinkPenalty = Math.max(0, 1 - lift) * 11;
    flight.vs = flight.speed * Math.sin(flight.pitch) * (0.82 + 0.18 * lift) - sinkPenalty + groundEffect * 3.2;
  } else {
    flight.vs = 0;
  }

  const forward = forwardVector(flight.yaw, flight.pitch);
  const gripFactor = 1 - Math.min(0.5, (flight.upgrades.grip ?? 0) * 0.25);
  const groundX = forward.x * flight.speed + wind.x * (flight.onGround ? 0.55 * gripFactor : 1);
  const groundZ = forward.z * flight.speed + wind.z * (flight.onGround ? 0.55 * gripFactor : 1);
  flight.pos.x += groundX * dt;
  flight.pos.z += groundZ * dt;
  flight.pos.y += flight.vs * dt;
  flight.time += dt;
  flight.heading = yawToHeading(flight.yaw);

  const burnFactor = (0.35 + flight.throttle * 0.65) * (flight.weight / (spec.mass + spec.tank * 1.4));
  const burn = spec.burn * 0.32 * burnFactor * (1 - (flight.upgrades.burn ?? 0) * 0.12) * dt;
  if (flight.tankSelector === 'left' && flight.fuelLeft > 0) flight.fuelLeft = Math.max(0, flight.fuelLeft - burn);
  else if (flight.tankSelector === 'right' && flight.fuelRight > 0) flight.fuelRight = Math.max(0, flight.fuelRight - burn);
  else if (flight.fuelLeft >= flight.fuelRight) flight.fuelLeft = Math.max(0, flight.fuelLeft - burn);
  else flight.fuelRight = Math.max(0, flight.fuelRight - burn);
  if (flight.damage.leftWing > 0.2) flight.fuelLeft = Math.max(0, flight.fuelLeft - flight.damage.leftWing * 0.035 * dt);
  if (flight.damage.rightWing > 0.2) flight.fuelRight = Math.max(0, flight.fuelRight - flight.damage.rightWing * 0.035 * dt);

  const rain = sample?.rain ?? 0;
  const pitotError = (1 - Math.min(1, flight.upgrades.pitot ?? 0)) * rain * 2.2;
  flight.airspeedOffset = (Math.random() - 0.5) * pitotError;
  flight.displaySpeed = Math.max(0, flight.speed + flight.airspeedOffset);
  const heatTarget = 0.16 + flight.throttle * 0.62 + (1 - clamp(flight.speed / 65, 0, 1)) * 0.14 + flight.damage.engine * 0.5;
  flight.engineHeat = damp(flight.engineHeat, heatTarget, 0.22, dt);
  wearInFlight(flight.damage, dt, {
    engineHeat: flight.engineHeat,
    turbulence,
    speed: flight.speed,
    maxSpeed: spec.maxSpeed,
    refits: flight.upgrades,
  });

  const surface = env.surfaceAt(flight.pos.x, flight.pos.z);
  flight.groundSurface = surface;
  const ground = surface.height;
  const newAgl = flight.pos.y - ground;
  const contactHeight = flight.spec.gearType === 'floats' ? 1.1 : 0.75;

  if (!flight.onGround && newAgl <= contactHeight + 0.25) {
    touchdown(flight, surface, newAgl, sample);
  } else if (flight.onGround) {
    flight.pos.y = ground + contactHeight;
    const surfaceKind = flight.groundSurface?.kind;
    if (flight.speed < 0.4) flight.speed = 0;
    if (flight.throttle > 0.55 && flight.speed > flight.stallSpeed * 1.06 && flight.pitch > 4 * DEG) {
      flight.onGround = false;
      flight.vs = 2.4;
      flight.pos.y = ground + 1.2;
      pushEvent(flight, { type: 'takeoff', x: flight.pos.x, z: flight.pos.z });
    }
  }

  if (flight.pos.y < ground - 1.2) {
    crash(flight, 'Terrain');
  }
  if (flight.fuelLeft + flight.fuelRight <= 0) {
    flight.throttle = damp(flight.throttle, 0, 1.4, dt);
    flight.speed = Math.max(0, flight.speed - 1.6 * dt);
  }
  return flight;
}

function touchdown(flight, surface, agl, sample) {
  const sink = flight.vs;
  const spec = flight.spec;
  const onWater = surface.kind === 'water';
  const onRunway = surface.kind === 'runway';
  const wheelsInWater = onWater && spec.gearType === 'wheels' && flight.gearDown;
  const tooHard = sink < -6.4;
  if (wheelsInWater || tooHard) {
    crash(flight, wheelsInWater ? 'Wheels into the lagoon' : 'Sink rate at touchdown');
    return;
  }
  const bankDeg = (flight.roll * RAD);
  const pitchDeg = (flight.pitch * RAD);
  const events = damageFromTouchdown({
    sinkRate: sink,
    bank: bankDeg,
    pitch: pitchDeg,
    onWater,
    onRunway,
    gearType: spec.gearType,
    gearDown: flight.gearDown,
    refits: flight.upgrades,
  });
  for (const event of events) addDamage(flight.damage, event.part, event.amount);
  flight.onGround = true;
  flight.pos.y = surface.height + (spec.gearType === 'floats' ? 1.1 : 0.75);
  flight.pitch = damp(flight.pitch, 0, 8, 0.1);
  flight.roll = damp(flight.roll, 0, 8, 0.1);
  flight.vs = 0;
  flight.touchdownInfo = {
    x: flight.pos.x, z: flight.pos.z, speed: flight.speed, sinkRate: sink,
    surface: surface.kind, field: surface.field, damage: events, crosswind: sample?.windSpeed ?? 0,
  };
  pushEvent(flight, {
    type: 'touchdown',
    ...flight.touchdownInfo,
  });
}

function crash(flight, reason) {
  flight.crashed = true;
  flight.speed = 0;
  flight.vs = 0;
  flight.onGround = true;
  pushEvent(flight, { type: 'crash', reason, x: flight.pos.x, z: flight.pos.z });
}

/** The warning lines the HUD shows and the sound module beeps. */
export function flightWarnings(flight) {
  const warnings = [];
  if (flight.crashed) warnings.push({ id: 'crash', text: 'Aircraft down', urgent: true });
  if (flight.stalled) warnings.push({ id: 'stall', text: 'STALL', urgent: true });
  const fuel = fuelTotal(flight);
  const imbalance = Math.abs(flight.fuelLeft - flight.fuelRight);
  if (imbalance > flight.tank * 0.12) warnings.push({ id: 'imbalance', text: 'Fuel imbalance, switch tanks', urgent: false });
  if (fuel < flight.tank * 0.5) warnings.push({ id: 'lowfuel', text: 'Low fuel, plan a divert', urgent: fuel < flight.tank * 0.28 });
  if (flight.engineHeat > 0.86) warnings.push({ id: 'heat', text: 'Engine hot', urgent: true });
  if (flight.speed > flight.spec.maxSpeed * 0.98) warnings.push({ id: 'overspeed', text: 'Overspeed', urgent: true });
  if (flight.spec.gearType !== 'floats' && !flight.gearDown && flight.agl < 90 && !flight.onGround && flight.speed < flight.stallSpeed * 1.7) {
    warnings.push({ id: 'gear', text: 'Gear up on approach', urgent: true });
  }
  if (flight.agl < 25 && !flight.onGround && flight.vs < -5) warnings.push({ id: 'sink', text: 'Sink rate', urgent: true });
  return warnings;
}

export function bingoFuel(flight, distanceMeters) {
  const seconds = distanceMeters / Math.max(20, flight.spec.cruise);
  const burnPerSecond = flight.spec.burn * 0.32 * 0.78;
  return burnPerSecond * seconds * 1.25 + flight.tank * 0.25;
}

export function setTankSelector(flight, selector) {
  flight.tankSelector = selector;
  return flight.tankSelector;
}

export function cycleTankSelector(flight) {
  flight.tankSelector = flight.tankSelector === 'auto' ? 'left' : flight.tankSelector === 'left' ? 'right' : 'auto';
  return flight.tankSelector;
}

export function repairFlight(flight) {
  flight.damage = createDamage();
  flight.engineHeat = 0.2;
  flight.crashed = false;
}
