// The cream HUD: altitude, speed and heading in large type, vertical speed, throttle, flaps, gear,
// fuel in two tanks, the wind arrow, the distance and bearing to the next ring or runway, the score
// and sortie timer, the objectives, the weather minimap, the six part damage panel, the rival bar
// and the warning banners. The cockpit view gets a compact version that leaves the windscreen clear.

import { clamp, formatTime, metersToFeet, mpsToKnots, wrapDegrees } from './mathUtils.js';
import { DAMAGE_PARTS, damageColor, damageTotal } from './damage6PartsAndRepairs.js';
import { fuelTotal, flightWarnings } from './flightModelStallAndWind.js';
import { drawWeatherMap } from './weather3Fronts.js';
import { targetBearing } from './sorties12Campaign.js';
import { papiSummary } from './landingGraderPapi.js';
import { nearestAirfield, runwayFrame, runwayOffset } from './lagoonTerrainAndAirfields.js';

const CREAM = 'rgba(255, 246, 226, 0.94)';
const DEEP = '#0d3b45';
const TEAL = '#0f9f9a';
const CORAL = '#e2603f';
const AMBER = '#e29a1e';

function panel(ctx, x, y, w, h, alpha = 0.94) {
  ctx.save();
  ctx.shadowColor = 'rgba(8, 52, 60, 0.25)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = alpha === 0.94 ? CREAM : `rgba(255, 246, 226, ${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, x, y, value, size = 12, color = DEEP, weight = 700, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
  ctx.textAlign = 'left';
}

function readout(ctx, x, y, label, value, unit, valueSize = 34) {
  text(ctx, x, y, label, 9, 'rgba(13, 59, 69, 0.6)', 800);
  text(ctx, x, y + valueSize - 4, value, valueSize, DEEP, 800);
  text(ctx, x + ctx.measureText(value).width + 4, y + valueSize - 6, unit, 10, 'rgba(13, 59, 69, 0.62)', 700);
}

function liveScore(mission) {
  const done = mission.objectives.filter((objective) => objective.done).reduce((sum, objective) => sum + objective.points, 0);
  return done + mission.ringsPassed * 40;
}

function drawMainReadouts(ctx, x, y, flight) {
  const w = 340;
  panel(ctx, x, y, w, 122);
  readout(ctx, x + 18, y + 22, 'ALTITUDE', `${Math.round(metersToFeet(flight.pos.y) / 10) * 10}`, 'ft', 32);
  readout(ctx, x + 128, y + 22, 'SPEED', `${Math.round(mpsToKnots(flight.displaySpeed ?? flight.speed))}`, 'kt', 32);
  readout(ctx, x + 238, y + 22, 'HEADING', `${Math.round(wrapDegrees(flight.heading)).toString().padStart(3, '0')}`, '°', 32);
  text(ctx, x + 18, y + 88, `VS ${Math.round(flight.vs * 196.85)} fpm`, 10, 'rgba(13, 59, 69, 0.75)', 700);
  text(ctx, x + 128, y + 88, `THR ${Math.round(flight.throttle * 100)}%`, 10, 'rgba(13, 59, 69, 0.75)', 700);
  text(ctx, x + 218, y + 88, `FLAP ${flight.flaps}`, 10, 'rgba(13, 59, 69, 0.75)', 700);
  const gearLabel = flight.spec.gearType === 'floats' ? 'FLOATS' : `GEAR ${flight.gearDown ? 'DOWN' : 'UP'}`;
  const gearTone = flight.spec.gearType === 'floats' || flight.gearDown ? TEAL : CORAL;
  text(ctx, x + 288, y + 88, gearLabel, 9, gearTone, 800);
  text(ctx, x + 18, y + 108, `AGL ${Math.round(flight.agl * 3.28)} ft   ${flight.stalled ? 'STALL' : 'CLEAN'}`, 9, flight.stalled ? CORAL : 'rgba(13, 59, 69, 0.55)', 700);
}

