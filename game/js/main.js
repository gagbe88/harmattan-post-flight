// The game shell: the canvas, the frame loop, the campaign to briefing to flight to debrief flow,
// the keyboard and mouse, the cameras, the recorder, the sound, the pause and help overlays and the
// showcase hash routes. Everything the game draws or plays is loaded from this folder.

import {
  createWorld, groundHeightAt, nearestAirfield, surfaceAt, runwayFrame,
} from './lagoonTerrainAndAirfields.js';
import { createWeather, sampleWeather, updateWeather } from './weather3Fronts.js';
import {
  createCamera, renderWorld, updateChaseCamera, updateCockpitCamera, updateTowerCamera,
  spawnParticle, updateParticles,
} from './renderBrightLagoon.js';
import {
  createFlightState, stepFlight, drainEvents, cycleTankSelector, setTankSelector,
} from './flightModelStallAndWind.js';
import {
  createMission, updateMission, missionTouchdown, missionCrash, finishMission,
  sortieById, makeCampaignState, applyDebriefToCampaign,
} from './sorties12Campaign.js';
import { createHangar, refitEffects, buyRefit } from './refits18Workshop.js';
import {
  createSoundEngine, unlockSound, updateSound, playRingChime, playWarningBeep,
  playLandingThud, playCrash, playDropSound, playPurchaseSound, toggleMute,
} from './soundEngineAndWind.js';
import { createRecorder, recordSample, recordEvent } from './flightRecorderDebrief.js';
import {
  createInput, attachInput, readFlightControls, takePressed, resetInput, setThrottle,
} from './inputKeyboardMouse.js';
import { applyShowcase, autopilotControls } from './showcaseStates.js';
import { drawCockpit } from './cockpit8Gauges.js';
import { drawHud } from './hudPanels.js';
import {
  renderCampaignScreen, renderDebriefScreen, renderBriefing, renderHelp, renderPause,
} from './campaignHangarScreen.js';
import { aircraftById } from './aircraft4Hangar.js';
import { updateRival, rivalPosition } from './rivalCourierRace.js';
import { earnedMedals, newMedalsFor } from './medals24Feats.js';
import { clamp, DEG, distance2D } from './mathUtils.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const campaignEl = document.getElementById('screen-campaign');
const debriefEl = document.getElementById('screen-debrief');
const briefingEl = document.getElementById('overlay-briefing');
const helpEl = document.getElementById('overlay-help');
const pauseEl = document.getElementById('overlay-pause');
const toastEl = document.getElementById('toast');

const game = {
  mode: 'campaign',
  view: 'chase',
  paused: false,
  freeze: true,
  time: 0,
  last: performance.now(),
  world: createWorld('harmattan'),
  campaign: makeCampaignState('harmattan-post'),
  hangar: createHangar(),
  sound: createSoundEngine(),
  camera: createCamera(),
  particles: [],
  weatherPreview: createWeather('campaign-map'),
  campaignWeather: createWeather('campaign-map'),
  selectedAircraft: 'kestrel',
  selectedSortieId: 1,
  difficulty: 'Normal',
  mission: null,
  flight: null,
  sortie: null,
  debrief: null,
  lastDebrief: null,
  recorder: null,
  autopilot: null,
  weatherSample: null,
  showcase: null,
  endTimer: null,
  pending: { action: false, divert: false },
  helpOpen: false,
  briefingOpen: false,
  groundHeight: 0,
  backdrop: null,
  toastTimer: null,
  warningTimer: 0,
};

game.campaignWeather = createWeather('campaign-map');
game.weatherPreview = game.campaignWeather;

const input = createInput(canvas);
setThrottle(input, 0.7);

