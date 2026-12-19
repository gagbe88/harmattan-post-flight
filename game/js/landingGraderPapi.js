// The landing side of the game: the four PAPI lights beside every runway, the three degree
// glideslope the cockpit bars show, and the graded touchdown that scores the point, the sink rate,
// the centreline and the speed. The debrief and the cockpit both read these numbers.

import { clamp } from './mathUtils.js';
import { runwayOffset, runwayFrame } from './lagoonTerrainAndAirfields.js';

export const GLIDESLOPE_DEGREES = 3;
const PAPI_ANGLES = [3.5, 3.17, 2.83, 2.5];

/** The four PAPI lights of a runway, with the colour each one shows from a point. */
export function papiLights(field, x, z, y) {
  const { right, threshold, dir } = runwayFrame(field);
  const lights = [];
  for (let i = 0; i < 4; i += 1) {
    const lateral = -18 - i * 7;
    const along = 28;
    const lx = threshold.x + dir.x * along + right.x * lateral;
    const lz = threshold.z + dir.z * along + right.z * lateral;
    const distance = Math.max(8, Math.hypot(x - lx, z - lz));
    const angle = (Math.atan2(y - field.elev, distance) * 180) / Math.PI;
    const white = angle > PAPI_ANGLES[i];
    lights.push({
      x: lx, z: lz, y: field.elev + 1.4, angle, color: white ? '#fffdf0' : '#ff4d3d',
      white, index: i,
    });
  }
  return lights;
}

/** How many PAPI lights read white and red from the current approach. */
export function papiReading(field, x, z, y) {
  const lights = papiLights(field, x, z, y);
  return { lights, white: lights.filter((light) => light.white).length, red: lights.filter((light) => !light.white).length };
}

export function papiSummary(field, x, z, y) {
  const { white, red } = papiReading(field, x, z, y);
  if (white === 4) return 'Four white, well above the path';
  if (white === 3) return 'Three white, a little high';
  if (white === 2) return 'Two white two red, on the path';
  if (white === 1) return 'One white, a little low';
  return 'Four red, below the path';
}

/** The glideslope error in metres and degrees for the cockpit bars. */
export function glideslopeDeviation(field, x, z, y) {
  const { along } = runwayOffset(field, x, z);
  const distance = Math.max(20, Math.abs(along));
  const ideal = field.elev + distance * Math.tan((GLIDESLOPE_DEGREES * Math.PI) / 180);
  const error = y - ideal;
  const errorDegrees = (Math.atan2(error, distance) * 180) / Math.PI;
  return {
    distance, ideal, error, errorDegrees,
    onPath: Math.abs(errorDegrees) < 0.35,
    high: errorDegrees >= 0.35,
    low: errorDegrees <= -0.35,
  };
}

function scoreBand(value, idealLow, idealHigh, falloff) {
  if (value >= idealLow && value <= idealHigh) return 1;
  const distance = value < idealLow ? idealLow - value : value - idealHigh;
  return clamp(1 - distance / falloff, 0, 1);
}

/**
 * Grade a touchdown. `along` is metres past the threshold, `lateral` metres off the centreline,
 * `sinkRate` the vertical speed at contact and `speed` the ground speed. Returns a score out of
 * 100, a letter grade and the four component scores the debrief shows.
 */
export function gradeLanding({ field, x, z, sinkRate, speed, spec, crosswind = 0, onRunway = true }) {
  const { along, lateral } = runwayOffset(field, x, z);
  const approachSpeed = spec?.approach ?? 28;
  const sink = Math.abs(sinkRate);
  const centre = Math.abs(lateral);
  const touchdownScore = along < 0 ? 0 : 25 * scoreBand(along, 110, 430, 420);
  const sinkScore = 25 * clamp(1 - Math.max(0, sink - 1.1) / 3.4, 0, 1);
  const centreScore = 25 * clamp(1 - Math.max(0, centre - 1.5) / 17, 0, 1);
  const speedRatio = speed / Math.max(1, approachSpeed);
  const speedScore = 25 * clamp(1 - Math.abs(speedRatio - 1.02) / 0.42, 0, 1);
  let total = touchdownScore + sinkScore + centreScore + speedScore;
  if (!onRunway) total *= 0.55;
  if (along < 0) total *= 0.4;
  const score = Math.round(clamp(total, 0, 100));
  const grade = score >= 92 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 48 ? 'C' : 'D';
  const notes = [];
  if (along < 0) notes.push('Touched down before the threshold');
  else if (along < 110) notes.push('Very short, you clipped the numbers');
  else if (along > 520) notes.push('Long touchdown, little runway left');
  if (sink > 3) notes.push(`Firm arrival at ${sink.toFixed(1)} metres per second`);
  if (centre > 8) notes.push(`${centre.toFixed(0)} metres off the centreline`);
  if (speedRatio > 1.2) notes.push('Fast over the fence, float in the flare');
  if (speedRatio < 0.85) notes.push('Slow over the fence, close to the stall');
  if (crosswind > 5) notes.push(`Crosswind ${crosswind.toFixed(0)} knots held on the rudder`);
  if (notes.length === 0) notes.push('On the numbers, on the centreline, smooth');
  return {
    score, grade, along, lateral, sinkRate, speed, crosswind, onRunway,
    components: [
      { id: 'touchdown', label: 'Touchdown point', value: Math.round(touchdownScore), max: 25, detail: `${Math.max(0, along).toFixed(0)} m past the threshold` },
      { id: 'sink', label: 'Sink rate', value: Math.round(sinkScore), max: 25, detail: `${sink.toFixed(1)} m/s at contact` },
      { id: 'centreline', label: 'Centreline', value: Math.round(centreScore), max: 25, detail: `${centre.toFixed(1)} m off centre` },
      { id: 'speed', label: 'Approach speed', value: Math.round(speedScore), max: 25, detail: `${Math.round(speed * 1.94384)} kt over the fence` },
    ],
    notes,
  };
}

export function gradeColor(grade) {
  if (grade === 'S') return '#0f9f9a';
  if (grade === 'A') return '#2f9e6b';
  if (grade === 'B') return '#e6b03c';
  if (grade === 'C') return '#ef8b3a';
  return '#e0503c';
}

export function landingScoreTotal(debrief) {
  return debrief?.landing?.score ?? 0;
}
