// Six parts that can be damaged (engine, propeller, left wing, right wing, tail, floats or gear),
// what each one does to the handling, what a repair costs, and the damage a hard touchdown or a
// prop strike adds. The HUD damage panel and the debrief repair bill both read this module.

import { clamp, lerp } from './mathUtils.js';

export const DAMAGE_PARTS = [
  { id: 'engine', label: 'Engine', short: 'ENG', repair: 460, effect: 'Lost thrust and extra heat' },
  { id: 'prop', label: 'Propeller', short: 'PROP', repair: 280, effect: 'Less thrust and heavy vibration' },
  { id: 'leftWing', label: 'Left wing', short: 'L WING', repair: 390, effect: 'Rolls left, less lift' },
  { id: 'rightWing', label: 'Right wing', short: 'R WING', repair: 390, effect: 'Rolls right, less lift' },
  { id: 'tail', label: 'Tail', short: 'TAIL', repair: 320, effect: 'Soft pitch and yaw response' },
  { id: 'gear', label: 'Floats and gear', short: 'GEAR', repair: 350, effect: 'Extra drag and rough ground' },
];

export function createDamage() {
  return { engine: 0, prop: 0, leftWing: 0, rightWing: 0, tail: 0, gear: 0 };
}

export function cloneDamage(damage) {
  return { ...createDamage(), ...damage };
}

export function addDamage(damage, part, amount) {
  if (!(part in damage)) return 0;
  const before = damage[part];
  damage[part] = clamp(damage[part] + amount, 0, 1);
  return damage[part] - before;
}

/** The handling multipliers the flight model applies: one for each of the six parts. */
export function handlingEffects(damage, refits = {}) {
  const guard = (id, key) => 1 - (damage[id] ?? 0) * (1 - Math.min(0.75, refits[key] ?? 0));
  return {
    thrust: guard('engine', 'engineProtection') * guard('prop', 'propProtection'),
    propVibration: damage.prop ?? 0,
    rollBias: ((damage.rightWing ?? 0) - (damage.leftWing ?? 0)) * 0.38,
    lift: 1 - ((damage.leftWing ?? 0) + (damage.rightWing ?? 0)) * 0.16,
    pitchAuthority: 1 - (damage.tail ?? 0) * 0.45 + (refits.tailAuthority ?? 0),
    yawAuthority: 1 - (damage.tail ?? 0) * 0.4,
    drag: 1 + (damage.gear ?? 0) * 0.22 + ((damage.leftWing ?? 0) + (damage.rightWing ?? 0)) * 0.12,
    gearRisk: 1 - Math.min(0.7, refits.gearProtection ?? 0),
    stallPenalty: ((damage.leftWing ?? 0) + (damage.rightWing ?? 0)) * 0.09 + (damage.tail ?? 0) * 0.04,
  };
}

export function damageTotal(damage) {
  return DAMAGE_PARTS.reduce((sum, part) => sum + (damage[part.id] ?? 0), 0) / DAMAGE_PARTS.length;
}

export function worstDamage(damage) {
  let worst = DAMAGE_PARTS[0];
  for (const part of DAMAGE_PARTS) {
    if ((damage[part.id] ?? 0) > (damage[worst.id] ?? 0)) worst = part;
  }
  return { part: worst, severity: damage[worst.id] ?? 0 };
}

export function repairBill(damage) {
  return Math.round(DAMAGE_PARTS.reduce((sum, part) => sum + (damage[part.id] ?? 0) * part.repair, 0));
}

export function repairLineItems(damage) {
  return DAMAGE_PARTS
    .filter((part) => (damage[part.id] ?? 0) > 0.01)
    .map((part) => ({
      id: part.id,
      label: part.label,
      severity: damage[part.id],
      cost: Math.round(damage[part.id] * part.repair),
    }));
}

export function repairAll(damage) {
  for (const part of DAMAGE_PARTS) damage[part.id] = 0;
}

/** Damage added by a touchdown: hard sink hurts the gear, a wing low hurts that wing, a tail strike the tail. */
export function damageFromTouchdown({ sinkRate, bank, pitch, onWater, onRunway, gearType, gearDown, refits = {} }) {
  const events = [];
  const sink = Math.abs(sinkRate);
  const gearFactor = 1 - Math.min(0.75, refits.gearProtection ?? 0);
  const wingFactor = 1 - Math.min(0.75, refits.wingProtection ?? 0);
  if (sink > 2.2) events.push({ part: 'gear', amount: clamp((sink - 2.2) * 0.12, 0.04, 0.75) * gearFactor, reason: `Hard touchdown at ${sink.toFixed(1)} m/s` });
  if (Math.abs(bank) > 8) {
    events.push({ part: bank < 0 ? 'leftWing' : 'rightWing', amount: clamp((Math.abs(bank) - 8) * 0.018, 0.03, 0.6) * wingFactor, reason: 'Wing low at touchdown' });
  }
  if (pitch > 13) events.push({ part: 'tail', amount: clamp((pitch - 13) * 0.02, 0.03, 0.5), reason: 'Tail strike on the runway' });
  if (onWater && (gearType === 'wheels' || gearDown)) events.push({ part: 'gear', amount: 0.5 * gearFactor, reason: 'Wheels into the lagoon' });
  if (!onRunway && onWater && gearType !== 'floats' && gearType !== 'amphibian') events.push({ part: 'prop', amount: 0.35, reason: 'Propeller spray strike' });
  return events;
}

/** Wear that builds up while flying: overheat cooks the engine, rough air works the wings and tail. */
export function wearInFlight(damage, dt, { engineHeat, turbulence, speed, maxSpeed, refits = {} }) {
  const wingFactor = 1 - Math.min(0.75, refits.wingProtection ?? 0);
  if (engineHeat > 0.86) addDamage(damage, 'engine', (engineHeat - 0.86) * dt * 0.22);
  if (turbulence > 0.35) {
    addDamage(damage, 'leftWing', turbulence * dt * 0.012 * wingFactor);
    addDamage(damage, 'rightWing', turbulence * dt * 0.012 * wingFactor);
    addDamage(damage, 'tail', turbulence * dt * 0.006);
  }
  if (speed > maxSpeed * 0.98) addDamage(damage, 'leftWing', dt * 0.01 * wingFactor);
}

export function damageSummaryLine(damage) {
  const { part, severity } = worstDamage(damage);
  if (severity < 0.05) return 'All six parts clean';
  return `${part.label} at ${Math.round(severity * 100)} percent, ${part.effect.toLowerCase()}`;
}

export function damageColor(severity) {
  if (severity < 0.05) return '#2f9e6b';
  if (severity < 0.3) return '#e6b03c';
  if (severity < 0.6) return '#ef8b3a';
  return '#e0503c';
}

export function damageBarWidth(severity) {
  return Math.round(lerp(4, 100, clamp(severity, 0, 1)));
}
