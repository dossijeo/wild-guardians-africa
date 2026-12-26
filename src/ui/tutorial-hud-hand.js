import {awakeningHudState} from './awakening-hud.js';
import {agriculturalGuidePlant} from '../tutorial/agricultural-guide.js';
export function tutorialHudHandTarget(state,message,toolKind=null,toolSpell=null){
 if(state.result||state.pauses.some(p=>['menu','hiring','hidden','context-lost'].includes(p)))return null;
 if(message?.id==='magic.awakening')return toolKind!=='awakening'&&awakeningHudState(state).available?'energy':null;
 if(state.day!==1||state.tutorial.basicSkipped)return null;
 if(['magic.growth','magic.multiply'].includes(message?.id)){const kind=message.id.slice(6);return state.raid||!agriculturalGuidePlant(state,kind)||toolKind==='spell'&&toolSpell===kind?null:'magic'}
 const step=state.tutorial.step;message??=state.tutorial.guideAfterAuto?.includes('basic.'+step)?{id:'basic.'+step}:null;
 if(!message||!['center','plant'].includes(step)||message.id!=='basic.'+step||toolKind===step)return null;
 if(state.tutorial.dismissed?.includes(message.id+':')&&!state.tutorial.guideAfterAuto?.includes(message.id))return null;
 return step==='center'?'build':'grow';
}
// Guardian's 3D arm points to this real HUD rectangle. No separate bitmap hand
// is drawn, so there is only one visible pointing gesture.
export class TutorialHudGuide{
 constructor(stage){this.stage=stage;this.hud=null;this.visible=false;this.rect=null;this.unregister=null}
 bindHud(){const hud=this.stage.wildHud;if(!hud?.layer)return;if(this.hud===hud&&this.unregister)return;this.unregister?.();this.hud=hud;this.unregister=hud.layer('hand',()=>this.place())}
 show(id){this.bindHud();this.target=id;this.place()}
 place(){const id=this.target,rect=id?this.hud?.rect(id):null;this.visible=!!rect?.width&&!!rect?.height&&!document.hidden;this.rect=this.visible?rect:null}
 dispose(){this.unregister?.();this.visible=false;this.rect=null;this.hud?.invalidate()}
}
