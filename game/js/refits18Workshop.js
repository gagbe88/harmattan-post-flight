// Eighteen hangar refits bought with sortie earnings. Every refit has a real number behind it, read
// by the flight model, the damage model, the fuel planner, the PAPI display, the minimap or the
// mission scoring. The workshop card grid and the purchase check both read this table.

export const REFITS = [
  { id: 'floats', name: 'Reinforced floats', cost: 900, icon: 'float', blurb: 'Fiberglass skid plates and extra bulkheads.', effect: { gearProtection: 0.35 } },
  { id: 'tune', name: 'Engine tune', cost: 1200, icon: 'engine', blurb: 'Lean mixture and a clean injector stack.', effect: { thrust: 0.09 } },
  { id: 'balance', name: 'Prop balance', cost: 700, icon: 'prop', blurb: 'Static balance and a new spinner cone.', effect: { propProtection: 0.4 } },
  { id: 'spar', name: 'Wing spar brace', cost: 1400, icon: 'wing', blurb: 'A second spar strap through both wings.', effect: { wingProtection: 0.3 } },
  { id: 'servo', name: 'Tail servo', cost: 1100, icon: 'tail', blurb: 'A faster elevator and rudder servo pack.', effect: { tailAuthority: 0.16 } },
  { id: 'injector', name: 'Fuel injectors', cost: 1000, icon: 'fuel', blurb: 'Even burn across both tanks.', effect: { burn: 0.12 } },
  { id: 'auxtank', name: 'Auxiliary tank', cost: 1500, icon: 'tank', blurb: 'Forty litres more in the rear bay.', effect: { auxFuel: 40 } },
  { id: 'brakes', name: 'Bigger brakes', cost: 850, icon: 'brake', blurb: 'Wider discs and a firmer pedal.', effect: { brakes: 0.25 } },
  { id: 'glide', name: 'Glideslope receiver', cost: 950, icon: 'glide', blurb: 'Drives the cockpit glidepath bars.', effect: { glideslope: 1 } },
  { id: 'radar', name: 'Weather radar', cost: 1600, icon: 'radar', blurb: 'Fronts drawn on the minimap.', effect: { radar: 1 } },
  { id: 'tires', name: 'Storm tires', cost: 800, icon: 'tire', blurb: 'Deep tread for wet coral and salt dirt.', effect: { grip: 0.3 } },
  { id: 'cargo', name: 'Cargo pod', cost: 1300, icon: 'cargo', blurb: 'Sixty kilograms more under the belly.', effect: { cargo: 60 } },
  { id: 'lights', name: 'Night lights', cost: 750, icon: 'light', blurb: 'Brighter beacons and runway edge lamps.', effect: { beacon: 0.6 } },
  { id: 'pitot', name: 'Heated pitot', cost: 600, icon: 'pitot', blurb: 'A clean airspeed reading in rain.', effect: { pitot: 1 } },
  { id: 'medical', name: 'Medical kit', cost: 900, icon: 'medical', blurb: 'Stretcher, oxygen and a warmer bag.', effect: { medevac: 0.2 } },
  { id: 'firetank', name: 'Fire tank', cost: 1450, icon: 'fire', blurb: 'A bigger scoop and a longer drop.', effect: { fireTank: 0.3 } },
  { id: 'radio', name: 'Long range radio', cost: 1000, icon: 'radio', blurb: 'A divert call at any range.', effect: { radio: 1 } },
  { id: 'hoist', name: 'Rescue hoist', cost: 1250, icon: 'hoist', blurb: 'A wider flare and winch envelope.', effect: { hoist: 0.3 } },
];

export const REFIT_BY_ID = new Map(REFITS.map((refit) => [refit.id, refit]));

export function createHangar(owned = []) {
  return { owned: new Set(owned) };
}

/** The summed effect values of every owned refit, the object the other modules read. */
export function refitEffects(hangar) {
  const total = {};
  for (const refit of REFITS) {
    if (!hangar.owned.has(refit.id)) continue;
    for (const [key, value] of Object.entries(refit.effect)) {
      total[key] = (total[key] ?? 0) + value;
    }
  }
  return total;
}

export function refitOwned(hangar, id) {
  return hangar.owned.has(id);
}

export function refitCost(id) {
  return REFIT_BY_ID.get(id)?.cost ?? 0;
}

/** Buys a refit if it is not owned and the wallet covers it. Returns the new wallet and a message. */
export function buyRefit(hangar, wallet, id) {
  const refit = REFIT_BY_ID.get(id);
  if (!refit) return { ok: false, wallet, message: 'No such refit' };
  if (hangar.owned.has(id)) return { ok: false, wallet, message: `${refit.name} already fitted` };
  if (wallet < refit.cost) return { ok: false, wallet, message: `Need $${refit.cost - wallet} more` };
  hangar.owned.add(id);
  return { ok: true, wallet: wallet - refit.cost, message: `${refit.name} fitted` };
}

export function refitCount(hangar) {
  return hangar.owned.size;
}

export function refitList(hangar) {
  return REFITS.map((refit) => ({ ...refit, owned: hangar.owned.has(refit.id) }));
}

export function refitSummary(hangar) {
  const effects = refitEffects(hangar);
  const lines = [];
  if (effects.thrust) lines.push(`Thrust plus ${Math.round(effects.thrust * 100)} percent`);
  if (effects.burn) lines.push(`Burn minus ${Math.round(effects.burn * 100)} percent`);
  if (effects.auxFuel) lines.push(`${effects.auxFuel} litres extra`);
  if (effects.gearProtection) lines.push(`Gear damage minus ${Math.round(effects.gearProtection * 100)} percent`);
  if (effects.wingProtection) lines.push(`Wing damage minus ${Math.round(effects.wingProtection * 100)} percent`);
  if (effects.brakes) lines.push(`Braking plus ${Math.round(effects.brakes * 100)} percent`);
  return lines;
}

/** The refits that change a particular sortie's numbers, used by the briefing card. */
export function refitsForSortie(hangar, sortie) {
  const relevant = [];
  if (sortie.type === 'fire') relevant.push('firetank', 'auxtank');
  if (sortie.type === 'medevac' || sortie.type === 'sar') relevant.push('medical', 'hoist');
  if (sortie.type === 'ferry' || sortie.type === 'storm') relevant.push('injector', 'auxtank', 'radio');
  if (sortie.type === 'shortfield' || sortie.type === 'night') relevant.push('brakes', 'lights', 'tires');
  if (sortie.type === 'race') relevant.push('tune', 'balance');
  return relevant.filter((id) => hangar.owned.has(id)).map((id) => REFIT_BY_ID.get(id));
}