function resizeCanvas() {
  const width = Math.max(640, Math.round(window.innerWidth));
  const height = Math.max(480, Math.round(window.innerHeight));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function setScreen(name) {
  campaignEl.classList.toggle('hidden', name !== 'campaign');
  debriefEl.classList.toggle('hidden', name !== 'debrief');
}

function hideModals() {
  briefingEl.classList.add('hidden');
  helpEl.classList.add('hidden');
  pauseEl.classList.add('hidden');
  game.helpOpen = false;
  game.briefingOpen = false;
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(game.toastTimer);
  game.toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function difficultySettings() {
  if (game.difficulty === 'Easy') return { turbulence: 0.72, fuel: 1.14, time: 1.1, score: 0.9 };
  if (game.difficulty === 'Hard') return { turbulence: 1.32, fuel: 0.9, time: 0.93, score: 1.18 };
  return { turbulence: 1, fuel: 1, time: 1, score: 1 };
}

function applyDifficulty(sample) {
  const settings = difficultySettings();
  return {
    ...sample,
    turbulence: sample.turbulence * settings.turbulence,
    gust: sample.gust * settings.turbulence,
  };
}

function ensureBackdrop() {
  if (game.backdrop) return game.backdrop;
  const spec = aircraftById('courier');
  const flight = createFlightState(spec, {
    x: 660, y: 255, z: 1930, yaw: 203 * DEG, pitch: -0.045, roll: 0.08,
    speed: 54, throttle: 0.62, gearDown: false, flaps: 1,
  });
  const weather = createWeather('backdrop');
  const dust = weather.fronts.find((front) => front.kind === 'dust');
  const rain = weather.fronts.find((front) => front.kind === 'rain');
  dust.x = -2600;
  dust.z = 500;
  rain.x = 3800;
  rain.z = -1800;
  const camera = createCamera();
  camera.pos.x = flight.pos.x;
  camera.pos.y = flight.pos.y + 7;
  camera.pos.z = flight.pos.z;
  camera.yaw = flight.yaw;
  camera.pitch = flight.pitch;
  for (let i = 0; i < 40; i += 1) updateChaseCamera(camera, flight, 0.08, { groundHeight: 2.5 });
  game.backdrop = { flight, weather, camera };
  return game.backdrop;
}

function showCampaign() {
  hideModals();
  game.mode = 'campaign';
  game.freeze = true;
  game.paused = false;
  game.debrief = null;
  ensureBackdrop();
  setScreen('campaign');
  renderCampaignScreen(game, campaignEl);
}

function showBriefing(id) {
  const sortie = sortieById(Number(id));
  game.selectedSortieId = sortie.id;
  game.briefingOpen = true;
  game.mode = game.mode === 'flight' ? 'campaign' : game.mode;
  setScreen('campaign');
  renderCampaignScreen(game, campaignEl);
  renderBriefing(game, sortie, briefingEl);
  briefingEl.classList.remove('hidden');
}

function showDebrief() {
  if (!game.debrief) return;
  game.mode = 'debrief';
  game.freeze = true;
  hideModals();
  setScreen('debrief');
  renderDebriefScreen(game, debriefEl);
}

function startSortie(id) {
  const sortie = sortieById(Number(id));
  const spec = aircraftById(game.selectedAircraft ?? sortie.aircraft);
  const upgrades = refitEffects(game.hangar);
  const settings = difficultySettings();
  const mission = createMission(sortie, { upgrades, aircraftSpec: spec });
  mission.timeLimit = Math.round(mission.timeLimit * settings.time);
  const start = mission.startPosition;
  const tank = spec.tank + (upgrades.auxFuel ?? 0);
  const load = clamp(sortie.fuel * settings.fuel, 0.04, 1);
  const flight = createFlightState(spec, {
    x: start.x,
    y: start.y,
    z: start.z,
    yaw: start.yaw,
    pitch: 0,
    roll: 0,
    speed: spec.cruise * 0.72,
    throttle: 0.7,
    gearDown: spec.gearType === 'wheels',
    flaps: 1,
    fuelLeft: tank * load,
    fuelRight: tank * load,
    cargo: Math.max(0, sortie.cargo - (upgrades.cargo ?? 0)),
    upgrades,
  });
  game.mission = mission;
  game.flight = flight;
  game.sortie = sortie;
  game.view = 'chase';
  game.mode = 'flight';
  game.freeze = false;
  game.paused = false;
  game.autopilot = null;
  game.endTimer = null;
  game.particles = [];
  game.debrief = null;
  game.showcase = null;
  game.recorder = createRecorder();
  game.weatherSample = applyDifficulty(sampleWeather(mission.weather, flight.pos.x, flight.pos.z));
  game.camera = createCamera();
  game.camera.pos.x = flight.pos.x;
  game.camera.pos.y = flight.pos.y + 7;
  game.camera.pos.z = flight.pos.z;
  game.camera.yaw = flight.yaw;
  game.camera.pitch = flight.pitch;
  for (let i = 0; i < 40; i += 1) updateChaseCamera(game.camera, flight, 0.08, { groundHeight: groundHeightAt(flight.pos.x, flight.pos.z) });
  game.groundHeight = groundHeightAt(flight.pos.x, flight.pos.z);
  resetInput(input);
  setThrottle(input, 0.7);
  hideModals();
  setScreen('none');
  unlockSound(game.sound);
  mission.banner = { text: `${sortie.code} airborne, ${sortie.rings} rings ahead`, until: 6 };
  recordEvent(game.recorder, 0, 'Departure', 'info');
  game.last = performance.now();
}

function finishSortie() {
  if (game.mode !== 'flight' || !game.mission || !game.flight) return;
  const mission = game.mission;
  const flight = game.flight;
  const settings = difficultySettings();
  const debrief = finishMission(mission, flight);
  debrief.recorder = game.recorder;
  debrief.nextSortie = sortieById(Math.min(12, mission.sortie.id + 1));
  debrief.earnings = Math.round(debrief.earnings * settings.score);
  const before = earnedMedals(game.campaign);
  applyDebriefToCampaign(game.campaign, debrief);
  game.campaign.stats.refits = game.hangar.owned.size;
  debrief.newMedals = newMedalsFor(game.campaign, before);
  game.debrief = debrief;
  game.lastDebrief = debrief;
  game.mode = 'debrief';
  game.freeze = true;
  game.paused = false;
  game.autopilot = null;
  game.weatherSample = sampleWeather(mission.weather, flight.pos.x, flight.pos.z);
  game.camera = createCamera();
  updateChaseCamera(game.camera, flight, 1, { groundHeight: game.groundHeight });
  resetInput(input);
  setScreen('debrief');
  renderDebriefScreen(game, debriefEl);
  hideModals();
}

function cycleView() {
  if (game.mode !== 'flight') return;
  game.view = game.view === 'chase' ? 'cockpit' : game.view === 'cockpit' ? 'tower' : 'chase';
  if (game.view === 'tower' && game.flight) {
    const near = nearestAirfield(game.flight.pos.x, game.flight.pos.z);
    game.towerField = near.field;
    game.camera = createCamera();
    updateTowerCamera(game.camera, game.flight, near.field, 1);
  }
  if (game.view === 'cockpit') {
    game.camera = createCamera();
    updateCockpitCamera(game.camera, game.flight, 1);
  }
  showToast(`View: ${game.view}`);
}

function togglePause() {
  if (game.mode !== 'flight') return;
  game.paused = !game.paused;
  if (game.paused) {
    renderPause(game, pauseEl);
    pauseEl.classList.remove('hidden');
  } else {
    pauseEl.classList.add('hidden');
  }
}

function openHelp() {
  game.helpOpen = true;
  game.wasPaused = game.paused;
  if (game.mode === 'flight') game.paused = true;
  renderHelp(helpEl);
  helpEl.classList.remove('hidden');
}

function closeHelp() {
  game.helpOpen = false;
  helpEl.classList.add('hidden');
  if (game.mode === 'flight' && !game.wasPaused) game.paused = false;
}

function toggleSound() {
  const muted = toggleMute(game.sound);
  showToast(muted ? 'Sound off' : 'Sound on');
  if (game.mode === 'campaign') renderCampaignScreen(game, campaignEl);
}

function buyRefitAction(id) {
  const result = buyRefit(game.hangar, game.campaign.wallet, id);
  if (result.ok) {
    game.campaign.wallet = result.wallet;
    game.campaign.stats.refits = game.hangar.owned.size;
    unlockSound(game.sound);
    playPurchaseSound(game.sound);
    showToast(result.message);
  } else {
    showToast(result.message);
  }
  renderCampaignScreen(game, campaignEl);
}

function selectAircraft(id) {
  game.selectedAircraft = id;
  if (game.briefingOpen) {
    renderBriefing(game, sortieById(game.selectedSortieId), briefingEl);
  } else {
    renderCampaignScreen(game, campaignEl);
  }
}

function chooseDifficulty(level) {
  game.difficulty = level;
  if (game.briefingOpen) renderBriefing(game, sortieById(game.selectedSortieId), briefingEl);
}

function handleKey(key) {
  unlockSound(game.sound);
  if (key === 'h') {
    if (game.helpOpen) closeHelp();
    else openHelp();
    return;
  }
  if (key === 'Escape' || key === 'p') {
    if (game.helpOpen) closeHelp();
    else togglePause();
    return;
  }
  if (key === 'm') {
    toggleSound();
    return;
  }
  if (key === 'Enter') {
    if (game.mode === 'campaign' && !game.briefingOpen) showBriefing(game.campaign.currentSortie);
    else if (game.briefingOpen) startSortie(game.selectedSortieId);
    return;
  }
  if (game.mode !== 'flight' || !game.flight) return;
  if (key === 'c') cycleView();
  if (key === 'f') {
    game.flight.flaps = (game.flight.flaps + 1) % 4;
    showToast(`Flaps ${game.flight.flaps}`);
  }
  if (key === 'g') {
    if (game.flight.spec.gearRetractable || game.flight.spec.gearType !== 'wheels') {
      game.flight.gearDown = !game.flight.gearDown;
      showToast(game.flight.gearDown ? 'Gear down' : 'Gear up');
    } else {
      showToast('Fixed gear on this aircraft');
    }
  }
  if (key === 'x') {
    const selector = cycleTankSelector(game.flight);
    showToast(`Fuel tank ${selector}`);
  }
  if (key === ' ') game.pending.action = true;
  if (key === 'v') game.pending.divert = true;
}

attachInput(input, { onKey: handleKey, onPointer: () => unlockSound(game.sound) });

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  unlockSound(game.sound);
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === 'briefing') showBriefing(id);
  else if (action === 'start') startSortie(id);
  else if (action === 'campaign') showCampaign();
  else if (action === 'showcase') applyShowcaseRoute(id, {});
  else if (action === 'refit') buyRefitAction(id);
  else if (action === 'aircraft' || action === 'choose-aircraft') selectAircraft(id);
  else if (action === 'choose-difficulty') chooseDifficulty(id);
  else if (action === 'help') openHelp();
  else if (action === 'close-help') closeHelp();
  else if (action === 'mute') toggleSound();
  else if (action === 'resume') togglePause();
  else if (action === 'restart') {
    const sortieId = game.sortie?.id ?? game.campaign.currentSortie;
    hideModals();
    startSortie(sortieId);
  }
});

