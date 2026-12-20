import {translate} from './wild-ui/sheets.js';
import {RAID_NOTICE_TEXT} from '../simulation/raid-notice.js';

export function eventCardSpec(message){
 const text=message.text;
 const awakening={
  'awakening-ready':{title:'Despertar disponible',urgent:false},
  'awakening-day':{title:'La tierra despierta',urgent:false},
  'awakening-applied':{title:'Bendición permanente',urgent:false},
  'awakening-threat':{title:'Magia bajo amenaza',urgent:true},
  'awakening-lost':{title:'Bendición perdida',urgent:true}
 }[message.category];
 if(awakening)return {asset:'magic_icon',icon:11,...awakening};
 if(text===RAID_NOTICE_TEXT)return {icon:2,title:'Incursión',urgent:true};
 if(text.startsWith('La reparación'))return {icon:8,title:'Reparación cancelada',urgent:true};
 if(/^(Cayó|El sol vuelve|Faltan recursos)/.test(text))return {icon:5,title:'El poblado necesita ayuda',urgent:true};
 for(const title of ['Estrés nocturno','Plaga','Noche favorable','Suelo fértil','Buena temporada'])if(text.startsWith(title))return {icon:title==='Suelo fértil'?1:0,title,urgent:['Estrés nocturno','Plaga'].includes(title)};
 return {icon:11,title:'Aviso del poblado',urgent:false};
}
export function eventCardDetail(message,compactUrgent=false){
 if(!compactUrgent)return message.text;
 const wall=/muralla/i.test(message.text);
 if(message.category==='awakening-threat')return wall?'¡Muralla mágica bajo ataque!':'¡Fuente mágica bajo ataque!';
 if(message.category==='awakening-lost')return wall?'Muralla perdida; su protección cesa.':'Fuente perdida; su influencia cesa.';
 return message.text;
}
export class EventCards{
 constructor(stage,assets,{onVisit,onDismiss}){
  this.cards=new Map();this.hud=stage.wildHud;
  this.onVisit=onVisit;this.onDismiss=onDismiss;
  this.unregister=this.hud.layer('events',ctx=>this.draw(ctx));
 }
 get urgent(){return [...this.cards.values()].some(card=>card.spec.urgent);}
 render(messages,lifetime,now,{compactUrgent=false}={}){
  this.cards.clear();
  for(const message of messages)this.cards.set(message.id,{
   spec:eventCardSpec(message),detail:translate(eventCardDetail(message,compactUrgent)),life:lifetime.remaining(message.id,now)
  });
 }
 draw({w,h,put,aw}){
  const width=Math.min(278,w-aw-39);
  let y=this.hud.noticeTop();
  for(const [key,{spec,detail,life}] of this.cards){
   const height=Math.max(63,39+Math.ceil(detail.length*6.9/Math.max(1,width-90))*15);
   if(y+height>h-8)break;
   const id='notice-'+key;
   put({id,kind:'notice',x:12,y,w:width,h:height,label:translate(spec.title),detail,danger:spec.urgent,
    image:spec.asset??'event'+spec.icon,action:()=>this.onVisit(key)});
   put({id:id+'-close',kind:'dismiss',x:width-32,y:y+height/2-22,w:44,h:44,aria:translate('Cerrar aviso'),action:()=>this.onDismiss(key)});
   put({id:id+'-life',kind:'progress',x:60,y:y+height-7,w:width-92,h:3,value:life});
   y+=height+6;
  }
 }
 dispose(){this.unregister();this.cards.clear();}
}
