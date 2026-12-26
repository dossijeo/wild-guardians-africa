import {dueCinematicAct} from 'game/src/app/campaign-cinematics.js';

const relevant = new Set([
  'VillageFounded', 'NightStarted', 'RaidSpawned', 'RaidWaveSpawned', 'RaidEnded',
  'BlessingThreatened', 'BlessingDestroyed', 'Dawn', 'AwakeningReady',
  'BlessingApplied', 'AgriculturalEventApplied', 'CampaignWon', 'GameOver', 'PostgameStarted',
]);

function dawnVariant(game) {
  const summary = game.awakenings?.history?.at(-1);
  if (!summary?.facts || summary.day !== game.completedNights) return 0;
  const {losses, exposed, threat} = summary.facts;
  if (losses >= 2 || (losses && losses * 4 >= exposed)) return 2;
  if (exposed > 0 && threat >= 1 && losses === 0 && summary.defense > 0) return 3;
  return summary.positive >= 18 ? 4 : 1;
}

// The command reply, not the retained campaign log, owns these facts.
// Never let the cinematic query initialize progress on the simulation object.
export function musicPublication(game, events, sequence, starting) {
  const facts = [];
  if (!starting) for (const event of events) {
    const {type, raidFacts} = event;
    if (!relevant.has(type)) continue;
    let id = event.id ?? '', value = 0;
    if (type === 'VillageFounded') id = event.targetId ?? id;
    if (type === 'RaidSpawned') id = raidFacts?.id ?? id;
    if (type === 'RaidWaveSpawned' && raidFacts?.id)
      id = raidFacts.id + ':' + raidFacts.waveIndex;
    if (type === 'AgriculturalEventApplied' && event.targets?.length) {
      if (['favorable', 'fertile', 'season'].includes(event.kind)) value = 1;
      if (['frost', 'plague'].includes(event.kind)) value = -1;
    }
    if (type === 'Dawn') value = dawnVariant(game);
    facts.push([type, String(id), value]);
  }
  const {completedNights, postgame, result, pauses, cinematicSeenAct} = game;
  return {sequence, starting, facts, postgame:!!postgame,
    blessed:(game.awakenings?.total ?? 0) > 0,
    ready:game.awakenings?.progress >= 100,
    act:dueCinematicAct({completedNights, postgame, result, pauses, cinematicSeenAct})};
}
