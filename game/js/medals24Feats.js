// Twenty four feats and medals, checked against the campaign record. The campaign screen shows the
// whole row, lit for the ones earned, and the debrief names the ones a sortie has just unlocked.

export const MEDALS = [
  { id: 'first', name: 'First Post', glyph: '✉', blurb: 'Complete your first sortie', check: (c) => c.stats.sorties >= 1 },
  { id: 'regular', name: 'Lagoon Regular', glyph: '◆', blurb: 'Complete three sorties', check: (c) => c.stats.sorties >= 3 },
  { id: 'veteran', name: 'Delta Veteran', glyph: '★', blurb: 'Complete six sorties', check: (c) => c.stats.sorties >= 6 },
  { id: 'hand', name: 'Harmattan Hand', glyph: '✈', blurb: 'Complete all twelve sorties', check: (c) => c.stats.sorties >= 12 },
  { id: 'ring10', name: 'Ring Runner', glyph: '◎', blurb: 'Fly through ten rings', check: (c) => c.stats.rings >= 10 },
  { id: 'ring30', name: 'Slalom Ace', glyph: '❖', blurb: 'Fly through thirty rings', check: (c) => c.stats.rings >= 30 },
  { id: 'ring60', name: 'Ringmaster', glyph: '⬢', blurb: 'Fly through sixty rings', check: (c) => c.stats.rings >= 60 },
  { id: 'greaser', name: 'Greaser', glyph: '●', blurb: 'Grade a landing at 80 or better', check: (c) => c.stats.bestLanding >= 80 },
  { id: 'centre', name: 'Centreline Saint', glyph: '▣', blurb: 'Grade a landing at 92 or better', check: (c) => c.stats.bestLanding >= 92 },
  { id: 'airdrop', name: 'Airdrop Ace', glyph: '▤', blurb: 'Complete the Saltpan parcel drop', check: (c) => Boolean(c.completed[4]) },
  { id: 'medevac', name: 'Medevac Heart', glyph: '♥', blurb: 'Complete the Pelican Cay medevac', check: (c) => Boolean(c.completed[3]) },
  { id: 'fire', name: 'Firefighter', glyph: '☂', blurb: 'Make two water drops on one sortie', check: (c) => c.stats.maxFireDrops >= 2 },
  { id: 'parcel', name: 'Parcel Perfect', glyph: '✧', blurb: 'Drop a parcel within thirty metres', check: (c) => c.stats.bestDropAccuracy !== null && c.stats.bestDropAccuracy <= 30 },
  { id: 'flare', name: 'Flare Finder', glyph: '☀', blurb: 'Drop a flare within sixty metres', check: (c) => c.stats.bestFlareAccuracy !== null && c.stats.bestFlareAccuracy <= 60 },
  { id: 'rival', name: 'Rival Beater', glyph: '➤', blurb: 'Beat the rival courier', check: (c) => c.stats.racesWon >= 1 },
  { id: 'divert', name: 'Fuel Manager', glyph: '⛽', blurb: 'Declare a divert and land safely', check: (c) => c.stats.diverts >= 1 },
  { id: 'clean', name: 'Clean Sheet', glyph: '✓', blurb: 'Finish a sortie with no damage', check: (c) => c.stats.damageFree >= 1 },
  { id: 'hangar', name: 'Hangar Hand', glyph: '⚙', blurb: 'Fit six hangar refits', check: (c) => c.stats.refits >= 6 },
  { id: 'workshop', name: 'Workshop Master', glyph: '⚒', blurb: 'Fit all eighteen refits', check: (c) => c.stats.refits >= 18 },
  { id: 'night', name: 'Night Owl', glyph: '☾', blurb: 'Land on the night beacon run', check: (c) => c.stats.nightLandings >= 1 },
  { id: 'storm', name: 'Storm Sailor', glyph: '☁', blurb: 'Complete the storm front crossing', check: (c) => Boolean(c.completed[7]) },
  { id: 'plateau', name: 'Plateau Pilot', glyph: '⛰', blurb: 'Complete the Plateau Gate short field', check: (c) => Boolean(c.completed[9]) },
  { id: 'dust', name: 'Dust Devil', glyph: '✶', blurb: 'Complete the final harmattan evacuation', check: (c) => Boolean(c.completed[12]) },
  { id: 'postmaster', name: 'Postmaster', glyph: '♛', blurb: 'Complete every sortie in the logbook', check: (c) => Object.keys(c.completed).length >= 12 },
];

export function earnedMedals(campaign) {
  return MEDALS.filter((medal) => {
    try {
      return medal.check(campaign);
    } catch {
      return false;
    }
  });
}

export function medalRows(campaign) {
  return MEDALS.map((medal) => ({
    ...medal,
    earned: medal.check(campaign),
  }));
}

export function newMedalsFor(campaign, before) {
  const beforeIds = new Set(before.map((medal) => medal.id));
  return earnedMedals(campaign).filter((medal) => !beforeIds.has(medal.id));
}

export function medalCount(campaign) {
  return earnedMedals(campaign).length;
}
