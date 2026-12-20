import {hiringConfirmation} from '../hiring-confirmation.js';
import {NPC_TYPES} from '../native-hud.js';
import {PROFILES} from '../../simulation/workforce.js';
import {drawLoadingFrame} from '../loading-frame.js';
import {panel,gradient,text,diamond,ivory,gold,ink} from './skin.js';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const hhmm=minute=>`${String(Math.floor(minute/60)%24).padStart(2,'0')}:${String(Math.floor(minute%60)).padStart(2,'0')}`;
const tr=value=>globalThis.WildGuardiansLanguage?.translate?.(String(value))??String(value);
const locale=()=>globalThis.WildGuardiansLanguage?.locale?.()??'es-ES';
const fmt=value=>Number(value).toLocaleString(locale());

function paragraph(c,{w,h,copy,size=15,color=ink}){
 let rows;
 do{
  rows=[''];c.font='700 '+size+'px Banga,sans-serif';
  for(const word of copy.split(/\s+/)){
   const line=(rows.at(-1)+' '+word).trim();
   if(rows.at(-1)&&c.measureText(line).width>w-4)rows.push(word);
   else rows[rows.length-1]=line;
  }
  if(rows.length*size*1.18<=h||size<=10)break;
  size-=.5;
 }while(true);
 const dy=Math.min(size*1.18,h/rows.length);
 rows.forEach((s,i)=>text(c,s,w/2,h/2+dy*(i-(rows.length-1)/2),size,color,w-4));
}

const amber='#ac551a',walnut='#502511';
function disc(c,x,y,r,color){
 c.beginPath();c.arc(x,y,Math.max(0,r),0,Math.PI*2);c.fillStyle=color;c.fill();
}
function wood(c,w,h,green=false){
 const colors=green?['#c2e061','#659521','#38621e','#214011']:['#c47a36','#924617','#692e11','#441e10'];
 panel(c,w,h,1,'#371909',h*.37);
 panel(c,w,h,3,gradient(c,0,h,[ivory,'#d68a2d','#854212','#e9ad50']),h*.34);
 panel(c,w,h,5,gradient(c,0,h,colors),h*.30);
 c.save();c.clip();c.lineWidth=1.1;
 for(let i=1;i<8;i++){
  const y=h*i/8;c.beginPath();c.moveTo(0,y);
  c.bezierCurveTo(w*.37,y-6,w*.6,y+5,w,y-3);
  c.strokeStyle=i%2?'#43150726':'#ffeea61c';c.stroke();
 }
 c.restore();
}
function guide(c,{w,h,copy,size}){
 const rows=copy.split(/(?<=\.)\s+/);
 const dy=h/rows.length;
 for(const [i,line] of rows.entries()){
  c.save();c.translate(0,i*dy);
  if(i%2===0)panel(c,w,dy,1,'#a65b1c1c',9);
  diamond(c,12,dy/2,6,amber);diamond(c,12,dy/2,2,gold);
  c.translate(24,0);
  paragraph(c,{w:w-34,h:dy,copy:line,size,color:walnut});c.restore();
 }
}
function paper(c,{w,h,edge},frame){
 const inset=edge*.32;
 c.save();c.translate(inset,inset);
 const width=w-2*inset,height=h-2*inset;
 panel(c,width,height,0,'#edc589',9);
 if(frame?.frame_center)c.drawImage(frame.frame_center,0,0,width,height);
 c.restore();
 if(frame)drawLoadingFrame(c,w,h,frame,edge);
}
function heading(c,{w,h,title,subtitle}){
 wood(c,w,h);
 for(const x of [h*.38,w-h*.38]){
  diamond(c,x,h/2,h*.13,gold);diamond(c,x,h/2,h*.075,walnut);
 }
 c.shadowColor='#210700';c.shadowBlur=3;c.shadowOffsetY=2;
 text(c,title,w/2,h*.39,h*.47,ivory,w-h*1.22,'center',true);
 text(c,subtitle,w/2,h*.76,Math.min(14,h*.205),gold,w-h);
}
function card(c,{w,h,chosen}){
 const rim=chosen?'#50752e':'#995425';
 panel(c,w,h,0,gradient(c,0,h,[rim,'#733712']),13);
 panel(c,w,h,2,chosen?'#d7f986':'#ffeba4',11);
 panel(c,w,h,4,gradient(c,0,h,chosen?['#fde7a5','#fff5dc','#f3d9a1','#c4d28a']:['#efbc70','#fff1d2','#fae6bd','#e6b974']),9);
 c.save();c.clip();
 for(let i=0;i<2;i++){
  for(let x=3;x<w+10;x+=14){
   const y=i?h-8:8;
   diamond(c,x,y,6,chosen?'#60853399':'#a05a2470');
   diamond(c,x,y,2,'#ffecb4');
  }
 }
 c.restore();
 if(chosen&&w>150&&h>=224){
  const x=w-16,y=17;
  disc(c,x,y,12,'#765221');disc(c,x,y,10,'#4e781b');
  c.beginPath();c.moveTo(x-5,y);c.lineTo(x-1,y+4);c.lineTo(x+5,y-4);
  c.strokeStyle=ivory;c.lineWidth=2.3;c.stroke();
 }
}
function portrait(c,{w},image){
 const r=w/2;
 disc(c,r,r,r,walnut);
 disc(c,r,r,r-2,gradient(c,0,w,['#ffe990','#b6621d','#f1ad32']));
 disc(c,r,r,r*.91,walnut);disc(c,r,r,r*.88,'#ffdfa1');
 if(image){
  c.clip();c.globalCompositeOperation='multiply';
  c.drawImage(image,w*.04,w*.04,w*.92,w*.92);
 }
}
function price(c,{w,h,value},coin){
 const size=Math.min(23,h*.85,w*.2),font=Math.min(h*.65,w*.135,15);
 c.font='700 '+font+'px Banga,sans-serif';
 const left=Math.max(0,(w-c.measureText(value).width-size-5)/2);
 if(coin)c.drawImage(coin,left,(h-size)/2,size,size);
 text(c,value,left+size+4,h/2,font,amber,w-2*left-size-4,'left');
}
function detail(c,{w,h,lines,size}){
 if(lines.length===2&&h>63){
  c.fillStyle='#b573392e';c.beginPath();c.roundRect(2,h*.54,w-4,h*.39,7);c.fill();
 }
 lines.forEach((s,i)=>text(c,s,w/2,(i+.5)*h/lines.length,size,walnut,w-4));
}
function change(c,{w,h,label,disabled}){
 const r=Math.min(w,h)/2-1;
 disc(c,w/2,h/2,r,walnut);
 disc(c,w/2,h/2,r-2,gold);
 disc(c,w/2,h/2,r-4,gradient(c,0,h,disabled?['#bb9771','#906d43']:label==='+'?['#a6c837','#406318']:['#da8035','#883210']));
 text(c,label,w/2,h*.5,r*1.35,ivory,w*.65);
}
function total(c,{w,h,label,value,negative}){
 text(c,label,w/2,h*.31,Math.min(14,h*.32,w*.112),walnut,w-6);
 text(c,value,w/2,h*.74,Math.min(22,h*.46),negative?'#ad2911':ink,w-5);
}
function button(c,{w,h,label,primary,disabled}){
 wood(c,w,h,primary&&!disabled);
 c.shadowColor=ink;c.shadowBlur=2;c.shadowOffsetY=1;
 text(c,label,w/2,h*.5,Math.min(21,h*.42),ivory,w-22);
}