function applyShowcaseRoute(name, params) {
  const result = applyShowcase(game, name, params);
  game.endTimer = null;
  if (result.screen === 'campaign') {
    ensureBackdrop();
    setScreen('campaign');
    renderCampaignScreen(game, campaignEl);
  } else if (result.screen === 'debrief') {
    setScreen('debrief');
    renderDebriefScreen(game, debriefEl);
  } else {
    setScreen('none');
    if (params.auto) {
      game.freeze = false;
      resetInput(input);
    }
  }
  hideModals();
  game.last = performance.now();
  return result;
}

function updateFlight(dt) {
  const mission = game.mission;
  const flight = game.flight;
  if (!mission || !flight) return;
  const base = sampleWeather(mission.weather, flight.pos.x, flight.pos.z);
  const sample = applyDifficulty(base);
  game.weatherSample = sample;
  const env = { weather: sample, groundHeightAt, surfaceAt };
  const controls = game.autopilot ? autopilotControls(game) : readFlightControls(input, dt);
  stepFlight(flight, dt, controls, env);
  game.groundHeight = groundHeightAt(flight.pos.x, flight.pos.z);
  const missionInput = { action: game.pending.action, divert: game.pending.divert };
  game.pending.action = false;
  game.pending.divert = false;
  const events = updateMission(mission, flight, dt, missionInput);
  for (const event of events) handleMissionEvent(event);
  for (const event of drainEvents(flight)) handleFlightEvent(event);
  if (mission.rival?.active) {
    updateRival(mission.rival, dt);
    if (mission.rival.finished && !mission.completed && !mission.failed) {
      mission.banner = { text: `${mission.rival.name} has landed first`, until: mission.elapsed + 5 };
    }
  }
  recordSample(game.recorder, mission.elapsed, flight);
  updateEffects(dt);
  updateParticles(game.particles, dt);
  updateCamera(dt);
  updateSound(game.sound, {
    throttle: flight.throttle,
    speed: flight.speed,
    wind: sample.windSpeed,
    turbulence: sample.turbulence,
    engineHeat: flight.engineHeat,
    stalled: flight.stalled,
  });
  game.warningTimer += dt;
  const urgent = mission.elapsed > 1 && flight.stalled;
  if (urgent && game.warningTimer > 1.1) {
    playWarningBeep(game.sound, true);
    game.warningTimer = 0;
  }
  if (mission.banner && mission.banner.until < mission.elapsed) mission.banner = null;
  if (mission.completed || mission.failed || flight.crashed) {
    if (game.endTimer === null) game.endTimer = mission.failed || flight.crashed ? 2.6 : 2.1;
    game.endTimer -= dt;
    if (game.endTimer <= 0) finishSortie();
  }
}