function drawSortieStrip(ctx, width, x, y, mission, flight) {
  const w = width - x - 356;
  panel(ctx, x, y, w, 82);
  text(ctx, x + 14, y + 22, mission.sortie.title.toUpperCase(), 13, DEEP, 800);
  text(ctx, x + 14, y + 42, `SORTIE ${mission.sortie.code}   ${mission.sortie.difficulty.toUpperCase()}`, 9, 'rgba(13, 59, 69, 0.6)', 700);
  const score = liveScore(mission);
  text(ctx, x + w - 14, y + 24, `SCORE ${score}`, 17, CORAL, 800, 'right');
  text(ctx, x + w - 14, y + 44, `TIME ${formatTime(mission.elapsed)} / ${formatTime(mission.timeLimit)}`, 10, 'rgba(13, 59, 69, 0.7)', 700, 'right');
  const remaining = clamp(1 - mission.elapsed / mission.timeLimit, 0, 1);
  ctx.fillStyle = 'rgba(13, 59, 69, 0.12)';
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 54, w - 28, 7, 4);
  ctx.fill();
  ctx.fillStyle = remaining < 0.2 ? CORAL : TEAL;
  ctx.beginPath();
  ctx.roundRect(x + 14, y + 54, Math.max(2, (w - 28) * remaining), 7, 4);
  ctx.fill();
  const rival = mission.rival;
  if (rival?.active) {
    const playerProgress = mission.rings.length > 0 ? mission.ringsPassed / mission.rings.length : 0;
    text(ctx, x + 14, y + 75, `RIVAL ${rival.name.toUpperCase()} ${Math.round(rival.progress * 100)}%`, 8, 'rgba(13, 59, 69, 0.65)', 800);
    ctx.fillStyle = 'rgba(13, 59, 69, 0.12)';
    ctx.beginPath();
    ctx.roundRect(x + w - 150, y + 68, 136, 6, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(226, 96, 63, 0.75)';
    ctx.beginPath();
    ctx.roundRect(x + w - 150, y + 68, 136 * rival.progress, 6, 3);
    ctx.fill();
    ctx.fillStyle = TEAL;
    ctx.beginPath();
    ctx.roundRect(x + w - 150, y + 68, 136 * playerProgress, 3, 2);
    ctx.fill();
  }
}

function drawObjectives(ctx, width, x, y, mission) {
  const w = 330;
  const h = 44 + mission.objectives.length * 26;
  panel(ctx, x, y, w, h);
  text(ctx, x + 14, y + 24, 'SORTIE OBJECTIVES', 10, 'rgba(13, 59, 69, 0.6)', 800);
  mission.objectives.forEach((objective, index) => {
    const oy = y + 46 + index * 26;
    ctx.fillStyle = objective.done ? TEAL : 'rgba(13, 59, 69, 0.14)';
    ctx.beginPath();
    ctx.arc(x + 20, oy - 4, 7, 0, Math.PI * 2);
    ctx.fill();
    if (objective.done) {
      text(ctx, x + 20, oy - 1, '✓', 9, '#fff8e8', 800, 'center');
    }
    text(ctx, x + 34, oy, objective.label, 10, objective.done ? 'rgba(13, 59, 69, 0.6)' : DEEP, 600);
    if (objective.total) {
      text(ctx, x + w - 14, oy, `${objective.progress ?? 0}/${objective.total}`, 9, 'rgba(13, 59, 69, 0.6)', 700, 'right');
    }
  });
  return h;
}

function drawMinimap(ctx, x, y, w, h, mission, flight, weather) {
  panel(ctx, x, y, w, h, 0.96);
  text(ctx, x + 12, y + 20, 'LAGOON MAP', 10, 'rgba(13, 59, 69, 0.6)', 800);
  const target = targetBearing(mission, flight);
  const radar = (flight.upgrades.radar ?? 0) > 0;
  const visibleWeather = radar ? weather : { ...weather, fronts: weather.fronts.filter((front) => Math.hypot(front.x - flight.pos.x, front.z - flight.pos.z) < 3000) };
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 10, y + 28, w - 20, h - 38, 8);
  ctx.clip();
  drawWeatherMap(ctx, x + 10, y + 28, w - 20, h - 38, visibleWeather, {
    aircraft: { x: flight.pos.x, z: flight.pos.z, heading: flight.heading },
    nextTarget: { x: target.x, z: target.z },
    dark: false,
    labels: true,
  });
  ctx.restore();
  text(ctx, x + 12, y + h - 8, `RINGS ${mission.ringsPassed}/${mission.rings.length}`, 9, DEEP, 800);
  text(ctx, x + w - 12, y + h - 8, `${target.label}`, 8, 'rgba(13, 59, 69, 0.7)', 700, 'right');
}

