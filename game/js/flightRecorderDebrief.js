// The flight recorder: one sample every few tenths of a second of altitude, speed, heading, fuel and
// vertical speed, plus the events of the sortie. The debrief draws altitude and speed as two lines
// on one graph, with the events marked, so the pilot can see the approach that was flown.

import { clamp } from './mathUtils.js';
import { makeRandom } from './seededRandom.js';

export function createRecorder() {
  return { samples: [], events: [], lastSample: -1 };
}

export function recordSample(recorder, time, flight, extra = {}) {
  if (!recorder) return;
  if (time - recorder.lastSample < 0.4) return;
  recorder.lastSample = time;
  recorder.samples.push({
    t: time,
    alt: Math.max(0, flight.pos.y),
    speed: flight.speed,
    heading: flight.heading,
    vs: flight.vs,
    fuel: flight.fuelLeft + flight.fuelRight,
    throttle: flight.throttle,
    ...extra,
  });
  if (recorder.samples.length > 5000) recorder.samples.splice(0, 500);
}

export function recordEvent(recorder, time, label, kind = 'info') {
  if (!recorder) return;
  recorder.events.push({ t: time, label, kind });
}

export function recorderSummary(recorder) {
  const samples = recorder.samples;
  if (samples.length === 0) return { duration: 0, maxAltitude: 0, maxSpeed: 0, averageSpeed: 0 };
  let maxAltitude = 0;
  let maxSpeed = 0;
  let sum = 0;
  for (const sample of samples) {
    maxAltitude = Math.max(maxAltitude, sample.alt);
    maxSpeed = Math.max(maxSpeed, sample.speed);
    sum += sample.speed;
  }
  return {
    duration: samples[samples.length - 1].t,
    maxAltitude,
    maxSpeed,
    averageSpeed: sum / samples.length,
  };
}

/** A seeded recorder for the showcase debrief: a climb, a cruise, a descent and a landing. */
export function seededRecorder(seed = 7) {
  const random = makeRandom(seed);
  const recorder = createRecorder();
  const duration = 148;
  const cruise = 210 + random() * 40;
  for (let t = 0; t <= duration; t += 0.8) {
    const climb = clamp(t / 26, 0, 1);
    const descent = clamp((t - 108) / 34, 0, 1);
    const alt = Math.max(0, cruise * climb * (1 - descent) + Math.sin(t * 0.35) * 2.4);
    const speed = 27 + Math.sin(t * 0.22) * 3 + climb * 12 - descent * 8 + random() * 1.6;
    recorder.samples.push({
      t, alt, speed, heading: 262 + Math.sin(t * 0.05) * 8, vs: (alt - (recorder.samples[recorder.samples.length - 1]?.alt ?? alt)) / 0.8,
      fuel: 210 - t * 0.62, throttle: 0.5 + Math.sin(t * 0.1) * 0.16,
    });
  }
  recorder.lastSample = duration;
  recordEvent(recorder, 18, 'Ring 1', 'ring');
  recordEvent(recorder, 42, 'Ring 2', 'ring');
  recordEvent(recorder, 66, 'Ring 3', 'ring');
  recordEvent(recorder, 96, 'Airdrop', 'drop');
  recordEvent(recorder, 126, 'Final', 'land');
  return recorder;
}

function linePath(ctx, points) {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point[0], point[1]);
    else ctx.lineTo(point[0], point[1]);
  });
  ctx.stroke();
}

/**
 * Draw the recorder graph: altitude in amber and speed in coral on a cream panel, both scaled to
 * the run's own maximum, with the event ticks and a legend.
 */