function handleMissionEvent(event) {
  if (event.type === 'ring') {
    playRingChime(game.sound, event.index);
    game.mission.banner = { text: `Ring ${event.index} of ${event.total}`, until: game.mission.elapsed + 3 };
    recordEvent(game.recorder, game.mission.elapsed, `Ring ${event.index}`, 'ring');
    showToast(`Ring ${event.index} of ${event.total}`);
  } else if (event.type === 'scoop') {
    showToast('Tank full, drop on the village');
    recordEvent(game.recorder, game.mission.elapsed, 'Scoop full', 'drop');
  } else if (event.type === 'drop') {
    playDropSound(game.sound);
    showToast(`${event.kind === 'water' ? 'Water drop' : event.kind === 'flare' ? 'Flare away' : 'Parcel away'}, ${Math.round(event.distance)} m off`);
    recordEvent(game.recorder, game.mission.elapsed, event.kind === 'water' ? 'Water drop' : 'Drop', 'drop');
  } else if (event.type === 'drop-miss') {
    showToast(event.reason);
  } else if (event.type === 'divert') {
    showToast(`Divert declared to ${event.field.name}`);
    game.mission.banner = { text: `Divert to ${event.field.name}`, until: game.mission.elapsed + 5 };
    recordEvent(game.recorder, game.mission.elapsed, 'Divert', 'info');
  } else if (event.type === 'timeout') {
    showToast('Time up');
    game.mission.notes.push('The sortie clock ran out');
  }
}

