// The rival courier. On the race sortie, and on a few others, a second post plane flies the same
// route at its own pace. The HUD shows both progress bars and the debrief says who arrived first.

import { clamp } from './mathUtils.js';
import { makeRandom } from './seededRandom.js';

export const RIVAL_NAMES = ['Osei Bannerman', 'Nadia Kwarteng', 'Tunde Achebe', 'Mariam Sowe'];

export function createRival({ seed = 10, routeLength = 9000, speed = 44, name = null, active = true, handicap = 1 } = {}) {
  const random = makeRandom(seed);
  const rival = {
    active,
    name: name ?? random.pick(RIVAL_NAMES),
    speed: speed * (0.94 + random() * 0.12) * handicap,
    routeLength: Math.max(500, routeLength),
    progress: 0,
    covered: 0,
    time: 0,
    finished: false,
    finishTime: null,
    surge: random() * 6.28,
    aircraftId: 'courier',
    blurb: 'Flies the same route with the market sacks, and does not wait.',
  };
  return rival;
}

export function updateRival(rival, dt) {
  if (!rival.active || rival.finished) return;
  rival.time += dt;
  const surge = 1 + Math.sin(rival.time * 0.6 + rival.surge) * 0.09;
  rival.covered += rival.speed * surge * dt;
  rival.progress = clamp(rival.covered / rival.routeLength, 0, 1);
  if (rival.progress >= 1) {
    rival.finished = true;
    rival.finishTime = rival.time;
  }
}

export function rivalFinished(rival) {
  return rival.finished;
}

export function rivalResult(rival, playerTime, playerFinished) {
  if (!rival.active) return null;
  const rivalTime = rival.finishTime ?? rival.time + (rival.routeLength - rival.covered) / rival.speed;
  const margin = rivalTime - playerTime;
  return {
    name: rival.name,
    rivalTime,
    playerTime,
    margin,
    winner: playerFinished && margin > 0 ? 'you' : 'rival',
    label: playerFinished && margin > 0
      ? `You beat ${rival.name} by ${Math.abs(margin).toFixed(1)} seconds`
      : `${rival.name} beat you by ${Math.abs(margin).toFixed(1)} seconds`,
  };
}

/** A point along the mission route at the rival's progress, for drawing the rival in the world. */
export function rivalPosition(rival, route) {
  if (route.length < 2) return null;
  const total = routeLengthOf(route);
  const wanted = rival.progress * total;
  let travelled = 0;
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i];
    const b = route[i + 1];
    const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (travelled + segment >= wanted) {
      const t = segment === 0 ? 0 : (wanted - travelled) / segment;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t + 2,
        z: a.z + (b.z - a.z) * t,
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
        pitch: Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)),
      };
    }
    travelled += segment;
  }
  return null;
}

export function routeLengthOf(route) {
  let total = 0;
  for (let i = 0; i < route.length - 1; i += 1) {
    total += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].y - route[i].y, route[i + 1].z - route[i].z);
  }
  return total;
}

export function rivalBarLabel(rival) {
  if (!rival.active) return 'No rival today';
  if (rival.finished) return `${rival.name} has landed`;
  return `${rival.name} at ${Math.round(rival.progress * 100)} percent`;
}