export function drawRecorderGraph(ctx, x, y, w, h, recorder, options = {}) {
  const { title = 'Flight recorder', compact = false } = options;
  ctx.save();
  ctx.translate(x, y);
  const pad = compact ? 8 : 14;
  const header = compact ? 18 : 26;
  const plotX = pad + (compact ? 22 : 30);
  const plotY = header + pad;
  const plotW = w - plotX - pad - (compact ? 4 : 8);
  const plotH = h - plotY - pad - (compact ? 4 : 18);

  ctx.fillStyle = '#fff6e2';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 74, 84, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0d3b45';
  ctx.font = `700 ${compact ? 11 : 14}px system-ui, sans-serif`;
  ctx.fillText(title, pad, compact ? 14 : 19);
  if (!compact) {
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = '#2a6b72';
    ctx.fillText('ALTITUDE ft', w - 160, 19);
    ctx.fillStyle = '#e2603f';
    ctx.fillText('SPEED kt', w - 74, 19);
  }

  const samples = recorder.samples;
  const maxAlt = Math.max(60, ...samples.map((sample) => sample.alt));
  const maxSpeed = Math.max(20, ...samples.map((sample) => sample.speed));
  const maxT = Math.max(1, samples[samples.length - 1]?.t ?? 1);

  ctx.strokeStyle = 'rgba(15, 74, 84, 0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const gy = plotY + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }
  for (let i = 0; i <= 6; i += 1) {
    const gx = plotX + (plotW * i) / 6;
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotY + plotH);
    ctx.stroke();
  }

  ctx.font = `600 ${compact ? 7 : 9}px system-ui, sans-serif`;
  ctx.fillStyle = '#2a6b72';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i += 1) {
    const gy = plotY + (plotH * i) / 4;
    const value = maxAlt * (1 - i / 4);
    ctx.fillText(`${Math.round(value * 3.28)}`, plotX - 4, gy + 3);
  }
  ctx.textAlign = 'left';

  const altPoints = samples.map((sample) => [plotX + (sample.t / maxT) * plotW, plotY + plotH - (sample.alt / maxAlt) * plotH]);
  const speedPoints = samples.map((sample) => [plotX + (sample.t / maxT) * plotW, plotY + plotH - (sample.speed / maxSpeed) * plotH]);

  ctx.save();
  ctx.beginPath();
  ctx.rect(plotX, plotY, plotW, plotH);
  ctx.clip();

  const area = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
  area.addColorStop(0, 'rgba(246, 166, 35, 0.32)');
  area.addColorStop(1, 'rgba(246, 166, 35, 0.02)');
  ctx.beginPath();
  ctx.moveTo(altPoints[0]?.[0] ?? plotX, plotY + plotH);
  altPoints.forEach((point) => ctx.lineTo(point[0], point[1]));
  ctx.lineTo(altPoints[altPoints.length - 1]?.[0] ?? plotX + plotW, plotY + plotH);
  ctx.closePath();
  ctx.fillStyle = area;
  ctx.fill();

  ctx.strokeStyle = '#e29a1e';
  ctx.lineWidth = compact ? 1.6 : 2.4;
  linePath(ctx, altPoints);
  ctx.strokeStyle = '#e2603f';
  ctx.lineWidth = compact ? 1.3 : 2;
  linePath(ctx, speedPoints);

  for (const event of recorder.events) {
    const ex = plotX + (event.t / maxT) * plotW;
    ctx.strokeStyle = event.kind === 'land' ? '#0f9f9a' : event.kind === 'drop' ? '#e2603f' : 'rgba(15, 74, 84, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ex, plotY);
    ctx.lineTo(ex, plotY + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!compact) {
      ctx.save();
      ctx.translate(ex + 3, plotY + 10);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#2a6b72';
      ctx.font = '600 8px system-ui, sans-serif';
      ctx.fillText(event.label, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();

  ctx.fillStyle = '#2a6b72';
  ctx.font = `600 ${compact ? 7 : 9}px system-ui, sans-serif`;
  ctx.fillText('0', plotX, plotY + plotH + 12);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(maxT)} s`, plotX + plotW, plotY + plotH + 12);
  ctx.textAlign = 'left';
  ctx.restore();
}

export function recorderEvents(recorder) {
  return recorder.events.slice();
}
