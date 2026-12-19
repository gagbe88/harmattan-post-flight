// The campaign, hangar and debrief screens as HTML and CSS over the live lagoon backdrop: the twelve
// sortie logbook, the four aircraft cards, the eighteen refit workshop, the six airfield weather map,
// the twenty four medals, the briefing with its fuel planner, and the debrief with the recorder graph,
// the graded landing, the repair bill and the rival result.

import { AIRCRAFT, aircraftById } from './aircraft4Hangar.js';
import { REFITS, refitEffects, refitSummary } from './refits18Workshop.js';
import { MEDALS, medalRows } from './medals24Feats.js';
import { SORTIES, planFuel, sortieById } from './sorties12Campaign.js';
import { FIELD_BY_ID, AIRFIELDS } from './lagoonTerrainAndAirfields.js';
import { FRONT_KINDS, drawWeatherMap } from './weather3Fronts.js';
import { drawRecorderGraph } from './flightRecorderDebrief.js';
import { controlHints } from './inputKeyboardMouse.js';
import { formatTime, mpsToKnots } from './mathUtils.js';
import { gradeColor } from './landingGraderPapi.js';
import { damageSummaryLine, repairLineItems } from './damage6PartsAndRepairs.js';

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
}

function statBar(value, max = 5) {
  let html = '<span class="stat-bar">';
  for (let i = 1; i <= max; i += 1) html += `<i class="${i <= value ? 'on' : ''}"></i>`;
  return `${html}</span>`;
}

function sortieCard(sortie, campaign) {
  const done = Boolean(campaign.completed[sortie.id]);
  const grade = campaign.bestGrades[sortie.id] ?? null;
  const current = campaign.currentSortie === sortie.id;
  const aircraft = aircraftById(sortie.aircraft);
  const classes = ['sortie-card', done ? 'done' : '', current ? 'current' : ''].join(' ');
  return `
    <button class="${classes}" data-action="briefing" data-id="${sortie.id}">
      <span class="sortie-top"><b>${sortie.code}</b><em>${escapeHtml(sortie.difficulty)}</em></span>
      <span class="sortie-name">${escapeHtml(sortie.title)}</span>
      <span class="sortie-meta">${sortie.rings} rings, ${aircraft.code}, ${escapeHtml(sortie.type)}</span>
      <span class="sortie-teaser">${escapeHtml(sortie.brief.slice(0, 82))}...</span>
      <span class="sortie-foot">${done ? `<span class="grade-badge" style="background:${gradeColor(grade)}">${grade ?? 'A'}</span> FLOWN` : current ? 'NEXT UP' : 'READY'}</span>
    </button>`;
}

function aircraftCard(spec, selected) {
  return `
    <button class="aircraft-card ${selected ? 'selected' : ''}" data-action="aircraft" data-id="${spec.id}">
      <span class="aircraft-head"><b>${escapeHtml(spec.name)}</b><em>${spec.code}</em></span>
      <span class="aircraft-role">${escapeHtml(spec.role)}</span>
      <span class="aircraft-stats">
        <span>Speed ${statBar(spec.stats.speed)}</span>
        <span>Handling ${statBar(spec.stats.handling)}</span>
        <span>Cargo ${statBar(spec.stats.cargo)}</span>
        <span>Short field ${statBar(spec.stats.shortField)}</span>
      </span>
      <span class="aircraft-blurb">${escapeHtml(spec.blurb)}</span>
      <span class="aircraft-numbers">${Math.round(mpsToKnots(spec.cruise))} kt cruise, ${spec.cargo} kg, stall ${Math.round(mpsToKnots(spec.stall))} kt</span>
    </button>`;
}