function handleFlightEvent(event) {
  if (event.type === 'touchdown') {
    playLandingThud(game.sound, Math.abs(event.sinkRate));
    const events = missionTouchdown(game.mission, game.flight, event);
    for (const landingEvent of events) {
      if (landingEvent.type === 'pickup') {
        showToast('Patient aboard, fly the rings home');
        game.mission.banner = { text: 'Patient aboard, fly the rings home', until: game.mission.elapsed + 5 };
        recordEvent(game.recorder, game.mission.elapsed, 'Pickup', 'info');
      } else if (landingEvent.type === 'landed') {
        showToast(`Landed, grade ${landingEvent.landing.grade}`);
        game.mission.banner = { text: `Landed, grade ${landingEvent.landing.grade}`, until: game.mission.elapsed + 5 };
        recordEvent(game.recorder, game.mission.elapsed, 'Landing', 'land');
      } else if (landingEvent.type === 'landed-wrong') {
        showToast(`Landed at ${landingEvent.field?.name ?? 'an open field'}, not the contract field`);
        recordEvent(game.recorder, game.mission.elapsed, 'Wrong field', 'land');
      }
    }
  } else if (event.type === 'crash') {
    playCrash(game.sound);
    missionCrash(game.mission, game.flight, event.reason);
    game.mission.banner = { text: `Aircraft down, ${event.reason}`, until: game.mission.elapsed + 6 };
    recordEvent(game.recorder, game.mission.elapsed, 'Crash', 'crash');
  } else if (event.type === 'takeoff') {
    showToast('Airborne');
    recordEvent(game.recorder, game.mission.elapsed, 'Takeoff', 'info');
  }
}