/**
 * Creates a Wild UI hiring sheet. `selection` is mutated by profile id.
 * The host owns focus, modal lifetime, drawing, image loading and error UI.
 */
export function hiringSheet({day,clock,time,additional=false,selection,available,agricultural='',repair=null,confirm,close,refresh}){
 if(!selection||typeof selection!=='object'||typeof confirm!=='function'||typeof close!=='function'||typeof refresh!=='function')throw new TypeError('Invalid hiring sheet callbacks or selection');
 let pending=false,failure='',typing=null,help=false;
 const profileById=new Map(PROFILES.map(p=>[p.id,p]));
 const ended=p=>!!additional&&Number.isFinite(time)&&time>=profileById.get(p.id).end;
 const value=p=>selection[p.id]??0;
 function confirmation(){try{return {...hiringConfirmation(selection,available,additional?{time}:{}),error:''};}catch(error){return {cost:0,count:0,canConfirm:false,message:String(error?.message??error),error:String(error?.message??error)};}}
 function changed(){failure='';refresh();}
 function step(p,delta){typing=null;const n=value(p);if(pending||ended(p)||!Number.isSafeInteger(n)||n<0)return;const next=n+delta;if(!Number.isSafeInteger(next)||next<0)return;selection[p.id]=next;changed();}
 function typeCount(p,event){
  if(pending||ended(p)||event.repeat)return false;
  const {key}=event;
  if(!/^[0-9]$/.test(key)&&key!=='Backspace'&&key!=='Delete'){typing=null;return false;}
  const n=value(p);
  const next=key==='Delete'?0:key==='Backspace'?Math.floor(n/10):(typing===p?n*10:0)+Number(key);
  if(Number.isSafeInteger(next)){selection[p.id]=next;typing=p;changed();}
  return true;
 }
 function clear(){typing=null;if(pending)return;for(const p of NPC_TYPES)selection[p.id]=0;changed();}
 function runConfirm(){if(pending||!confirmation().canConfirm)return;pending=true;failure='';refresh();return Promise.resolve().then(()=>confirm({...selection})).catch(error=>{failure=String(error?.message??error);}).finally(()=>{pending=false;refresh();});}
 function requestRepair(){if(pending||typeof repair!=='function')return;close();return repair();}
 return function draw({w,h,put,now}){
  if(!(w>0&&h>0)||typeof put!=='function')return;
  const width=Math.min(w-6,1040),height=Math.min(h-6,710);
  const x=(w-width)/2,y=(h-height)/2;
  const narrow=width<620&&height>=450,short=height<470,stack=additional&&narrow;
  const edge=clamp(Math.min(width*.127,height*.16),38,108);
  const pad=edge*.47+5,gap=clamp(width*.014,6,16);
  const left=x+pad,inner=width-2*pad;
  const cols=narrow?2:4,rows=4/cols;
  const headerH=clamp(height*.124,42,narrow?60:88),titleWidth=Math.min(490,width*.68,headerH*6.4);
  const footer=(short?90:narrow?126:147)+(stack?40:0);
  const introH=short?26:narrow?50:48;
  const gridY=y+headerH+introH,gridBottom=y+height-pad-footer;
  const cardH=(gridBottom-gridY-(rows-1)*gap)/rows,cardW=(inner-gap*(cols-1))/cols;
  const add=props=>put({kind:'custom',...props});
  add({id:'hiring-frame',x,y,w:width,h:height,image:'hud-frame',edge,paint:paper});
  const title=tr(additional?'Ampliar el equipo':'Contrata tu equipo');
  const subtitle=[tr('Día')+' '+day,clock??'07:05',tr('Tiempo en pausa')].join('   ·   ');
  add({id:'hiring-header',x:(w-titleWidth)/2,y,w:titleWidth,h:headerH,paint:heading,title,subtitle,variant:[title,subtitle]});
  const intro=additional?tr('Contrata más personas para este centro. Pagas solo la parte de su jornada que queda, redondeada hacia arriba.'):(agricultural?tr(agricultural)+' · ':'')+tr(day>1?'Hemos recuperado tu última selección. Puedes ajustarla antes de pagar.':'Elige cuántas personas trabajarán hoy. Ajusta la selección a tu presupuesto.');
  const rules=tr('Los ancianos cobran 30 monedas y los jóvenes 40. Los jóvenes trabajan a ×1,50 de velocidad. Los hombres generan un 20 % más de cosecha por ciclo. Las mujeres trabajan 12 horas frente a las 10 de los hombres: un 20 % más. Ambos sexos cobran lo mismo dentro de cada edad.');
  const copy=intro,info=Math.min(40,introH);
  add({id:'hiring-intro',x:left+(narrow?2:info),y:y+headerH+2,w:inner-info-(narrow?6:info),h:introH-4,paint:paragraph,copy,size:narrow?12:15,variant:copy});
  add({id:'hiring-rules',x:left+inner-info,y:y+headerH+(introH-info)/2,w:info,h:info,label:help?'×':'i',
   aria:help?tr('Cerrar'):rules,copy:rules,paint:change,action(){help=!help;refresh();}});
  if(help){
   add({id:'hiring-explanation',x:left+14,y:gridY,w:inner-28,h:gridBottom-gridY,paint:guide,copy:rules,size:narrow?15:18,variant:rules});
  }else for(const [i,p] of NPC_TYPES.entries()){
   const col=i%cols,row=Math.floor(i/cols),cx=left+col*(cardW+gap),cy=gridY+row*(cardH+gap);
   const count=value(p),disabled=pending||ended(p);
   const place=(id,px,py,pw,ph,paint,props={})=>add({id:'crew-'+id+'-'+i,x:cx+px,y:cy+py,w:pw,h:ph,paint,...props});
   place('card',0,0,cardW,cardH,card,{chosen:count>0});
   const tall=cardH>=224&&cardW>150,compact=cardH<132;
   const size=tall?Math.min(cardW*.65,cardH*.36):Math.min(cardW*.32,cardH*.35);
   const top=tall?19:compact?9:14;
   place('portrait',tall?(cardW-size)/2:7,top,size,size,portrait,{image:'npc_'+p.key});
   const name=tr(p.name),wage=fmt(p.wage)+(locale().startsWith('es')?' / día':' / day');
   const tx=tall?4:size+9,tw=cardW-tx-5,ty=tall?top+size+4:top;
   const line=tall?Math.min(cardH*.095,30):size/2;
   place('name',tx,ty,tw,line,detail,{lines:[name],size:tall?19:14,variant:name});
   place('wage',tx,ty+line,tw,line,price,{image:'coin',value:wage,variant:wage});
   const stats=tr('Ritmo')+' ×'+p.speed.toLocaleString(locale(),{maximumFractionDigits:2})+'  ·  '+tr('Cosecha')+' '+(p.male?'+20 %':tr('base'));
   const shift=ended(p)?(locale().startsWith('es')?'Jornada terminada':'Shift ended'):(additional?clock:hhmm(p.start))+' – '+hhmm(p.end)+(additional?'':'   ·   '+p.shiftMinutes/60+' h');
   const stepH=clamp(cardH*.24,31,48),stepY=cardH-stepH-(compact?7:13);
   const copyY=ty+line*2,copyH=stepY-copyY;
   place('details',tall?9:4,copyY,cardW-(tall?18:8),copyH,detail,{lines:[stats,shift],size:Math.min(tall?13:12,copyH*.41),variant:[stats,shift]});
   const hire='Contratar '+(p.male?'un ':'una ')+p.name.toLowerCase();
   const stepX=Math.max(7,(cardW-stepH*3.3)/2),middle=cardW-2*(stepX+stepH);
   place('minus',stepX,stepY,stepH,stepH,change,{label:'−',aria:tr(hire+' menos'),action:()=>step(p,-1),disabled:disabled||count<=0});
   place('count',stepX+stepH,stepY,middle,stepH,detail,{lines:[String(count)],size:Math.min(26,stepH*.63),disabled,aria:name+' · '+count,action:()=>{typing=null;},key:event=>typeCount(p,event),value:count,variant:count});
   place('plus',cardW-stepX-stepH,stepY,stepH,stepH,change,{label:'+',aria:tr(hire+' más'),action:()=>step(p,1),disabled:disabled||count>=Number.MAX_SAFE_INTEGER});
  }
  const result=confirmation(),budgetH=short?32:narrow?42:56,budgetW=inner/3;
  for(const [i,[id,label,number]] of [['available','Disponible',available],['cost','Coste de hoy',result.cost],['balance','Saldo restante',available-result.cost]].entries()){
   const translated=tr(label),display=fmt(number);
   add({id:'hiring-'+id,x:left+i*budgetW,y:gridBottom+3,w:budgetW,h:budgetH,paint:total,label:translated,value:display,negative:number<0,variant:display});
  }
  const message=tr(failure||result.message),actionsH=short?37:narrow?46:58;
  const actionsY=y+height-pad-actionsH-(stack?40:0),infoY=gridBottom+budgetH+3;
  add({id:'hiring-message',x:left,y:infoY,w:inner,h:actionsY-infoY,paint:paragraph,copy:message,size:short?11:14,color:result.canConfirm&&!failure?walnut:'#8a3011',variant:[message,failure]});
  const actions=[{id:'hireClear',label:tr('Poner a cero'),action:clear,disabled:pending},{id:'hireConfirm',label:tr(additional?'Contratar':'Contratar y empezar'),action:runConfirm,disabled:pending||!result.canConfirm,primary:true}];
  if(additional&&typeof repair==='function')actions.push({id:'hire-repair',label:tr('Solicitar reparación'),action:requestRepair,disabled:pending});
  if(additional)actions.push({id:'close-additional-hiring',label:tr('Cerrar'),action:()=>{if(!pending)close()},disabled:pending});
  if(stack){
   const aw=(inner-gap)/2;
   actions.forEach((a,i)=>add({kind:'button',...a,x:left+(i%2)*(aw+gap),y:actionsY+44*Math.floor(i/2),w:aw,h:40,paint:button}));
   return;
  }
  const area=Math.min(inner-edge*.54,actions.length*302),units=actions.length+.6;
  const base=(area-(actions.length-1)*gap)/units;
  let ax=(w-area)/2;
  for(const a of actions){
   const aw=base*(a.primary?1.6:1);
   add({kind:'button',...a,x:ax,y:actionsY,w:aw,h:actionsH,paint:button});
   ax+=aw+gap;
  }
 };
}
