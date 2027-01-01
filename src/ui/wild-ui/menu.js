import {loadCinematicManifest} from '../cinematic-player.js';
import {doorLayout} from './totem.js';
import {grid} from './controls.js';
import {WORLD_RESOLUTIONS} from '../../app/world-resolution.js';

const qualities=[['muy_baja','Muy baja'],['baja','Baja'],['media','Media'],['alta','Alta']];
const menuQuality=[['low','Ahorro'],['balanced','Equilibrada'],['high','Alta']];
const musicKey='wg.menu.options.v2',choiceKey='wildguardians.newGameMenu.v2';
function read(store,key){
 try{return JSON.parse(store.getItem(key))||{};}catch{return {};}
}
function save(store,key,data){
 try{store.setItem(key,JSON.stringify(data));}catch{/* The session still works without local storage. */}
}

export function createMenu({selector,settings,storage,actions,language,refresh,now=()=>performance.now(),reduced=false}){
 const defaults={sun:.24,glow:.95,firePower:1.15,fireflies:true,reduced,quality:actions.route?'high':'balanced'};
 const style={...defaults,...read(storage,musicKey)};
 let gallery=null,request=null;
 const previous=read(storage,choiceKey);
 let biome=selector.biomes.find(b=>b.id===(previous.biomeId??read(storage,'wildguardians.biomeMenu.v1').selected))??selector.biomes[0];
 let culture=selector.cultures.find(c=>c.id===previous.cultureId)??selector.cultures[0];
 let screen='home',section=null,page=0,slots=[],busy=false,error=false,selected=null,arm=0,music=true,disposed=false,version=0;
 const t=source=>language.translate(source),en=()=>language.getLanguage()==='en';
 const say=(es,english)=>en()?english:es;
 const go=(next,focus)=>{version++;screen=next;error=false;refresh(focus,true);};
 const remember=()=>save(storage,choiceKey,{biomeId:biome.id,cultureId:culture.id});
 function change(key,value){
  if(screen==='light'){style[key]=value;save(storage,musicKey,style);}
  else actions.settings({...settings,[key]:value});
  refresh();
 }
 function back(){
  if(screen==='busy'||busy&&screen==='delete')return;
  if(screen==='home')return;
  if(screen==='cinema'){request?.abort();gallery=null;busy=false;go('library','cinema');return;}
  if(screen==='delete'){go('continue','delete-'+selected.slotId);return;}
  if(screen==='preview'){go(selected.section,selected.id);return;}
  if(screen==='culture'){go('biome',biome.id);return;}
  if(screen==='light'){go('options','light');return;}
  if(screen==='continue'||screen==='biome')actions.cancel();
  busy=false;
  const focus=section??screen;
  section=null;go('home',focus);
 }
 async function list(remove){
  if(remove&&(busy||now()<arm))return;
  busy=true;error=false;
  const token=version;
  refresh();
  try{
   if(remove)await actions.remove(selected.slotId);
   if(disposed||token!==version)return;
   const result=await actions.list();
   if(disposed||token!==version)return;
   slots=result;busy=false;
   page=Math.min(page,Math.max(0,Math.ceil(slots.length/4)-1));
   go('continue',slots[page*4]?'load-'+slots[page*4].slotId:'back');
  }catch{
   if(!disposed&&token===version){busy=false;error=true;refresh();}
  }
 }
 async function chapters(){
  busy=true;page=0;go('cinema');
  const token=version;
  request=new AbortController();
  try{
   const [records,manifest]=await Promise.all([actions.list(),(actions.manifest??loadCinematicManifest)(request.signal)]);
   if(disposed||token!==version)return;
   gallery={manifest,unlocked:Math.max(0,...records.map(slot=>slot.unlockedCinematicAct??0))};
  }catch{
   if(disposed||token!==version)return;
   error=true;
  }
  busy=false;refresh('act-1',true);
 }
 function start(detail){
  if(screen==='busy'||disposed)return;
  go('busy');actions.start(detail);
 }
 function open(id){
  section=id;
  if((id==='continue'||id==='new')&&actions.route)return actions.route(id);
  if(id==='continue'||id==='new')actions.prepare();
  if(id==='continue'){slots=[];page=0;go(id);void list(false);}
  else if(id==='new')go('biome',biome.id);
  else if(id==='exit'){if(actions.desktop)actions.exit();else go('farewell');}
  else go(id);
 }
 const toggleMusic=()=>{music=!music;actions.music(music);refresh();};
 function zoom(){
  if(screen!=='biome'&&screen!=='culture')return;
  selected={...(screen==='biome'?biome:culture),section:screen};go('preview');
 }
 function layout({width:w,height:h,portrait}){
  const items=[],cx=w/2,cy=h/2;
  const put=(item,x,y,width,height)=>items.push({...item,x,y,w:width,h:height});
  const label=(kind,text,y,width,height)=>put({kind,label:text},cx-width/2,y,width,height);
  const btn=(id,label,action,options={})=>({id,label,action,...options});
  const title=name=>label('title',name,cy-(portrait?317:260),Math.min(w-50,680),portrait?68:74);
  const footer=(left,right)=>{
   const width=Math.min(w-36,660),y=cy+(portrait?252:201);
   if(left)put(left,cx-width/2,y,right?width*.38:width,54);
   if(right)put(right,cx-width*.09,y,width*.59,54);
  };
  const cancel=btn('back',t('Volver'),back,{icon:'back'});
  if(screen==='home'){
   const width=Math.min(w-(portrait?138:230),h*.55);
   put({kind:'logo'},cx-width/2,Math.max(8,h*.016),width,width*.335);
   const names={new:'Juego nuevo',continue:'Continuar',options:'Opciones',library:'Biblioteca',exit:'Salir'};
   for(const door of doorLayout({width:w,height:h,portrait})){
    const id=door.id;
    items.push(btn(id,t(names[id]),()=>open(id),{...door,kind:'door',icon:id,primary:id==='new'}));
   }
   put(btn('audio','',toggleMusic,{icon:music?'audio':'mute',aria:t('Música del menú')}),portrait?12:w-112,16,44,44);
   put(btn('help','?',()=>go('help'),{aria:t('Ayuda')}),w-(portrait?56:60),16,44,44);
   return items;
  }
  put({kind:'veil'},0,0,w,h);
  if(screen==='biome'||screen==='culture'){
   const first=screen==='biome',choices=first?selector.biomes:selector.cultures,current=first?biome:culture;
   title(first?say('Elige tu bioma','Choose your biome'):say('Elige tu cultura','Choose your culture'));
   items.at(-1).w-=70;items.at(-1).x+=16;
   const select=item=>{if(first)biome=item;else culture=item;remember();refresh(item.id);};
   const width=Math.min(w-32,portrait?530:842);
   const cards=choices.map(item=>btn(item.id,t(item.name),()=>select(item),{kind:'card',image:item.src,chosen:item===current,
    navigate:()=>select(item),confirm:()=>{select(item);advance();}}));
   items.push(...grid(cards,{x:cx-width/2,y:cy-(portrait?232:177),w:width,h:portrait?400:308},portrait?2:3));
   label('caption',t(current.description),cy+(portrait?183:142),width,42);
   const advance=()=>first?go('culture',culture.id):start({biome:biome.id,culture:culture.id});
   footer(cancel,btn('confirm',first?t('Continuar'):say('Comenzar','Start'),advance,{primary:true,icon:'play'}));
   put(btn('zoom','',zoom,{icon:'zoom',aria:say('Ampliar','Enlarge')}),cx+width/2-46,cy-(portrait?301:250),46,46);
  }else if(screen==='preview'){
   const width=Math.min(w-30,(h-170)*1.7);
   put({kind:'card',image:selected.src,label:t(selected.name)},cx-width/2,cy-(h-170)/2-12,width,h-170);
   footer(cancel);
  }else if(screen==='continue'){
   title(t('Continuar'));
   if(busy||error||!slots.length){
    label('caption',busy?say('Buscando partidas…','Looking for saves…'):error?say('No se pudieron leer las partidas','Could not read saves'):t('Todavía no hay poblados guardados.'),cy-35,w-44,60);
   }else{
    const width=Math.min(w-28,660),x=cx-width/2;
    slots.slice(page*4,page*4+4).forEach((slot,i)=>{
     const y=cy-174+i*78;
     const detail=t('Día')+' '+slot.day+'   ·   '+t(slot.biomeName)+'   ·   '+slot.money;
     put(btn('load-'+slot.slotId,t(slot.cultureName),()=>start({slotId:slot.slotId}),{detail}),x,y,width*.7,69);
     put(btn('delete-'+slot.slotId,say('Eliminar','Delete'),()=>{selected=slot;arm=now()+400;go('delete','back');},{danger:true}),x+width*.72,y,width*.28,69);
    });
    if(slots.length>4){
     const n=Math.ceil(slots.length/4);
     for(const sign of [-1,1])put(btn('page'+sign,sign<0?'‹':'›',()=>{page=(page+n+sign)%n;refresh();}),cx+sign*84-29,cy+142,58,43);
     label('caption',(page+1)+' / '+n,cy+142,94,43);
    }
   }
   footer(cancel,error?btn('retry',t('Reintentar'),()=>list(false)):null);
  }else if(screen==='delete'){
   title(t('Eliminar partida'));
   label('caption',t(selected.cultureName)+'   ·   '+t(selected.biomeName)+'   ·   '+t('Día')+' '+selected.day,cy-65,w-34,54);
   label('caption',error?say('No se pudo completar','Could not complete'):say('Esta acción es irreversible.','This cannot be undone.'),cy,w-34,40);
   footer({...cancel,label:t('Cancelar'),disabled:busy},btn('erase',t('Eliminar partida'),()=>list(true),{danger:true,disabled:busy}));
  }else if(screen==='options'||screen==='light'){
   const light=screen==='light',yes=v=>v?say('Sí','On'):say('No','Off');
   title(light?t('La luz del santuario.'):t('Opciones'));
   const cycle=(key,label,values,model=settings)=>{
    const i=Math.max(0,values.findIndex(([id])=>id===model[key]));
    return btn(key,t(label)+'   ·   '+t(values[i][1]),()=>change(key,values[(i+1)%values.length][0]));
   };
   const range=(key,label,model=settings,min=0,max=1)=>{
    const value=(model[key]-min)/(max-min);
    const adjust=v=>change(key,Math.round((min+v*(max-min))*100)/100);
    return btn(key,t(label),()=>adjust(value>.94?0:value+.05),{adjust,value});
   };
   const toggle=(key,name)=>btn(key,t(name)+'   ·   '+yes(style[key]),()=>change(key,!style[key]));
   const rows=light?[
    range('sun','Luz ambiental del atardecer',style,.04,1.4),range('glow','Brillo de los símbolos',style,.55,2),
    range('firePower','Luz de las luciérnagas',style,.15,2.5),toggle('fireflies','Luciérnagas'),toggle('reduced','Movimiento reducido'),
    cycle('quality','Calidad de imagen',menuQuality,style),
    btn('reset',t('Restablecer valores'),()=>{Object.assign(style,defaults);save(storage,musicKey,style);refresh();})
   ]:[
    btn('language',t('Idioma')+'   ·   '+(en()?'English':'Español'),()=>language.setLanguage(en()?'es':'en')),
    ...(actions.fields ? [
      btn('voice',t('Sonidos')+'   ·   '+yes(settings.sound),()=>change('sound',!settings.sound)),
      btn('fields',say('Microeventos','Field events'),actions.fields),
      btn('density',say('Resolución','Resolution')+'   ·   '+(settings.economy?say('Ahorro','Low'):say('Nativa','Native')),()=>change('economy',!settings.economy))
    ] : [
      range('sfx','Sonidos'),range('music','Música'),cycle('quality','Calidad del juego',qualities),
      cycle('resolution','Resolución del mundo',WORLD_RESOLUTIONS)
    ]),
    btn('sound',t('Música del menú')+'   ·   '+yes(music),toggleMusic),
    btn('light',t('La luz del santuario.'),()=>go('light'))
   ];
   const width=Math.min(w-36,530);
   items.push(...grid(rows,{x:cx-width/2,y:cy-(portrait?230:178),w:width,h:portrait?448:360},1,6));
   footer(cancel);
  }else if(screen==='library'){
   title(t('Biblioteca'));
   const options=[['crops','Cultivos'],['walls','Bastión'],['destruction','Destrucción'],['cinema','Cinemáticas']];
   const width=Math.min(w-44,550);
   items.push(...grid(options.map(([key,name])=>btn(key,t(name),key==='cinema'?chapters:()=>actions.open(key))),{x:cx-width/2,y:cy-155,w:width,h:250},1));
   for(const [i,id] of ['ga','banga','bangaAuthors'].entries())
    put(btn(id,['Ga Maamli','Banga','David Sargent'][i],()=>actions.license(id)),cx-width/2+i*width/3,cy+116,width/3-4,46);
   footer(cancel);
  }else if(screen==='cinema'){
   title(t('Cinemáticas'));
   if(!gallery){
    label('caption',error?say('No se pudo cargar la galería.','Could not load gallery.'):say('Consultando tus partidas…','Checking your saves…'),cy-50,w-32,54);
    footer(cancel,error?btn('retry',say('Reintentar','Retry'),chapters):null);
   }else{
    const {manifest,unlocked}=gallery;
    const rows=manifest.acts.slice(page*5,page*5+5).map(act=>{
     const title=act.roman+'  ·  '+(en()?act.titleEN:act.title);
     const locked=act.number>unlocked;
     const requirement=act.number===10?say('Gana la campaña','Win the campaign'):say('Supera la noche ','Complete night ')+act.afterNight;
     const detail=locked?requirement:say('Reproducir','Play');
     return btn('act-'+act.number,title,()=>{if(!locked)actions.open('cinema',{manifest,act:act.number,failed:()=>{error=true;}});},{
      kind:'chapter',detail,disabled:locked,
      image:locked?null:'cinematics/'+act.scenes[0].layers[0].image
     });
    });
    const width=Math.min(w-32,660);
    items.push(...grid(rows,{x:cx-width/2,y:cy-(portrait?236:175),w:width,h:portrait?427:318},1,7));
    if(error)label('caption',say('No se pudo reproducir.','Playback failed.'),cy+(portrait?200:148),width,42);
    footer(cancel,btn('page',page?say('Actos I – V','Acts I – V'):say('Actos VI – X','Acts VI – X'),()=>{
     page=1-page;error=false;refresh('act-'+(page*5+1),true);
    }));
   }
  }else if(screen==='busy'){
   label('caption',say('Preparando tu tierra…','Preparing your land…'),cy-48,w-48,50);
   put({kind:'progress'},cx-w*.25,cy+20,w*.5,14);
  }else{
   title(screen==='help'?t('Ayuda'):say('Hasta pronto','See you soon'));
   label('caption',screen==='help'?say('Toca una opción o usa las flechas y Enter.','Tap an option or use arrows and Enter.'):say('El santuario te espera.','The sanctuary awaits.'),cy-38,w-38,50);
   if(screen==='help')label('caption',say('Esc para volver   ·   V para ampliar   ·   F para pantalla completa','Esc to go back   ·   V to zoom   ·   F for fullscreen'),cy+12,w-32,40);
   footer(cancel);
  }
  return items;
 }
 return {layout,back,zoom,open,style,get section(){return section;},get screen(){return screen;},dispose(){disposed=true;version++;request?.abort();}};
}
