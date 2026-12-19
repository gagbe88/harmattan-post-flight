// WebAudio for the game: a two oscillator engine whose note follows the throttle, a prop beat, wind
// noise that rises with speed and with the weather front, a ring chime, warning beeps, a landing
// thud and a crash. Nothing is loaded over the network; the noise is made in a buffer at start.
// Every call is safe when a browser has no AudioContext or the context is still suspended.

export function createSoundEngine() {
  return {
    ctx: null,
    master: null,
    engine: null,
    wind: null,
    muted: false,
    ready: false,
    lastWarning: 0,
    lastChime: 0,
  };
}

function noiseBuffer(ctx, seconds = 2) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i += 1) {
    last = last * 0.72 + (Math.random() * 2 - 1) * 0.28;
    data[i] = last;
  }
  return buffer;
}

/** Builds the audio graph on the first click or key press, since browsers block sound before one. */
export function unlockSound(sound) {
  if (sound.ready) {
    if (sound.ctx?.state === 'suspended') sound.ctx.resume().catch(() => {});
    return sound;
  }
  try {
    const AudioCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioCtor) return sound;
    const ctx = new AudioCtor();
    const master = ctx.createGain();
    master.gain.value = sound.muted ? 0 : 0.5;
    master.connect(ctx.destination);

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineFilter.Q.value = 3;
    engineGain.connect(engineFilter);
    engineFilter.connect(master);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 70;
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 141;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;
    osc1.connect(engineGain);
    osc2.connect(osc2Gain);
    osc2Gain.connect(engineGain);
    osc1.start();
    osc2.start();

    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 620;
    windFilter.Q.value = 0.6;
    windGain.connect(windFilter);
    windFilter.connect(master);
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer(ctx, 3);
    windSource.loop = true;
    windSource.connect(windGain);
    windSource.start();

    const propGain = ctx.createGain();
    propGain.gain.value = 0;
    const propSource = ctx.createBufferSource();
    propSource.buffer = noiseBuffer(ctx, 1);
    propSource.loop = true;
    propSource.connect(propGain);
    propGain.connect(master);
    propSource.start();

    sound.ctx = ctx;
    sound.master = master;
    sound.engine = { gain: engineGain, filter: engineFilter, osc1, osc2, propGain };
    sound.wind = { gain: windGain, filter: windFilter };
    sound.ready = true;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {
    sound.ready = false;
  }
  return sound;
}

function burst(sound, { frequency = 300, type = 'lowpass', gain = 0.5, duration = 0.4, noise = true }) {
  if (!sound.ready) return;
  try {
    const ctx = sound.ctx;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx, Math.max(0.2, duration));
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, ctx.currentTime);
    envelope.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(sound.master);
    source.start();
    source.stop(ctx.currentTime + duration + 0.05);
  } catch {
    // A browser that refuses the node graph must never stop the flight.
  }
}

function tone(sound, { frequency = 660, duration = 0.16, gain = 0.2, type = 'sine', delay = 0, slide = 0 }) {
  if (!sound.ready) return;
  try {
    const ctx = sound.ctx;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.type = type;
    const start = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(frequency, start);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency + slide), start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(envelope);
    envelope.connect(sound.master);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  } catch {
    // Ignored: sound is a bonus, never a requirement.
  }
}

/** Updates the continuous sounds from the current flight state. */
export function updateSound(sound, { throttle = 0, speed = 0, wind = 0, turbulence = 0, engineHeat = 0, stalled = false }) {
  if (!sound.ready) return;
  try {
    const ctx = sound.ctx;
    const now = ctx.currentTime;
    const rpm = 0.35 + throttle * 0.65 + speed * 0.004;
    sound.engine.osc1.frequency.setTargetAtTime(52 + rpm * 96, now, 0.08);
    sound.engine.osc2.frequency.setTargetAtTime(105 + rpm * 192, now, 0.08);
    sound.engine.filter.frequency.setTargetAtTime(520 + throttle * 1100 + engineHeat * 300, now, 0.12);
    const engineLevel = sound.muted ? 0 : 0.035 + throttle * 0.075;
    sound.engine.gain.gain.setTargetAtTime(stalled ? engineLevel * 0.45 : engineLevel, now, 0.1);
    sound.engine.propGain.gain.setTargetAtTime(sound.muted ? 0 : 0.012 + throttle * 0.02 + turbulence * 0.01, now, 0.1);
    const windLevel = Math.min(0.11, 0.006 + speed * 0.00075 + wind * 0.0022 + turbulence * 0.02);
    sound.wind.gain.gain.setTargetAtTime(sound.muted ? 0 : windLevel, now, 0.2);
    sound.wind.filter.frequency.setTargetAtTime(420 + speed * 8 + wind * 12, now, 0.2);
  } catch {
    // Ignored.
  }
}

export function playRingChime(sound, index = 0) {
  if (!sound.ready) return;
  const now = performance.now();
  if (now - sound.lastChime < 220) return;
  sound.lastChime = now;
  const base = 880 * (1 + (index % 4) * 0.06);
  tone(sound, { frequency: base, duration: 0.16, gain: 0.16 });
  tone(sound, { frequency: base * 1.5, duration: 0.22, gain: 0.12, delay: 0.09 });
}

export function playWarningBeep(sound, urgent = false) {
  if (!sound.ready) return;
  const now = performance.now();
  if (now - sound.lastWarning < (urgent ? 380 : 900)) return;
  sound.lastWarning = now;
  tone(sound, { frequency: urgent ? 520 : 440, duration: urgent ? 0.1 : 0.14, gain: 0.11, type: 'square' });
  if (urgent) tone(sound, { frequency: 620, duration: 0.1, gain: 0.1, type: 'square', delay: 0.14 });
}

export function playLandingThud(sound, sinkRate = 1) {
  burst(sound, { frequency: 140 + Math.min(160, sinkRate * 30), gain: Math.min(0.55, 0.16 + sinkRate * 0.05), duration: 0.34 });
  tone(sound, { frequency: 90, duration: 0.22, gain: 0.12, type: 'triangle', slide: -40 });
}

export function playCrash(sound) {
  burst(sound, { frequency: 260, gain: 0.6, duration: 1.1 });
  tone(sound, { frequency: 160, duration: 0.6, gain: 0.2, type: 'sawtooth', slide: -100 });
}

export function playDropSound(sound) {
  burst(sound, { frequency: 700, gain: 0.2, duration: 0.18 });
  tone(sound, { frequency: 330, duration: 0.2, gain: 0.1, delay: 0.12, slide: -60 });
}

export function playPurchaseSound(sound) {
  tone(sound, { frequency: 620, duration: 0.12, gain: 0.12 });
  tone(sound, { frequency: 930, duration: 0.16, gain: 0.1, delay: 0.1 });
}

export function toggleMute(sound) {
  sound.muted = !sound.muted;
  if (sound.ready) {
    try {
      sound.master.gain.setTargetAtTime(sound.muted ? 0 : 0.5, sound.ctx.currentTime, 0.05);
    } catch {
      // Ignored.
    }
  }
  return sound.muted;
}