function updateEffects(dt) {
  const flight = game.flight;
  const mission = game.mission;
  if (!flight || !mission) return;
  if (mission.sortie.type === 'fire' && flight.groundSurface?.kind === 'water' && flight.agl < 34 && !mission.tankFull) {
    for (let i = 0; i < 2; i += 1) {
      spawnParticle(game.particles, {
        x: flight.pos.x + (Math.random() - 0.5) * 4, y: flight.pos.y - 1, z: flight.pos.z + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 8, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 8,
        life: 0.9, maxLife: 0.9, size: 0.5, color: 'rgba(220, 250, 250, 0.8)', gravity: 6,
      });
    }
  }
  if (mission.sortie.type === 'fire' && mission.fireDrops > 0) {
    for (let i = 0; i < 1; i += 1) {
      spawnParticle(game.particles, {
        x: mission.target.x + (Math.random() - 0.5) * 120, y: 10, z: mission.target.z + (Math.random() - 0.5) * 120,
        vx: (Math.random() - 0.5) * 2, vy: 4 + Math.random() * 2, vz: (Math.random() - 0.5) * 2,
        life: 2.4, maxLife: 2.4, size: 4, color: 'rgba(110, 104, 94, 0.35)', gravity: -0.4, alpha: 0.5,
      });
    }
  }
  if (mission.sortie.type === 'sar' && mission.dropDone) {
    spawnParticle(game.particles, {
      x: mission.target.x, y: 6, z: mission.target.z,
      vx: (Math.random() - 0.5) * 2, vy: 2, vz: (Math.random() - 0.5) * 2,
      life: 3, maxLife: 3, size: 3, color: 'rgba(255, 100, 70, 0.65)', gravity: -0.2, alpha: 0.6,
    });
  }
}

function updateCamera(dt) {
  const flight = game.flight;
  if (!flight) return;
  if (game.view === 'cockpit') {
    updateCockpitCamera(game.camera, flight, dt);
  } else if (game.view === 'tower') {
    const field = game.towerField ?? nearestAirfield(flight.pos.x, flight.pos.z).field;
    updateTowerCamera(game.camera, flight, field, dt);
  } else {
    updateChaseCamera(game.camera, flight, dt, { groundHeight: game.groundHeight });
  }
}

function renderBackdrop() {
  const backdrop = ensureBackdrop();
  const sample = sampleWeather(backdrop.weather, backdrop.flight.pos.x, backdrop.flight.pos.z);
  renderWorld(ctx, canvas.width, canvas.height, {
    camera: backdrop.camera,
    flight: backdrop.flight,
    mission: null,
    weather: backdrop.weather,
    weatherSample: sample,
    world: game.world,
    particles: [],
    night: false,
    time: game.time,
    view: 'chase',
    groundHeight: 2.5,
    burning: 0,
  });
}

