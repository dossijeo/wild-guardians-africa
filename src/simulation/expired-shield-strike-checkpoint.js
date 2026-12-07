import {copyNativeShieldWorld} from '../world/native-shield-world.js';
import {spellRadius} from './game.js';
import {nativeCropRouteSubject,nativeShelteredShieldCropRaid,savedRaidStrike} from './raids.js';

export function copyExpiredShieldStrike(value,spatialState){
 const {version,actorId,attackId,bodyId,targetId,strikeStartedAt,expiredAt}=value??{};
 const {spell,polygonId}=copyNativeShieldWorld(value,4);
 if(version!==1||![actorId,attackId,bodyId,targetId].every(id=>Number.isSafeInteger(id)&&id>0)||
    !Number.isFinite(strikeStartedAt)||strikeStartedAt<0||!Number.isFinite(expiredAt)||expiredAt<strikeStartedAt||
    spell.remaining!==0||spell.radius!==spellRadius('shield')||
    !/^spell-[1-9]\d*$/.test(spell.id)||
    spatialState&&(!Number.isSafeInteger(spatialState.nextPolygonId)||polygonId>=spatialState.nextPolygonId||
     !Array.isArray(spatialState.polygons)||spatialState.polygons.some(polygon=>polygon.id===polygonId)))
  throw Error('Invalid expired Shield strike checkpoint');
 return Object.freeze({version,actorId,attackId,bodyId,targetId,strikeStartedAt,expiredAt,spell,polygonId});
}

export function expiredShieldStrikeSubject(state,animal,cut){
 const saved=savedRaidStrike(animal);
 if(!saved||!nativeShelteredShieldCropRaid(state,animal)||state.spells.some(spell=>spell.id===cut.spell.id)||
    state.elapsed<cut.expiredAt||cut.strikeStartedAt>state.elapsed-(saved.duration-saved.remaining)+1e-8||
    cut.expiredAt>=cut.strikeStartedAt+saved.duration||
    animal.id!=='animal-'+cut.actorId||saved.attackId!==cut.attackId||saved.attackId>=state.sequence||
    animal.targetId!=='plant-'+cut.targetId||animal.approachShieldId!==cut.spell.id||
    animal.x!==Math.fround(animal.approach?.x)||animal.z!==Math.fround(animal.approach?.z)||
    Math.abs(Math.hypot(animal.approach.x-cut.spell.x,animal.approach.z-cut.spell.z)-(cut.spell.radius+animal.radius+.1))>1e-8||
    state.events.some(event=>event.attackId===animal.attackId&&['AnimalLogicalHit','AnimalLogicalMiss'].includes(event.type)))
  return null;
 const subject=nativeCropRouteSubject(state,animal,null,{mode:3,strike:saved,shieldContact:cut.spell,shieldPolygon:cut.polygonId,shieldExpired:true});
 if(!subject||subject.purpose||Math.hypot(subject.target.x-cut.spell.x,subject.target.z-cut.spell.z)>cut.spell.radius||
    state.spells.some(spell=>spell.kind==='shield'&&Math.hypot(spell.x-subject.target.x,spell.z-subject.target.z)<=spell.radius))return null;
 return subject;
}

export function validateExpiredShieldStrike(state,value,spatialState){
 const cut=copyExpiredShieldStrike(value,spatialState);
 if(!expiredShieldStrikeSubject(state,state.raid?.animals[0],cut))
  throw Error('Expired Shield strike differs from the saved raid');
 return cut;
}
