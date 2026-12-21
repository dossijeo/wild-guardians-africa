import {farmCue} from './farm-cues.mjs';

const cues={RaidSpawned:'game_attack_alert',RaidEnded:'game_attack_over',SpellActivated:'spirit_power_activate',
 WorkerHit:'npc_hit',WorkerIncapacitated:'npc_fall',
 GuardianMagicHit:'beast_take_damage',RepairApplied:'build_repair',BlessingApplied:'spirit_power_activate'};
const build={empalizada:'build_wood',adobe:'build_adobe',reforzado:'build_adobe',piedra:'build_stone'};
const hits={zarzas:'wall_hit_thorns',empalizada:'wall_hit_wood',adobe:'wall_hit_adobe',
 reforzado:'wall_hit_reinforced_adobe',piedra:'wall_hit_stone'};
export function defenseCues(events,s){
 const sounds=new Set();
 for(const event of events??[]){
  let cue=cues[event.type] ?? farmCue(event);
  if(event.type==='WallChainBuilt'&&event.count>0)cue=build[event.material]??'build_place';
  if(event.type==='StructureHit'||event.type==='StructureRuined'){
   const v=s.structures.find(x=>x.id===event.targetId);
   if(v?.kind==='wall')cue=event.type==='StructureRuined'?'wall_collapse_full':hits[v.material];
  }
  if(cue)sounds.add(cue);
  if(event.type==='WorkerIncapacitated')sounds.add('game_farmer_hurt');
  if(event.type==='WorkerHit'||event.type==='WorkerIncapacitated')sounds.add('beast_hit_character');
 }
 return [...sounds];
}
