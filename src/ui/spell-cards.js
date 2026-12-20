import {BALANCE as B} from '../simulation/balance.js';
import {permission,spellUnlocked} from '../simulation/rules.js';
import {attackGestureActive} from '../simulation/guardian-combat.js';
export const SPELL_UNLOCK_LABELS=Object.freeze({attack:'Disponible desde la noche 1',shield:'Disponible desde la noche 1',growth:'Disponible desde el día 1',multiply:'Disponible desde el día 1'});
export function spellCardStatus(state,spec){
  const locked=!spellUnlocked(state,spec.id),cooldown=spec.id==='shield'?Math.max(0,state.cooldowns.shield??0):0,gesture=spec.id==='attack'&&attackGestureActive(state),allowed=permission(state,spec.id);
  return {disabled:locked||cooldown>0||gesture||!allowed,label:locked?SPELL_UNLOCK_LABELS[spec.id]:cooldown>0?'Recargando':gesture?'Terminando el ataque':!allowed?'No disponible ahora':'',cooldown,ratio:spec.id==='shield'&&spec.cooldown_seconds?cooldown/spec.cooldown_seconds*100:0};
}

export function spellPanel(rules,select){
 return {
   cards:B.spells.map((spec,i)=>{
    const status=spellCardStatus(rules,spec);
    const detail=spec.id==='attack'?'Impacto · encadena ataques':spec.duration_seconds+' s · '+(spec.id==='shield'?'recarga '+spec.cooldown_seconds+' s':'una planta · sin recarga');
    return {id:'spell-'+spec.id,image:'/content/spell-'+i+'.svg',label:spec.name,disabled:status.disabled,
     detail:status.cooldown>0?Math.ceil(status.cooldown-1e-9)+' s':status.label||detail,
     action:seconds=>select(spec.id,seconds)};
   }),
   body:'Crecimiento y Multiplicar: toca una planta. Escudo: toca el terreno. Ataque: toca una bestia activa. Cada aplicación mantiene la selección diez segundos.'

 };
}