function refitCard(refit, hangar, wallet) {
  const owned = hangar.owned.has(refit.id);
  const afford = wallet >= refit.cost;
  return `
    <button class="refit-card ${owned ? 'owned' : ''} ${!owned && !afford ? 'short' : ''}" data-action="refit" data-id="${refit.id}">
      <span class="refit-name">${escapeHtml(refit.name)}</span>
      <span class="refit-blurb">${escapeHtml(refit.blurb)}</span>
      <span class="refit-foot">${owned ? 'FITTED' : `$${refit.cost}`}</span>
    </button>`;
}

function medalDisc(medal, earned) {
  return `<span class="medal ${earned ? 'earned' : ''}" title="${escapeHtml(medal.blurb)}"><b>${medal.glyph}</b><em>${escapeHtml(medal.name)}</em></span>`;
}

export function renderCampaignScreen(game, root) {
  const campaign = game.campaign;
  const hangar = game.hangar;
  const earned = new Set(medalRows(campaign).filter((medal) => medal.earned).map((medal) => medal.id));
  const selected = game.selectedAircraft ?? 'kestrel';
  const next = sortieById(campaign.currentSortie);
  const fronts = ['dust', 'rain', 'breeze'].map((kind) => `
    <span class="front-chip"><i style="background:${FRONT_KINDS[kind].color}"></i>${escapeHtml(FRONT_KINDS[kind].label)}</span>`).join('');
  root.innerHTML = `
    <div class="campaign-screen">
      <header class="campaign-top">
        <div class="brand">
          <h1>HARMATTAN POST: 12 sorties, 4 aircraft, 6 lagoon airfields, 18 hangar refits, 3 weather fronts, 6 part damage, lit cockpit, ring runs, medevac, airdrops, water scoop fire drops, fuel planner with divert calls, graded PAPI landings, flight recorder</h1>
          <p>A bright lagoon postal campaign over the mangrove delta. Fly the mail, fly the rings, land on the numbers.</p>
        </div>
        <div class="wallet-cards">
          <div class="wallet-card"><span>WALLET</span><b>$${campaign.wallet.toLocaleString('en-US')}</b></div>
          <div class="wallet-card"><span>MEDALS</span><b>${earned.size} / 24</b></div>
          <div class="wallet-card"><span>SEED</span><b>${campaign.randomSeed.toFixed(1)}</b></div>
        </div>
      </header>
      <main class="campaign-grid">
        <section class="panel logbook-panel">
          <div class="panel-head"><h2>Campaign logbook</h2><span>12 sorties</span></div>
          <div class="sortie-grid">${SORTIES.map((sortie) => sortieCard(sortie, campaign)).join('')}</div>
          <div class="logbook-foot">
            <span>Next: ${escapeHtml(next.title)}</span>
            <span>${campaign.stats.rings} rings flown, ${campaign.stats.landings} landings graded</span>
          </div>
        </section>
        <section class="panel fleet-panel">
          <div class="panel-head"><h2>Hangar fleet</h2><span>4 aircraft</span></div>
          <div class="aircraft-grid">${AIRCRAFT.map((spec) => aircraftCard(spec, selected === spec.id)).join('')}</div>
          <div class="panel-head medals-head"><h2>Medals and feats</h2><span>24 earned by flying</span></div>
          <div class="medal-grid">${MEDALS.map((medal) => medalDisc(medal, earned.has(medal.id))).join('')}</div>
          <div class="record-grid">
            <div class="record-chip"><span>RINGS</span><b>${campaign.stats.rings}</b></div>
            <div class="record-chip"><span>LANDINGS</span><b>${campaign.stats.landings}</b></div>
            <div class="record-chip"><span>BEST LANDING</span><b>${campaign.stats.bestLanding}</b></div>
            <div class="record-chip"><span>DAMAGE FREE</span><b>${campaign.stats.damageFree}</b></div>
            <div class="record-chip"><span>DIVERTS</span><b>${campaign.stats.diverts}</b></div>
            <div class="record-chip"><span>RACE WINS</span><b>${campaign.stats.racesWon}</b></div>
          </div>
        </section>
        <section class="panel workshop-panel">
          <div class="panel-head"><h2>Refit workshop</h2><span>18 refits, real effects</span></div>
          <div class="refit-grid">${REFITS.map((refit) => refitCard(refit, hangar, campaign.wallet)).join('')}</div>
          <div class="panel-head map-head"><h2>Lagoon airfields</h2><span>6 fields, 3 fronts</span></div>
          <div class="map-frame"><canvas id="campaign-map" width="356" height="176"></canvas></div>
          <div class="front-legend">${fronts}</div>
          <div class="front-detail">${['dust', 'rain', 'breeze'].map((kind) => `<span><i style="background:${FRONT_KINDS[kind].color}"></i><b>${escapeHtml(FRONT_KINDS[kind].label)}</b><em>${escapeHtml(FRONT_KINDS[kind].blurb)}</em></span>`).join('')}</div>
          <div class="airfield-list">${AIRFIELDS.map((field) => `<span><b>${field.id}</b> ${escapeHtml(field.name)}<em>RWY ${field.heading.toString().padStart(3, '0')} / ${field.length} m</em></span>`).join('')}</div>
          <div class="hangar-summary"><span>FITTED BONUSES</span><p>${refitSummary(hangar).length ? escapeHtml(refitSummary(hangar).join('. ')) : 'No refits fitted. Every sortie pays into the workshop.'}</p></div>
        </section>
      </main>
      <footer class="campaign-footer">
        <button class="primary" data-action="briefing" data-id="${campaign.currentSortie}">Fly sortie ${campaign.currentSortie}</button>
        <button data-action="showcase" data-id="cover">Showcase cover</button>
        <button data-action="showcase" data-id="cockpit">Showcase cockpit</button>
        <button data-action="showcase" data-id="debrief">Showcase debrief</button>
        <button data-action="help">Controls</button>
        <button data-action="mute">${game.sound?.muted ? 'Sound off' : 'Sound on'}</button>
      </footer>
    </div>`;
  const canvas = root.querySelector('#campaign-map');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    drawWeatherMap(ctx, 0, 0, canvas.width, canvas.height, game.weatherPreview ?? game.mission?.weather ?? game.campaignWeather, {
      dark: false, labels: true, showAirfields: true,
    });
    ctx.strokeStyle = 'rgba(13, 59, 69, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  }
}