function drawFuelAndWind(ctx, x, y, w, h, flight, sample) {
  panel(ctx, x, y, w, h);
  text(ctx, x + 14, y + 22, 'FUEL AND WIND', 10, 'rgba(13, 59, 69, 0.6)', 800);
  const tankMax = flight.tank;
  const bars = [
    { label: 'L', value: flight.fuelLeft, color: CORAL },
    { label: 'R', value: flight.fuelRight, color: TEAL },
  ];
  bars.forEach((bar, index) => {
    const bx = x + 14 + index * 98;
    text(ctx, bx, y + 44, `${bar.label} ${Math.round(bar.value)} L`, 9, DEEP, 800);
    ctx.fillStyle = 'rgba(13, 59, 69, 0.12)';
    ctx.beginPath();
    ctx.roundRect(bx, y + 50, 84, 10, 5);
    ctx.fill();
    ctx.fillStyle = bar.value < tankMax * 0.2 ? CORAL : bar.color;
    ctx.beginPath();
    ctx.roundRect(bx, y + 50, Math.max(2, 84 * clamp(bar.value / tankMax, 0, 1)), 10, 5);
    ctx.fill();
  });
  const total = fuelTotal(flight);
  text(ctx, x + 14, y + 78, `TOTAL ${Math.round(total)} L   ${flight.tankSelector.toUpperCase()} TANK`, 9, 'rgba(13, 59, 69, 0.7)', 700);
  const imbalance = Math.abs(flight.fuelLeft - flight.fuelRight);
  if (imbalance > flight.tank * 0.12) text(ctx, x + 14, y + 94, 'IMBALANCE, PRESS X', 9, CORAL, 800);

  const cx = x + w - 52;
  const cy = y + h - 42;
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 25, 0, Math.PI * 2);
  ctx.stroke();
  const windFrom = sample?.windFrom ?? 0;
  const relative = ((windFrom - flight.heading) * Math.PI) / 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(relative);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(0, -16);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(-5, -12);
  ctx.lineTo(5, -12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, cx, cy + 38, `${Math.round((sample?.windSpeed ?? 0) * 1.94384)} kt`, 9, DEEP, 800, 'center');
}

function drawDamage(ctx, x, y, w, h, flight) {
  panel(ctx, x, y, w, h);
  text(ctx, x + 14, y + 22, 'SIX PART DAMAGE', 10, 'rgba(13, 59, 69, 0.6)', 800);
  text(ctx, x + w - 14, y + 22, `${Math.round(damageTotal(flight.damage) * 100)}%`, 10, damageColor(damageTotal(flight.damage)), 800, 'right');
  DAMAGE_PARTS.forEach((part, index) => {
    const rowY = y + 42 + index * 25;
    const severity = flight.damage[part.id] ?? 0;
    text(ctx, x + 14, rowY, part.short, 9, DEEP, 800);
    ctx.fillStyle = 'rgba(13, 59, 69, 0.1)';
    ctx.beginPath();
    ctx.roundRect(x + 72, rowY - 8, 150, 8, 4);
    ctx.fill();
    ctx.fillStyle = damageColor(severity);
    ctx.beginPath();
    ctx.roundRect(x + 72, rowY - 8, Math.max(2, 150 * clamp(severity, 0, 1)), 8, 4);
    ctx.fill();
    text(ctx, x + w - 14, rowY, `${Math.round(severity * 100)}%`, 9, severity > 0.02 ? damageColor(severity) : 'rgba(13, 59, 69, 0.5)', 800, 'right');
  });
  const gearLabel = flight.spec.gearType === 'floats' ? 'FLOATS FIXED' : flight.spec.gearType === 'amphibian' ? `AMPHIB ${flight.gearDown ? 'DOWN' : 'UP'}` : `GEAR ${flight.gearDown ? 'DOWN' : 'UP'}`;
  text(ctx, x + 14, y + h - 12, `${gearLabel}   BRAKES ${Math.round((flight.brakes ?? 0) * 100)}%`, 9, 'rgba(13, 59, 69, 0.65)', 700);
}

