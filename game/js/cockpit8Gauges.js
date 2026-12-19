// The lit cockpit: a cream dashboard with eight working gauges (airspeed, altitude, heading,
// vertical speed, attitude, fuel, engine heat and wind), the canopy frame, the glidepath and
// localizer bars, the PAPI reading and the landing checklist. Every needle is driven by the flight
// model, so the panel reads what the aircraft is doing.

import { clamp, lerp, metersToFeet, mpsToKnots, wrapDegrees } from './mathUtils.js';
import { glideslopeDeviation, papiSummary, papiReading } from './landingGraderPapi.js';
import { runwayOffset } from './lagoonTerrainAndAirfields.js';

const CREAM = '#fff4dd';
const DEEP = '#0d3b45';
const TEAL = '#0f9f9a';
const CORAL = '#e2603f';
const AMBER = '#e29a1e';

function gaugeFace(ctx, x, y, r) {
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
  body.addColorStop(0, '#fffdf4');
  body.addColorStop(0.75, '#fff3d6');
  body.addColorStop(1, '#efdcb6');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = DEEP;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r - 4, 0, Math.PI * 2);
  ctx.stroke();
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.5);
  glow.addColorStop(0, 'rgba(255, 236, 180, 0.28)');
  glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function ticks(ctx, x, y, r, count, from, to, color = DEEP) {
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const angle = lerp(from, to, t) - Math.PI / 2;
    const inner = r * (i % 2 === 0 ? 0.72 : 0.8);
    ctx.strokeStyle = color;
    ctx.lineWidth = i % 2 === 0 ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    ctx.lineTo(x + Math.cos(angle) * r * 0.9, y + Math.sin(angle) * r * 0.9);
    ctx.stroke();
  }
}

function needle(ctx, x, y, angle, length, color, width = 3, tail = 0.18) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-length * tail, -width);
  ctx.lineTo(length, 0);
  ctx.lineTo(-length * tail, width);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = DEEP;
  ctx.beginPath();
  ctx.arc(x, y, 3.4, 0, Math.PI * 2);
  ctx.fill();
}

function label(ctx, x, y, text, size = 10, color = DEEP, weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

function digital(ctx, x, y, text, color = DEEP, size = 14) {
  ctx.fillStyle = 'rgba(13, 59, 69, 0.08)';
  ctx.beginPath();
  ctx.roundRect(x - 30, y - 12, 60, 19, 4);
  ctx.fill();
  label(ctx, x, y + 2, text, size, color, 800);
}

function airspeedGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  const max = Math.round(mpsToKnots(flight.spec.maxSpeed) / 10) * 10;
  const knots = mpsToKnots(flight.displaySpeed ?? flight.speed);
  ticks(ctx, x, y, r, 10, -Math.PI * 0.75, Math.PI * 0.75);
  for (let i = 0; i <= 4; i += 1) {
    const angle = -Math.PI * 0.75 + (i / 4) * Math.PI * 1.5;
    label(ctx, x + Math.cos(angle - Math.PI / 2) * r * 0.6, y + Math.sin(angle - Math.PI / 2) * r * 0.6 + 3, `${Math.round((max * i) / 4)}`, 8, DEEP, 600);
  }
  const angle = lerp(-Math.PI * 0.75, Math.PI * 0.75, clamp(knots / max, 0, 1));
  needle(ctx, x, y, angle, r * 0.78, CORAL);
  label(ctx, x, y - r - 7, 'AIRSPEED kt', 10);
  digital(ctx, x, y + r + 13, `${Math.round(knots)}`);
}

function altitudeGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  const feet = metersToFeet(flight.pos.y);
  ticks(ctx, x, y, r, 10, -Math.PI * 0.75, Math.PI * 0.75);
  for (let i = 0; i <= 5; i += 1) {
    const angle = -Math.PI * 0.75 + (i / 5) * Math.PI * 1.5;
    label(ctx, x + Math.cos(angle - Math.PI / 2) * r * 0.6, y + Math.sin(angle - Math.PI / 2) * r * 0.6 + 3, `${i}`, 8, DEEP, 600);
  }
  const angle = lerp(-Math.PI * 0.75, Math.PI * 0.75, (feet % 10000) / 10000);
  needle(ctx, x, y, angle, r * 0.5, DEEP, 2.4);
  needle(ctx, x, y, lerp(-Math.PI * 0.75, Math.PI * 0.75, (feet % 1000) / 1000), r * 0.78, CORAL, 2.6);
  label(ctx, x, y - r - 7, 'ALTITUDE ft', 10);
  digital(ctx, x, y + r + 13, `${Math.round(feet / 10) * 10}`);
}

function headingGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  const heading = wrapDegrees(flight.heading);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-heading * Math.PI) / 180);
  for (let i = 0; i < 36; i += 1) {
    const angle = (i / 36) * Math.PI * 2;
    ctx.strokeStyle = i % 9 === 0 ? DEEP : 'rgba(13, 59, 69, 0.5)';
    ctx.lineWidth = i % 9 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(angle) * r * 0.7, -Math.cos(angle) * r * 0.7);
    ctx.lineTo(Math.sin(angle) * r * 0.88, -Math.cos(angle) * r * 0.88);
    ctx.stroke();
  }
  const cardinals = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
  for (const [text, deg] of cardinals) {
    const angle = (deg * Math.PI) / 180;
    ctx.fillStyle = text === 'N' ? CORAL : DEEP;
    ctx.font = `800 ${Math.round(r * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(text, Math.sin(angle) * r * 0.5, -Math.cos(angle) * r * 0.5 + 5);
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.92);
  ctx.lineTo(x - 6, y - r * 0.72);
  ctx.lineTo(x + 6, y - r * 0.72);
  ctx.closePath();
  ctx.fill();
  label(ctx, x, y - r - 7, 'HEADING', 10);
  digital(ctx, x, y + r + 13, `${Math.round(heading).toString().padStart(3, '0')}`);
}

function verticalSpeedGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  const fpm = flight.vs * 196.85;
  ticks(ctx, x, y, r, 10, -Math.PI * 0.75, Math.PI * 0.75);
  label(ctx, x - r * 0.48, y - r * 0.45, 'UP', 7, TEAL, 700);
  label(ctx, x - r * 0.48, y + r * 0.55, 'DN', 7, CORAL, 700);
  const angle = lerp(-Math.PI * 0.75, Math.PI * 0.75, clamp((fpm + 2000) / 4000, 0, 1));
  needle(ctx, x, y, angle, r * 0.78, TEAL, 2.4);
  label(ctx, x, y - r - 7, 'VERT SPEED', 10);
  digital(ctx, x, y + r + 13, `${Math.round(fpm / 10) * 10}`);
}

function attitudeGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 6, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(flight.roll);
  const pitchOffset = clamp(flight.pitch * 140, -r * 1.6, r * 1.6);
  ctx.fillStyle = '#6ec9f0';
  ctx.fillRect(-r * 2, -r * 2 + pitchOffset, r * 4, r * 2);
  ctx.fillStyle = '#c98a4a';
  ctx.fillRect(-r * 2, pitchOffset, r * 4, r * 2);
  ctx.strokeStyle = '#fffdf2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.4, pitchOffset);
  ctx.lineTo(r * 1.4, pitchOffset);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1;
  for (let deg = -30; deg <= 30; deg += 10) {
    if (deg === 0) continue;
    const py = pitchOffset - (deg / 180) * Math.PI * r * 1.4;
    const half = deg % 20 === 0 ? r * 0.34 : r * 0.22;
    ctx.beginPath();
    ctx.moveTo(-half, py);
    ctx.lineTo(half, py);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.lineTo(-5, -r * 0.34);
  ctx.lineTo(5, -r * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.64, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
  label(ctx, x, y - r - 7, 'ATTITUDE', 10);
  digital(ctx, x, y + r + 13, `${Math.round(flight.pitch * 57.3)}°`);
}

function fuelGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  ticks(ctx, x, y, r, 8, -Math.PI * 0.75, Math.PI * 0.75);
  const leftAngle = lerp(-Math.PI * 0.75, Math.PI * 0.75, clamp(flight.fuelLeft / flight.tank, 0, 1));
  const rightAngle = lerp(-Math.PI * 0.75, Math.PI * 0.75, clamp(flight.fuelRight / flight.tank, 0, 1));
  needle(ctx, x, y, leftAngle, r * 0.72, CORAL, 2.2);
  needle(ctx, x, y, rightAngle, r * 0.58, TEAL, 2.2);
  label(ctx, x - r * 0.5, y + r * 0.3, 'L', 8, CORAL);
  label(ctx, x + r * 0.5, y + r * 0.3, 'R', 8, TEAL);
  label(ctx, x, y - r - 7, 'FUEL L R', 10);
  digital(ctx, x, y + r + 13, `${Math.round(flight.fuelLeft)} ${Math.round(flight.fuelRight)}`, flight.fuelLeft < flight.tank * 0.2 ? CORAL : DEEP, 11);
}

function heatGauge(ctx, x, y, r, flight) {
  gaugeFace(ctx, x, y, r);
  ctx.strokeStyle = 'rgba(226, 96, 63, 0.85)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.8, Math.PI * 0.1, Math.PI * 0.62);
  ctx.stroke();
  ticks(ctx, x, y, r, 8, -Math.PI * 0.75, Math.PI * 0.75);
  const temp = 18 + flight.engineHeat * 100;
  const angle = lerp(-Math.PI * 0.75, Math.PI * 0.75, clamp((temp - 20) / 100, 0, 1));
  needle(ctx, x, y, angle, r * 0.76, temp > 100 ? CORAL : AMBER, 2.6);
  label(ctx, x, y - r - 7, 'ENGINE °C', 10);
  digital(ctx, x, y + r + 13, `${Math.round(temp)}`, temp > 100 ? CORAL : DEEP);
}

function windGauge(ctx, x, y, r, flight, sample) {
  gaugeFace(ctx, x, y, r);
  const windSpeed = sample?.windSpeed ?? 0;
  const windFrom = sample?.windFrom ?? 0;
  const relative = ((windFrom - flight.heading) * Math.PI) / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(relative);
  ctx.strokeStyle = DEEP;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.5);
  ctx.lineTo(0, -r * 0.5);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.68);
  ctx.lineTo(-6, -r * 0.42);
  ctx.lineTo(6, -r * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, x, y + r * 0.62, `${Math.round(windSpeed * 1.94384)} kt`, 9, DEEP, 800);
  label(ctx, x, y - r - 7, 'WIND', 10);
  digital(ctx, x, y + r + 13, `${Math.round(windFrom).toString().padStart(3, '0')}°`);
}

export function drawCockpitFrame(ctx, width, height, flight, scene) {
  ctx.save();
  const glare = ctx.createLinearGradient(0, 0, 0, height * 0.7);
  glare.addColorStop(0, 'rgba(255, 255, 240, 0.12)');
  glare.addColorStop(0.55, 'rgba(255, 255, 240, 0.02)');
  glare.addColorStop(1, 'rgba(255, 255, 240, 0)');
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, width, height * 0.7);

  ctx.fillStyle = '#1c6570';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, 54);
  ctx.quadraticCurveTo(width * 0.5, 18, 0, 54);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 246, 220, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, 54);
  ctx.quadraticCurveTo(width * 0.5, 20, width, 54);
  ctx.lineTo(width, 60);
  ctx.quadraticCurveTo(width * 0.5, 26, 0, 60);
  ctx.closePath();
  ctx.fill();

  const pillar = (side) => {
    ctx.fillStyle = '#1c6570';
    ctx.beginPath();
    if (side === 0) {
      ctx.moveTo(0, 0);
      ctx.lineTo(112, 0);
      ctx.lineTo(168, height * 0.72);
      ctx.lineTo(0, height * 0.72);
    } else {
      ctx.moveTo(width, 0);
      ctx.lineTo(width - 112, 0);
      ctx.lineTo(width - 168, height * 0.72);
      ctx.lineTo(width, height * 0.72);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 246, 220, 0.35)';
    ctx.beginPath();
    if (side === 0) {
      ctx.moveTo(112, 0);
      ctx.lineTo(122, 0);
      ctx.lineTo(178, height * 0.72);
      ctx.lineTo(168, height * 0.72);
    } else {
      ctx.moveTo(width - 112, 0);
      ctx.lineTo(width - 122, 0);
      ctx.lineTo(width - 178, height * 0.72);
      ctx.lineTo(width - 168, height * 0.72);
    }
    ctx.closePath();
    ctx.fill();
  };
  pillar(0);
  pillar(1);

  const dashTop = height - 212;
  const dash = ctx.createLinearGradient(0, dashTop, 0, height);
  dash.addColorStop(0, '#fff8e8');
  dash.addColorStop(0.4, '#fff0d2');
  dash.addColorStop(1, '#e8cfa4');
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(0, dashTop + 26);
  ctx.quadraticCurveTo(width * 0.5, dashTop - 16, width, dashTop + 26);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashTop + 26);
  ctx.quadraticCurveTo(width * 0.5, dashTop - 16, width, dashTop + 26);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(226, 96, 63, 0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, dashTop + 34);
  ctx.quadraticCurveTo(width * 0.5, dashTop - 8, width, dashTop + 34);
  ctx.stroke();

  ctx.fillStyle = 'rgba(13, 59, 69, 0.55)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('HARMATTAN POST', width / 2 - 42, dashTop + 20);
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(13, 59, 69, 0.42)';
  ctx.fillText(`${flight.spec.name}  ${flight.spec.code}`, width / 2 - 54, dashTop + 34);
  ctx.restore();
}

export function drawEightGauges(ctx, width, height, flight, sample) {
  const spacing = 146;
  const radius = 52;
  const startX = width / 2 - (spacing * 7) / 2;
  const y = height - 100;
  const drawers = [
    (x, r) => airspeedGauge(ctx, x, y, r, flight),
    (x, r) => altitudeGauge(ctx, x, y, r, flight),
    (x, r) => headingGauge(ctx, x, y, r, flight),
    (x, r) => verticalSpeedGauge(ctx, x, y, r, flight),
    (x, r) => attitudeGauge(ctx, x, y, r, flight),
    (x, r) => fuelGauge(ctx, x, y, r, flight),
    (x, r) => heatGauge(ctx, x, y, r, flight),
    (x, r) => windGauge(ctx, x, y, r, flight, sample),
  ];
  for (let i = 0; i < drawers.length; i += 1) {
    drawers[i](startX + i * spacing, radius);
  }
}

export function cockpitChecklist(flight, field) {
  const items = [];
  items.push(flight.spec.gearType === 'floats' ? { label: 'Floats ready', done: true } : { label: 'Gear down', done: flight.gearDown });
  items.push({ label: 'Flaps set', done: flight.flaps >= 2 });
  const approach = flight.spec.approach;
  items.push({ label: 'Speed near approach', done: Math.abs(flight.speed - approach) < approach * 0.22 });
  if (field) {
    const papi = papiReading(field, flight.pos.x, flight.pos.z, flight.pos.y);
    items.push({ label: 'PAPI two white', done: papi.white === 2 });
    const { along } = runwayOffset(field, flight.pos.x, flight.pos.z);
    items.push({ label: 'Runway ahead', done: Math.abs(along) < 6000 });
  } else {
    items.push({ label: 'PAPI two white', done: false });
    items.push({ label: 'Runway ahead', done: false });
  }
  items.push({ label: 'Fuel above bingo', done: flight.fuelLeft + flight.fuelRight > flight.tank * 0.35 });
  return items;
}

export function drawChecklist(ctx, width, height, flight, field) {
  const x = width - 258;
  const y = 96;
  const w = 232;
  const h = 190;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 246, 226, 0.94)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.22)';
  ctx.stroke();
  ctx.fillStyle = DEEP;
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('APPROACH CHECKLIST', x + 14, y + 24);
  const items = cockpitChecklist(flight, field);
  items.forEach((item, index) => {
    const iy = y + 48 + index * 22;
    ctx.fillStyle = item.done ? TEAL : CORAL;
    ctx.beginPath();
    ctx.arc(x + 20, iy - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.done ? '✓' : '!', x + 20, iy - 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = DEEP;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(item.label, x + 34, iy);
  });
  if (field) {
    ctx.fillStyle = 'rgba(13, 59, 69, 0.65)';
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.fillText(papiSummary(field, flight.pos.x, flight.pos.z, flight.pos.y), x + 14, y + h - 10);
  }
  ctx.restore();
}

export function drawGlideslopeBars(ctx, width, height, flight, field) {
  if (!field) return;
  const { errorDegrees } = glideslopeDeviation(field, flight.pos.x, flight.pos.z, flight.pos.y);
  const { lateral } = runwayOffset(field, flight.pos.x, flight.pos.z);
  const x = 282;
  const y = 150;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 246, 226, 0.9)';
  ctx.beginPath();
  ctx.roundRect(x - 46, y - 24, 108, 186, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.2)';
  ctx.stroke();
  ctx.fillStyle = DEEP;
  ctx.font = '800 9px system-ui, sans-serif';
  ctx.fillText('GLIDE', x - 32, y - 8);
  ctx.fillText('LOC', x + 16, y - 8);
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 18, y + 6);
  ctx.lineTo(x - 18, y + 128);
  ctx.moveTo(x + 24, y + 66);
  ctx.lineTo(x + 56, y + 66);
  ctx.stroke();
  const glide = clamp(errorDegrees / 1.2, -1, 1);
  ctx.fillStyle = Math.abs(errorDegrees) < 0.35 ? TEAL : AMBER;
  ctx.beginPath();
  ctx.arc(x - 18, y + 66 - glide * 56, 8, 0, Math.PI * 2);
  ctx.fill();
  const loc = clamp(lateral / 40, -1, 1);
  ctx.beginPath();
  ctx.arc(x + 40 + loc * 16, y + 66, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(13, 59, 69, 0.35)';
  ctx.beginPath();
  ctx.moveTo(x - 30, y + 66);
  ctx.lineTo(x - 6, y + 66);
  ctx.moveTo(x - 18, y + 54);
  ctx.lineTo(x - 18, y + 78);
  ctx.stroke();
  ctx.fillStyle = DEEP;
  ctx.font = '600 8px system-ui, sans-serif';
  const precision = (flight.upgrades.glideslope ?? 0) > 0 ? 2 : 1;
  ctx.fillText(`${errorDegrees > 0 ? '+' : ''}${errorDegrees.toFixed(precision)}°`, x - 34, y + 150);
  ctx.fillText(`${lateral > 0 ? 'R' : 'L'} ${Math.abs(lateral).toFixed(0)} m`, x + 14, y + 150);
  if ((flight.upgrades.glideslope ?? 0) > 0) {
    ctx.fillStyle = TEAL;
    ctx.font = '800 7px system-ui, sans-serif';
    ctx.fillText('GS RX', x - 34, y + 162);
  }
  ctx.restore();
}

export function drawCockpit(ctx, width, height, flight, field, sample, scene) {
  drawCockpitFrame(ctx, width, height, flight, scene);
  drawGlideslopeBars(ctx, width, height, flight, field);
  drawChecklist(ctx, width, height, flight, field);
  drawEightGauges(ctx, width, height, flight, sample);
  if (scene?.warning) {
    ctx.save();
    ctx.fillStyle = 'rgba(226, 96, 63, 0.92)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - 120, 84, 240, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(scene.warning, width / 2, 105);
    ctx.textAlign = 'left';
    ctx.restore();
  }
}