export function renderDebriefScreen(game, root) {
  const debrief = game.debrief;
  if (!debrief) return;
  const landing = debrief.landing;
  const components = landing?.components ?? [];
  const objectiveLines = debrief.objectives.map((objective) => `
    <li class="${objective.done ? 'done' : ''}"><i>${objective.done ? '✓' : '·'}</i><span>${escapeHtml(objective.label)}</span><b>${objective.done ? objective.points : 0}</b></li>`).join('');
  const eventLines = (debrief.recorder?.events ?? []).map((event) => `<li><b>${formatTime(event.t)}</b><span>${escapeHtml(event.label)}</span></li>`).join('');
  const bonuses = refitSummary(game.hangar);
  const repairItems = repairLineItems(debrief.damage);
  const repairs = debrief.damageCost > 0 ? `
    <div class="repair-line"><span>Repair bill</span><b>$${debrief.damageCost}</b></div>
    <p class="small">${escapeHtml(damageSummaryLine(debrief.damage))}</p>
    <div class="damage-list">${repairItems.map((item) => `<span>${escapeHtml(item.label)}<b>${Math.round(item.severity * 100)}%</b><em>$${item.cost}</em></span>`).join('')}</div>` : '<div class="repair-line"><span>Repair bill</span><b>$0</b></div><p class="small">All six parts clean</p>';
  const next = debrief.nextSortie ?? sortieById(Math.min(12, debrief.sortie.id + 1));
  const plan = planFuel(next, aircraftById(next.aircraft), refitEffects(game.hangar));
  root.innerHTML = `
    <div class="debrief-screen">
      <header class="debrief-top">
        <div class="debrief-title">
          <span class="eyebrow">SORTIE ${debrief.sortie.code} DEBRIEF</span>
          <h1>${escapeHtml(debrief.sortie.title)}</h1>
          <p>${debrief.completed ? 'Contract complete' : debrief.wrongField ? 'Landed away from the contract field' : 'Sortie not completed'} in ${formatTime(debrief.time)}. ${escapeHtml(debrief.notes[0])}</p>
        </div>
        <div class="grade-stack">
          <div class="big-grade" style="background:${gradeColor(debrief.grade)}">${debrief.grade}</div>
          <div class="score-stack"><span>SCORE</span><b>${debrief.score}</b><span>EARNINGS</span><b>$${debrief.earnings}</b></div>
        </div>
      </header>
      <main class="debrief-grid">
        <section class="panel landing-panel">
          <div class="panel-head"><h2>Graded landing</h2><span>${landing ? `${landing.score} / 100` : 'no landing'}</span></div>
          ${landing ? components.map((component) => `
            <div class="component-row">
              <span>${escapeHtml(component.label)}</span>
              <div class="bar"><i style="width:${(component.value / component.max) * 100}%"></i></div>
              <b>${component.value}/${component.max}</b>
              <em>${escapeHtml(component.detail)}</em>
            </div>`).join('') : '<p class="small">The aircraft did not reach the runway.</p>'}
          <div class="landing-note">${landing ? escapeHtml(landing.notes.join('. ')) : ''}</div>
          <canvas id="landing-diagram" class="landing-diagram" width="372" height="122"></canvas>
          ${repairs}
          <div class="rival-box ${debrief.rival?.winner === 'you' ? 'win' : ''}">
            <span>RIVAL COURIER</span>
            <b>${debrief.rival ? escapeHtml(debrief.rival.label) : 'No rival on this route'}</b>
            <em>${debrief.rival ? `Player ${formatTime(debrief.rival.playerTime)}, rival ${formatTime(debrief.rival.rivalTime)}` : 'Fly the race sortie to meet one'}</em>
          </div>
          <div class="ledger-head">SORTIE OBJECTIVES</div>
          <ul class="objective-list">${objectiveLines}</ul>
        </section>
        <section class="panel recorder-panel">
          <canvas id="debrief-recorder" width="552" height="452"></canvas>
          <div class="recorder-foot">
            <span><i class="alt-dot"></i>Altitude, ft</span>
            <span><i class="spd-dot"></i>Speed, kt</span>
            <span>Peak ${Math.round((debrief.recorder?.samples.reduce((max, sample) => Math.max(max, sample.alt), 0) ?? 0) * 3.28)} ft</span>
            <span>${debrief.ringsPassed} of ${debrief.ringTotal} rings</span>
          </div>
          <div class="recorder-stats">
            <div class="stat-chip"><span>DURATION</span><b>${formatTime(debrief.time)}</b></div>
            <div class="stat-chip"><span>PEAK ALT</span><b>${Math.round((debrief.recorder?.samples.reduce((max, sample) => Math.max(max, sample.alt), 0) ?? 0) * 3.28)} ft</b></div>
            <div class="stat-chip"><span>AVERAGE SPEED</span><b>${Math.round(((debrief.recorder?.samples.reduce((sum, sample) => sum + sample.speed, 0) ?? 0) / Math.max(1, debrief.recorder?.samples.length ?? 1)) * 1.94384)} kt</b></div>
            <div class="stat-chip"><span>LANDING</span><b>${landing ? `${landing.grade} ${landing.score}` : 'none'}</b></div>
          </div>
          <div class="score-ledger">
            <span>Rings <b>${debrief.ringPoints}</b></span>
            <span>Objectives <b>${debrief.objectivePoints}</b></span>
            <span>Landing <b>${debrief.landingPoints}</b></span>
            <span>Time bonus <b>${debrief.timeBonus}</b></span>
            <span>Damage <b>${debrief.damagePenalty ? `-${debrief.damagePenalty}` : '0'}</b></span>
            <span class="total">Sortie score <b>${debrief.score}</b></span>
            <span class="total">Earnings <b>$${debrief.earnings}</b></span>
          </div>
          <div class="event-list"><span>FLIGHT EVENTS</span><ul>${eventLines}</ul></div>
        </section>
        <section class="panel next-panel">
          <div class="panel-head"><h2>Next sortie</h2><span>${next.code}</span></div>
          <h3>${escapeHtml(next.title)}</h3>
          <p class="small">${escapeHtml(next.brief)}</p>
          <div class="fuel-plan">
            <span>FUEL PLANNER</span>
            ${plan.notes.map((line) => `<em>${escapeHtml(line)}</em>`).join('')}
          </div>
          <div class="medal-line">
            <span>MEDALS</span>
            <p>${debrief.sortie.type === 'race' && debrief.rival?.winner === 'you' ? 'Rival Beater unlocked' : debrief.stats.damageFree ? 'Clean Sheet unlocked' : 'Keep flying to unlock the next feat'}</p>
          </div>
          <div class="next-meta">
            <span>Rings <b>${next.rings}</b></span><span>Land <b>${escapeHtml(FIELD_BY_ID.get(next.land).name)}</b></span>
            <span>Aircraft <b>${escapeHtml(aircraftById(next.aircraft).name)}</b></span><span>Cargo <b>${next.cargo} kg</b></span>
          </div>
          <canvas id="next-map" class="next-map" width="372" height="150"></canvas>
          <div class="next-tip"><span>FLIGHT TIP</span><p>${escapeHtml(next.tips)}</p></div>
          <div class="hangar-bonus"><span>HANGAR BONUSES</span><p>${bonuses.length ? escapeHtml(bonuses.join('. ')) : 'No refits fitted yet. Spend earnings in the workshop.'}</p></div>
          <ul class="objective-list next-objectives"><li><i>·</i><span>Fly ${next.rings} rings and land at ${escapeHtml(FIELD_BY_ID.get(next.land).name)}</span></li><li><i>·</i><span>Weather seed ${escapeHtml(next.weatherSeed)}, ${escapeHtml(next.difficulty)}</span></li><li><i>·</i><span>${next.cargo} kg of cargo, ${escapeHtml(aircraftById(next.aircraft).name)} recommended</span></li></ul>
          <div class="debrief-buttons">
            <button class="primary" data-action="briefing" data-id="${next.id}">Fly next sortie</button>
            <button data-action="campaign">Campaign logbook</button>
          </div>
        </section>
      </main>
    </div>`;
  const canvas = root.querySelector('#debrief-recorder');
  if (canvas && debrief.recorder) {
    const ctx = canvas.getContext('2d');
    drawRecorderGraph(ctx, 0, 0, canvas.width, canvas.height, debrief.recorder, { title: 'Flight recorder, altitude and speed' });
  }
  const diagram = root.querySelector('#landing-diagram');
  if (diagram && landing) drawLandingDiagram(diagram, landing);
  const nextMap = root.querySelector('#next-map');
  if (nextMap) {
    drawWeatherMap(nextMap.getContext('2d'), 0, 0, nextMap.width, nextMap.height, game.campaignWeather ?? game.weatherPreview, {
      dark: false, labels: true, showAirfields: true,
    });
    const mapCtx = nextMap.getContext('2d');
    mapCtx.strokeStyle = 'rgba(13, 59, 69, 0.25)';
    mapCtx.lineWidth = 2;
    mapCtx.strokeRect(1, 1, nextMap.width - 2, nextMap.height - 2);
  }
}