function render() {
  const width = canvas.width;
  const height = canvas.height;
  if (game.mode === 'flight' && game.flight && game.mission) {
    const flight = game.flight;
    const mission = game.mission;
    const sample = game.weatherSample ?? applyDifficulty(sampleWeather(mission.weather, flight.pos.x, flight.pos.z));
    const near = nearestAirfield(flight.pos.x, flight.pos.z);
    const field = mission.landingField ?? near.field;
    const rivalPoint = mission.rival?.active ? rivalPosition(mission.rival, mission.route.route) : null;
    const scene = {
      camera: game.camera,
      flight,
      mission,
      weather: mission.weather,
      weatherSample: sample,
      world: game.world,
      particles: game.particles,
      night: Boolean(mission.sortie.night),
      nightLights: flight.upgrades.beacon ?? 0,
      time: game.time,
      view: game.view,
      groundHeight: game.groundHeight,
      burning: mission.sortie.type === 'fire' ? Math.max(0, 1 - mission.fireDrops * 0.5) : 0,
      rivalPosition: rivalPoint,
      rivalSpec: aircraftById('courier'),
    };
    renderWorld(ctx, width, height, scene);
    if (game.view === 'cockpit') {
      const warning = flight.stalled ? 'STALL' : !flight.gearDown && flight.agl < 90 ? 'GEAR' : null;
      drawCockpit(ctx, width, height, flight, field, sample, { warning });
    }
    drawHud(ctx, width, height, scene);
    if (game.paused) {
      ctx.fillStyle = 'rgba(6, 38, 46, 0.25)';
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    renderBackdrop();
  }
}

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - game.last) / 1000));
  game.last = now;
  game.time += dt;
  if (game.mode === 'flight' && !game.paused && !game.freeze) updateFlight(dt);
  if (game.mode === 'campaign' || game.mode === 'debrief') updateWeather(game.campaignWeather, dt);
  render();
  requestAnimationFrame(frame);
}

function applyHashRoute() {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) {
    showCampaign();
    return;
  }
  const params = new URLSearchParams(hash);
  const shot = params.get('shot');
  if (shot) {
    applyShowcaseRoute(shot, { auto: params.get('auto') === '1' });
  } else {
    showCampaign();
  }
}

window.addEventListener('hashchange', applyHashRoute);

window.__harmattan = {
  game,
  startSortie,
  finishSortie,
  applyShowcase: (name, params = {}) => applyShowcaseRoute(name, params),
  showCampaign,
  showBriefing,
  showDebrief,
  cycleView,
  setAutopilot: (mode) => {
    game.autopilot = mode;
    game.freeze = false;
    game.paused = false;
  },
  state: () => ({
    mode: game.mode,
    view: game.view,
    paused: game.paused,
    freeze: game.freeze,
    autopilot: game.autopilot,
    ringsPassed: game.mission?.ringsPassed ?? 0,
    ringsTotal: game.mission?.rings.length ?? 0,
    nextRing: game.mission?.nextRing ?? 0,
    completed: Boolean(game.mission?.completed),
    failed: Boolean(game.mission?.failed),
    crashed: Boolean(game.flight?.crashed),
    landing: game.debrief?.landing ?? game.mission?.landing ?? null,
    debrief: game.lastDebrief,
    objectives: game.mission?.objectives?.map((objective) => ({ id: objective.id, done: objective.done, progress: objective.progress })) ?? [],
    flight: game.flight ? {
      x: game.flight.pos.x, y: game.flight.pos.y, z: game.flight.pos.z,
      speed: game.flight.speed, heading: game.flight.heading, agl: game.flight.agl,
      onGround: game.flight.onGround, fuelLeft: game.flight.fuelLeft, fuelRight: game.flight.fuelRight,
      stalled: game.flight.stalled, damage: game.flight.damage, throttle: game.flight.throttle,
    } : null,
    wallet: game.campaign.wallet,
    medals: earnedMedals(game.campaign).length,
  }),
};

applyHashRoute();
requestAnimationFrame((now) => {
  game.last = now;
  requestAnimationFrame(frame);
});
window.__harmattanReady = true;
