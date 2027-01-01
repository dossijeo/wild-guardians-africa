// The same WildMenu layout and commands as SDL. Three.js draws the cards
// over the live totem and the browser handles media, files and preferences.
export function browserMenu(module,{storage,settings,actions,language,refresh,reduced}) {
  const qualities=['low','balanced','high'], key='wg.menu.options.v2';
  let style={}, section=null, layoutState, view, disposed=false, unlocked=0;
  try { style=JSON.parse(storage.getItem(key))||{}; } catch {}
  const number=(x,fallback)=>Number.isFinite(x)?x:fallback;
  // The Three.js sunset rig expresses its key light in different units.
  module._wildMenuInit(+(language.getLanguage()==='en'),+settings.sound,settings.worldMode,
    settings.fieldRate,+settings.fieldHold,+(style.music!==false),
    number(style.sun,.24)/.24,number(style.glow,.95)/.95,number(style.firePower,1.15),
    +(style.fireflies!==false),+(style.reduced??reduced),qualities.includes(style.quality)?qualities.indexOf(style.quality):2);
  function request(i){
    const ptr=module._wildMenuLayout(Math.round(view.width),Math.round(view.height),i,unlocked);
    const result=JSON.parse(module.UTF8ToString(ptr));
    const [sun,glow,firePower,fireflies,motion,q]=result.light;
    Object.assign(style,{sun:sun*.24,glow:glow*.95,firePower,fireflies,reduced:motion,quality:qualities[q],music:result.music});
    return layoutState=result;
  }
  async function slots(){
    try{
      const list=await actions.list();
      unlocked=Math.max(0,...list.map(row=>row.unlockedCinematicAct));
    }catch{unlocked=-1;}
    if(!disposed)refresh();
  }
  function select(index){
    if(disposed||!view)return;
    const prev=layoutState, state=request(index), {action,screen,focus}=state;
    if(action==='new'||action==='continue')return actions.route(action);
    if(prev.screen==='home'&&screen!=='home')section=screen;
    if(screen==='home')section=null;
    if(action==='retry')void slots();
    if(['crops','walls','destruction'].includes(action))return actions.open(action);
    if(['ga','banga','bangaAuthors'].includes(action))return actions.license(action);
    if(action.startsWith('act-'))return actions.open('cinema',{act:+action.slice(4),failed:()=>refresh()});
    if(action==='exit'){
      // An embedded tab cannot close its parent. Return to the sanctuary.
      request(-2);section=null;
    }
    const {sound,worldMode,fieldRate,fieldHold}=state;
    if(prev.english!==state.english)language.setLanguage(state.english?'en':'es');
    if(prev.music!==state.music)actions.music(state.music);
    actions.settings({...settings,sound,worldMode,fieldRate,fieldHold});
    try{storage.setItem(key,JSON.stringify(style));}catch{}
    refresh(screen!==prev.screen?focus:undefined,screen!==prev.screen);
  }
  function layout(size){
    view=size;
    const first=!layoutState, state=request(-1), {screen,rows,english}=state;
    if(first)actions.music(state.music);
    const {width:w,height:h,portrait}=view, items=[];
    function line(label,y,height=40,kind='caption'){
      items.push({kind,label,x:w*.08,y,w:w*.84,h:height});
    }
    if(screen==='home'){
      const width=Math.min(w-(portrait?138:230),h*.55);
      items.push({kind:'logo',x:(w-width)/2,y:Math.max(8,h*.016),w:width,h:width*.335});
    }else{
      items.push({kind:'veil',x:0,y:0,w,h});
      const top=Math.min(...rows.map(r=>r[3]));
      const titleH=Math.min(62,top-8);
      line(state.title,Math.max(8,Math.min(top-64,h*.06)),titleH,'title');
      if(state.description)line(state.description,rows.at(-1)[3]-48);
      if(screen==='help'){
        line(english?'Tap an option or use arrows and Enter.':'Toca una opción o usa las flechas y Enter.',h*.39);
        line(english?'Esc to return   ·   F for fullscreen':'Esc para volver   ·   F para pantalla completa',h*.49);
      }
      if(screen==='exit')line(english?'Use your browser to close the game.':'Puedes cerrar el juego desde el navegador.',h*.43);
      if(screen==='credits')line(english?'Typefaces and licenses':'Tipografías y licencias',h*.2);
    }
    rows.forEach(([id,label,x,y,w,h,kind,chosen,enabled],i)=>{
      const item={id,label,x,y,w,h,disabled:!enabled,action:()=>select(i)};
      if(screen==='home'){
        if(id==='audio')Object.assign(item,{label:'',icon:state.music?'audio':'mute',aria:english?'Music':'Música'});
        else if(id!=='help')Object.assign(item,{kind:'door',primary:id==='new',icon:id});
      }else if(kind===1){
        Object.assign(item,{kind:'card',chosen,image:'full-'+id+'.rgba.webp'});
      }else if(kind===3){
        item.kind='caption';
      }else if(kind===4){
        const n=Number(id.slice(4)), parts=label.split(' · ');
        Object.assign(item,{kind:'chapter',label:parts.slice(0,2).join(' · '),
          detail:enabled?(english?'Play':'Reproducir'):parts.slice(2).join(' · '),
          image:enabled?'cinematics/'+WG_ACTS[n-1].scenes[0].layers[0].image:null});
      }else if(kind===5){
        Object.assign(item,{kind:'card',image:'shelf-'+id+'.webp'});
      }else if(id==='back')item.icon='back';
      items.push(item);
    });
    return items;
  }
  return {layout,style,back(){if(layoutState?.screen!=='home')select(-2);},zoom(){},
    open(id){const i=layoutState?.rows.findIndex(r=>r[0]===id);if(i>=0)select(i);},
    get section(){return section;},get screen(){return layoutState?.screen??'home';},
    dispose(){disposed=true;}};
}