function drawLandingDiagram(canvas, landing) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const water = ctx.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, '#dff8ee');
  water.addColorStop(1, '#b7efe0');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f7e4b4';
  ctx.fillRect(30, h / 2 - 24, w - 50, 48);
  ctx.fillStyle = '#4a525a';
  ctx.fillRect(46, h / 2 - 17, w - 82, 34);
  ctx.fillStyle = 'rgba(255, 250, 232, 0.9)';
  for (let i = 0; i < 6; i += 1) ctx.fillRect(52, h / 2 - 14 + i * 5, 12, 2.4);
  for (let i = 0; i < 8; i += 1) ctx.fillRect(76 + i * 36, h / 2 - 1, 20, 2);
  const x = 46 + Math.max(0, Math.min(1, landing.along / 800)) * (w - 82);
  const y = h / 2 + Math.max(-1, Math.min(1, landing.lateral / 16)) * 12;
  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff8e8';
  ctx.lineWidth = 2;
  ctx.stroke();
  const papiColors = ['#fffdf2', '#fffdf2', '#ff5340', '#ff5340'];
  papiColors.forEach((color, index) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(38, h / 2 - 18 + index * 11, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(13, 59, 69, 0.8)';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.fillText(`Touchdown ${Math.max(0, Math.round(landing.along))} m past the threshold, ${Math.round(landing.lateral)} m off centre`, 10, 14);
  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath();
  ctx.arc(10, h - 10, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(13, 59, 69, 0.7)';
  ctx.font = '600 8px system-ui, sans-serif';
  ctx.fillText('touchdown point, PAPI four lights left of the threshold', 18, h - 7);
}

export function renderBriefing(game, sortie, root) {
  const campaign = game.campaign;
  const spec = aircraftById(game.selectedAircraft ?? sortie.aircraft);
  const plan = planFuel(sortie, spec, refitEffects(game.hangar));
  const difficulty = game.difficulty ?? 'Normal';
  const objectives = sortie.type === 'medevac' ? 'Land at Pelican Cay, then fly the rings home' : `${sortie.rings} rings then land at ${FIELD_BY_ID.get(sortie.land).name}`;
  const aircraftOptions = AIRCRAFT.map((candidate) => `
    <button class="choice ${candidate.id === spec.id ? 'selected' : ''}" data-action="choose-aircraft" data-id="${candidate.id}">
      <b>${escapeHtml(candidate.name)}</b><em>${Math.round(mpsToKnots(candidate.cruise))} kt, ${candidate.cargo} kg</em>
    </button>`).join('');
  const difficultyOptions = ['Easy', 'Normal', 'Hard'].map((level) => `
    <button class="choice ${level === difficulty ? 'selected' : ''}" data-action="choose-difficulty" data-id="${level}">${level}</button>`).join('');
  root.innerHTML = `
    <div class="briefing-modal">
      <div class="briefing-card">
        <header>
          <span class="eyebrow">${sortie.code} BRIEFING</span>
          <h2>${escapeHtml(sortie.title)}</h2>
          <p>${escapeHtml(sortie.brief)}</p>
        </header>
        <div class="briefing-grid">
          <div class="briefing-left">
            <div class="brief-line"><span>OBJECTIVES</span><b>${escapeHtml(objectives)}</b></div>
            <div class="brief-line"><span>WEATHER</span><b>${escapeHtml(sortie.difficulty)} front, seed ${escapeHtml(sortie.weatherSeed)}</b></div>
            <div class="brief-line"><span>TIME LIMIT</span><b>${formatTime(sortie.timeLimit)}</b></div>
            <div class="brief-line"><span>CARGO</span><b>${sortie.cargo} kg</b></div>
            <div class="brief-line"><span>FLIGHT TIP</span><b>${escapeHtml(sortie.tips)}</b></div>
            <div class="aircraft-choices"><span>CHOOSE AIRCRAFT</span><div class="choice-row">${aircraftOptions}</div></div>
            <div class="aircraft-choices"><span>DIFFICULTY</span><div class="choice-row">${difficultyOptions}</div></div>
          </div>
          <div class="briefing-right">
            <div class="fuel-panel">
              <span class="eyebrow">FUEL PLANNER</span>
              <div class="fuel-row"><span>Route</span><b>${(plan.distance / 1000).toFixed(1)} km</b></div>
              <div class="fuel-row"><span>Cruise time</span><b>${formatTime(plan.cruiseTime)}</b></div>
              <div class="fuel-row"><span>Trip burn</span><b>${plan.tripBurn.toFixed(1)} L</b></div>
              <div class="fuel-row"><span>Reserve</span><b>${plan.reserve.toFixed(1)} L</b></div>
              <div class="fuel-row"><span>Loaded</span><b>${plan.loaded.toFixed(0)} L</b></div>
              <div class="fuel-row"><span>Bingo</span><b>${plan.bingo.toFixed(0)} L</b></div>
              <div class="fuel-row"><span>Divert</span><b>${plan.divertField ? `${plan.divertField.name}, ${plan.divertFuel.toFixed(0)} L` : 'none'}</b></div>
              <div class="fuel-status ${plan.feasible ? 'ok' : 'short'}">${plan.feasible ? `Fuel covers the route with ${plan.margin.toFixed(0)} L to spare` : `Short by ${(plan.required - plan.loaded).toFixed(0)} L, call the divert`}</div>
            </div>
            <div class="medal-hint">
              <span class="eyebrow">HANGAR BONUSES</span>
              <p>${refitEffects(game.hangar).thrust ? `Engine tune plus ${Math.round(refitEffects(game.hangar).thrust * 100)} percent thrust. ` : ''}${refitEffects(game.hangar).auxFuel ? `${refitEffects(game.hangar).auxFuel} litres extra fuel. ` : ''}${refitEffects(game.hangar).radar ? 'Weather radar fitted. ' : ''}${game.hangar.owned.size} of 18 refits fitted.</p>
            </div>
          </div>
        </div>
        <footer>
          <button class="primary" data-action="start" data-id="${sortie.id}">Start sortie</button>
          <button data-action="campaign">Back to logbook</button>
          <span class="seed">Seeded weather ${escapeHtml(sortie.weatherSeed)}, wallet $${campaign.wallet.toLocaleString('en-US')}</span>
        </footer>
      </div>
    </div>`;
}

export function renderHelp(root) {
  const rows = controlHints().map(([key, text]) => `<div class="help-row"><kbd>${escapeHtml(key)}</kbd><span>${escapeHtml(text)}</span></div>`).join('');
  root.innerHTML = `
    <div class="help-card">
      <header><h2>How to fly the post</h2><p>Keyboard and mouse, desktop browser. Chase, cockpit and tower views with C.</p></header>
      <div class="help-grid">${rows}</div>
      <div class="help-notes">
        <p><b>Rings</b> are flown in order. <b>Drops</b> need Space over the target and low enough. <b>Water drops</b> need a scoop below 30 metres over the lagoon first.</p>
        <p><b>PAPI</b> shows four lights. Two white and two red is the three degree path. <b>Bingo</b> is the fuel to reach the alternate plus reserve, and V declares the divert.</p>
        <p><b>Views</b> cycle chase, cockpit and tower. The cockpit has eight live gauges and the glidepath bars.</p>
      </div>
      <footer><button data-action="close-help">Close</button></footer>
    </div>`;
}

export function renderPause(game, root) {
  root.innerHTML = `
    <div class="pause-card">
      <h2>Paused</h2>
      <p>${game.mission ? escapeHtml(game.mission.sortie.title) : 'No sortie in the air'}</p>
      <div class="pause-buttons">
        <button class="primary" data-action="resume">Resume</button>
        <button data-action="help">Controls</button>
        <button data-action="restart">Restart sortie</button>
        <button data-action="campaign">Campaign logbook</button>
      </div>
    </div>`;
}

export function renderLoading(root) {
  root.innerHTML = '<div class="loading-card"><b>HARMATTAN POST</b><span>Warming the engine</span></div>';
}