function drawTargetCue(ctx, width, y, mission, flight) {
  const target = targetBearing(mission, flight);
  const relative = ((target.bearing - flight.heading + 540) % 360) - 180;
  const cx = width / 2;
  panel(ctx, cx - 132, y, 264, 58, 0.9);
  text(ctx, cx - 120, y + 20, target.label.toUpperCase(), 10, 'rgba(13, 59, 69, 0.65)', 800);
  text(ctx, cx - 120, y + 44, `${target.distance < 1000 ? `${Math.round(target.distance)} m` : `${(target.distance / 1000).toFixed(1)} km`}`, 20, DEEP, 800);
  text(ctx, cx + 4, y + 44, `BRG ${Math.round(target.bearing).toString().padStart(3, '0')}°`, 13, CORAL, 800);
  ctx.save();
  ctx.translate(cx + 100, y + 34);
  ctx.rotate((relative * Math.PI) / 180);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 3);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWarnings(ctx, width, height, flight, mission, startY = 156) {
  const warnings = flightWarnings(flight);
  let y = startY;
  for (const warning of warnings.slice(0, 3)) {
    const w = 250;
    ctx.save();
    ctx.fillStyle = warning.urgent ? 'rgba(226, 96, 63, 0.94)' : 'rgba(246, 166, 35, 0.94)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y, w, 26, 7);
    ctx.fill();
    text(ctx, width / 2, y + 18, warning.text.toUpperCase(), 11, '#fff8e8', 800, 'center');
    ctx.restore();
    y += 32;
  }
  if (mission.banner && mission.banner.until > mission.elapsed) {
    const w = 320;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 159, 154, 0.94)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 224, w, 32, 8);
    ctx.fill();
    text(ctx, width / 2, 245, mission.banner.text.toUpperCase(), 12, '#fff8e8', 800, 'center');
    ctx.restore();
  }
}

function drawFieldStrip(ctx, width, height, flight, mission) {
  const field = mission?.landingField ?? nearestAirfield(flight.pos.x, flight.pos.z).field;
  const threshold = runwayFrame(field).threshold;
  const distance = Math.hypot(threshold.x - flight.pos.x, threshold.z - flight.pos.z);
  const papi = papiSummary(field, flight.pos.x, flight.pos.z, flight.pos.y);
  const x = width / 2 - 180;
  text(ctx, x, height, `${field.id} ${field.name}  ${(distance / 1000).toFixed(1)} km  RWY ${field.heading.toString().padStart(3, '0')}  ${papi}`, 9, 'rgba(255, 250, 236, 0.95)', 800, 'center');
}

export function drawHud(ctx, width, height, scene) {
  const { flight, mission, weatherSample, view } = scene;
  if (!flight || !mission) return;
  if (view === 'cockpit') {
    drawMainReadouts(ctx, width / 2 - 170, 12, flight);
    drawFuelAndWind(ctx, 20, 146, 208, 126, flight, weatherSample);
    drawDamage(ctx, 20, 286, 208, 214, flight);
    drawTargetCue(ctx, width, 150, mission, flight);
    drawWarnings(ctx, width, height, flight, mission, 224);
    drawFieldStrip(ctx, width, height - 246, flight, mission);
    return;
  }
  drawMainReadouts(ctx, 20, 18, flight);
  drawSortieStrip(ctx, width, 376, 18, mission, flight);
  drawObjectives(ctx, width, width - 346, 18, mission);
  drawMinimap(ctx, 20, height - 210, 204, 194, mission, flight, scene.weather);
  drawFuelAndWind(ctx, 238, height - 166, 520, 150, flight, weatherSample);
  drawDamage(ctx, width - 336, height - 232, 316, 216, flight);
  drawTargetCue(ctx, width, 110, mission, flight);
  drawWarnings(ctx, width, height, flight, mission, 176);
  drawFieldStrip(ctx, width, height - 254, flight, mission);
  text(ctx, 20, height - 222, `VIEW ${view.toUpperCase()}  C TO CYCLE   M MUTE   H HELP   P PAUSE`, 8, 'rgba(255, 250, 236, 0.92)', 800);
}
