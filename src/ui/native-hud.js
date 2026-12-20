import {PROFILES} from '../simulation/workforce.js';
const ASSETS={"clock":{"src":"/assets/8aae5661f2fa69db9658bf5ecb9c5767e08877e758d8c10394fc47bad6f19f12.webp","w":564,"h":283},"menu":{"src":"/assets/15c035b22c32c6475cdfca3ea96bd7b4c7e8255968e4fff3c4cf19d86934f0b6.webp","w":226,"h":227},"money":{"src":"/assets/2f6d7137d209872c4b0dc9ab67fca2b88955ab6a1c08d7dcbb37945cc64c58aa.webp","w":384,"h":180},"days":{"src":"/assets/faa4ca12fa71b6dd1aaba0940b8fea2723c9276b75e04daa5dd64c158e230346.webp","w":376,"h":190},"magic_portrait":{"src":"/assets/cc103f0d5cac486871c8c070d1465e3aa8e3218948bc0266939520631be07cb4.webp","w":386,"h":533},"magic_icon":{"src":"/assets/755a044fefa2a29137c8b5e213a7a040499f65530dd24b139c07b5a254fd64d3.webp","w":386,"h":271},"home_portrait":{"src":"/assets/e5dbef00da6fab8fd760878fd8f57bcacaa79838a0eec8bcb98df678da66baca.webp","w":388,"h":534},"home_icon":{"src":"/assets/2237da22fd5f9eda1fedf41fce233359c03f732b041449ba8372cf165d3098f9.webp","w":388,"h":272},"build_portrait":{"src":"/assets/c6efbc1c3da96a7dbec3031d90cd6442997ab3b2ca9c6210465a399da5630707.webp","w":362,"h":525},"build_icon":{"src":"/assets/8f26219966da5f2117c92df8bb13ba11281d8043c51de67781d1632b22f6d4ce.webp","w":362,"h":267},"grow_portrait":{"src":"/assets/605332279abc92058cb1aaca2b0eaea121bf7fac1b781ebdb50f237a16b476e8.webp","w":379,"h":530},"grow_icon":{"src":"/assets/7eace4ffe1ed50dc719837c11a76ec5ee62ca9a5eaa89e5c4a8f74cbe6f533c5.webp","w":379,"h":270},"home_landscape":{"src":"/assets/ec29bd872518abd35025af1371c3c492e2a567864c197774006de1c0710c111d.webp","w":538,"h":240},"build_landscape":{"src":"/assets/fe834379da868be53063f5c18edd5fda12c7a4cd3e294423926d550cb6e3c382.webp","w":539,"h":253},"grow_landscape":{"src":"/assets/78267f56819091729667f01fb6d897ad9d02f79b53344e7081a99c7f18a83468.webp","w":530,"h":243},"magic_landscape":{"src":"/assets/6c6d3317c65308cbee40235096524a15c15e49f829892a020a48f75e8685222c.webp","w":533,"h":238},"event0":{"src":"/assets/d5c788ca2e21450b530dd35c50bca87a59a519e59bc3fce344734e62f9b359a0.webp","w":254,"h":270},"event1":{"src":"/assets/8edf0911cd701ef25a58ff49eb809c5d3c52e270a1894db53217a1ea6aa2da40.webp","w":255,"h":270},"event2":{"src":"/assets/c5771fa1ddaff1580eb4789befbd6b2a7af505e6d920510e74c83b1c7b9523fd.webp","w":253,"h":271},"event3":{"src":"/assets/423a4f13b57643565bae29bee905576d45298b308a4ddb26c1b5cdca347f3776.webp","w":256,"h":270},"event4":{"src":"/assets/7e75334cb421ba0e800efa51f18de19bcc744aa18d90437f92bf391a7f9ea09f.webp","w":253,"h":270},"event5":{"src":"/assets/53052e0e2c6fc34e82b029f73b85ce1e18db6650175470cce178558bb8c56cd9.webp","w":258,"h":287},"event6":{"src":"/assets/1becf2512c632e7ee19ce6503bec5e12f71c640b2607443cadfedb5756d3a22c.webp","w":276,"h":274},"event7":{"src":"/assets/fa1bfa176a181c41168d6bc78ec3c2d3f3af7734a80b6d85eff7d56811ec5164.webp","w":274,"h":274},"event8":{"src":"/assets/d999655b7cd41a90257fc9b1aeee1f65943af7824a045e5d9aa27b6986dda281.webp","w":274,"h":274},"event9":{"src":"/assets/0432c38cbe92ffcaade70fc6ad25de7a31234830dc7708496db6295ad23a38f5.webp","w":278,"h":275},"event10":{"src":"/assets/74c841e8225280d4f49395939c952d5e8564c326499f3e00849e30fec1fb8235.webp","w":275,"h":276},"event11":{"src":"/assets/6f313910632fac90c3a734ea388cfd084e1a67da1b49b500341cc32cfc17de64.webp","w":278,"h":276},"frame_tl":{"src":"/assets/40a61c20a9d5ed438c3bc5ce179b709c530c3a11ebabe526b2cd2161cef231eb.webp","w":400,"h":330},"frame_tr":{"src":"/assets/bffafe36394af2197e45157a7d8446253b2ab04c63dfa9af0a58859056aecf0c.webp","w":400,"h":330},"frame_bl":{"src":"/assets/15e4f1dcdd47087b55f9abc31d68377e6254ebbc96572cd421accac338f01c96.webp","w":400,"h":330},"frame_br":{"src":"/assets/9c8cb3d5ead5f50805fb816624afaad9a1e3ae7b0e3dc89546ad6fd3876d2079.webp","w":400,"h":330},"frame_top":{"src":"/assets/3df178d306f9767aac989fa9bc299893b3b42b62c73643ebac646e9c771380be.webp","w":371,"h":76},"frame_bottom":{"src":"/assets/79cf0c4ee63beb11d5c3a5c4670f66d137adc0a4b7318549c06415a03fb33414.webp","w":372,"h":79},"frame_left":{"src":"/assets/8f90d7879e2a5de70620ad056cde360b8fd32efc85c37accd0f276c6af5fa14f.webp","w":76,"h":285},"frame_right":{"src":"/assets/94a85d221080ddcc330ae43c893025ada6e08dee0465118986926815c594d161.webp","w":76,"h":285},"frame_center":{"src":"/assets/4ffab9c826102746dc0cf37b7ad9bc2ddfdb0c833e051ac43243696a5e750fa3.webp","w":471,"h":436},"coin":{"src":"/assets/a4b7f0c0d5bb4ec2de72b1f0d45a7fe2e59b3361046c566371966b0fa15f9943.webp","w":155,"h":180},"npc_young_man":{"src":"/assets/4fdea4698e4308c6ea9a40821dcd2dc46f332662369c5c9aea9551a3fe361eeb.webp","w":384,"h":384},"npc_young_woman":{"src":"/assets/2ae26ee9cc2a5a7401ced2765b9efb9b7b957f9dc8a7a3f766dd5d5cba73ec91.webp","w":384,"h":384},"npc_older_man":{"src":"/assets/19584027a66d55c0a40cfe5ca011bff2ead928587bb96d0d9b4dbabfc36d3e80.webp","w":384,"h":384},"npc_older_woman":{"src":"/assets/worker-older-woman-original-crop.webp","w":384,"h":384}};
export {ASSETS};
export const hudMarkup="<div id=\"hud\">\n<div class=\"stat clock\" id=\"clock\"><img data-sprite=\"clock\" alt=\"Reloj solar\"><span class=\"value\" id=\"clockValue\">07:05</span></div>\n<div class=\"stat money\" id=\"money\"><img data-sprite=\"money\" alt=\"Dinero\"><span class=\"value\" id=\"moneyValue\">1.000</span></div>\n<div class=\"stat days\" id=\"days\"><img data-sprite=\"days\" alt=\"Supervivencia\"><span class=\"value\" id=\"dayValue\">Día 1</span></div>\n<button id=\"menuButton\" aria-label=\"Abrir menú de pausa\" title=\"Menú · Escape\"><img data-sprite=\"menu\" alt=\"\"></button>\n<nav id=\"actions\" aria-label=\"Acciones de la granja\">\n<button data-menu=\"home\" title=\"Volver al centro de trabajo · 1\"><img class=\"landscape-art\" data-sprite=\"home_landscape\" alt=\"\"><img class=\"portrait-art\" data-sprite=\"home_portrait\" alt=\"\"><span class=\"action-label\">Volver</span></button>\n<button data-menu=\"build\" title=\"Construir · 2\"><img class=\"landscape-art\" data-sprite=\"build_landscape\" alt=\"\"><img class=\"portrait-art\" data-sprite=\"build_portrait\" alt=\"\"><span class=\"action-label\">Construir</span></button>\n<button data-menu=\"grow\" title=\"Cultivar · 3\"><img class=\"landscape-art\" data-sprite=\"grow_landscape\" alt=\"\"><img class=\"portrait-art\" data-sprite=\"grow_portrait\" alt=\"\"><span class=\"action-label\">Cultivar</span></button>\n<button data-menu=\"magic\" class=\"magic-ready\" title=\"Magia · 4\"><img class=\"landscape-art\" data-sprite=\"magic_landscape\" alt=\"\"><img class=\"portrait-art\" data-sprite=\"magic_portrait\" alt=\"\"><span class=\"action-label\">Magia</span></button>\n</nav></div>";
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const CLOCK_FACE_CENTER=.77;
const hudCounterSources=new WeakMap();

export function renderHudCounters(document,{clock,money,day,completedNights}){
  const setText=(id,value)=>{
    const node=document.getElementById(id);
    if(hudCounterSources.get(node)===value)return;
    hudCounterSources.set(node,value);
    if(node.textContent!==value)node.textContent=value;
  };
  setText('clockValue',clock);
  setText('moneyValue',money);
  setText('dayValue',`Día ${day}`);
  const days=document.getElementById('days'),title=`${completedNights}/100 noches superadas`;
  if(hudCounterSources.get(days)!==title){
    hudCounterSources.set(days,title);
    days.title=title;
  }
}

const HIRING_RULES={dawnMinute:425,maxPerType:Number.MAX_SAFE_INTEGER};
const fmt=n=>n.toLocaleString(globalThis.WildGuardiansLanguage?.locale()??'es-ES');const hhmm=n=>`${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(Math.floor(n%60)).padStart(2,'0')}`;const image=id=>`<img src="${ASSETS[id].src}" alt="">`;
const NPC_TYPES=[['youngMale','young_man','Hombre joven',true,true],['youngFemale','young_woman','Mujer joven',true,false],['olderMale','older_man','Hombre mayor',false,true],['olderFemale','older_woman','Mujer mayor',false,false]].map(([id,key,name,young,male])=>({id,key,name,young,male,wage:PROFILES.find(p=>p.id===id).wage,speed:young?1.5:1,shiftMinutes:male?600:720,start:425,end:male?1025:1145}));export {NPC_TYPES};
export function hiringMarkup(state){
 const previous=state.hiring.hasPrevious?'Hemos recuperado tu última selección. Puedes ajustarla antes de pagar.':'Elige cuántas personas trabajarán hoy. Ajusta la selección a tu presupuesto.';
 return `<section class="panel hiring-panel" role="dialog" aria-modal="true" aria-labelledby="hiringTitle" aria-describedby="hiringIntro">
 <canvas class="frame-canvas" aria-hidden="true"></canvas>
 <header class="panel-head"><div><h2 class="panel-title" id="hiringTitle" tabindex="-1">Contrata tu equipo</h2><p class="panel-subtitle">Día ${state.day} · ${state.clock??hhmm(HIRING_RULES.dawnMinute)} · ${state.day===1?'tu equipo':'nuevo amanecer'}</p></div><span class="hiring-pause"><i aria-hidden="true">Ⅱ</i><span>Tiempo en pausa</span></span></header>
 <div class="panel-body hiring-body"><p id="hiringIntro" class="hiring-intro">${previous}</p>
 <div class="hiring-grid">${NPC_TYPES.map((p,i)=>`<article class="hire-card" data-crew-card="${i}">
 <img class="hire-portrait" src="${ASSETS['npc_'+p.key].src}" alt="${p.name}">
 <h3>${p.name}</h3><div class="hire-wage">${image('coin')}<strong>${fmt(p.wage)}</strong><small>/ día</small></div>
 <div class="hire-stats"><span>Ritmo <b>×${p.speed.toLocaleString(globalThis.WildGuardiansLanguage?.locale()??'es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})}</b></span><span>Cosecha <b>${p.male?'+20 %':'base'}</b></span></div>
 <div class="hire-shift"><b>${p.shiftMinutes/60} h${p.male?'':' · +20 %'}</b><span>${hhmm(p.start)}–${hhmm(p.end)}</span></div>
 <div class="hire-stepper"><button type="button" data-crew-step="${i}" data-delta="-1" aria-label="Contratar ${p.male?'un':'una'} ${p.name.toLowerCase()} menos">−</button><input type="number" id="crewCount${i}" data-crew-count="${i}" min="0" max="${HIRING_RULES.maxPerType}" step="1" inputmode="numeric" aria-label="Cantidad: ${p.name}" value="${state.hiring.draft[i]}"><button type="button" data-crew-step="${i}" data-delta="1" aria-label="Contratar ${p.male?'un':'una'} ${p.name.toLowerCase()} más">+</button></div>
 </article>`).join('')}</div>
 <details class="hiring-rules"><summary>Cómo trabajan y qué se paga</summary><p>Contratas para una sola jornada y pagas al confirmar. Mañana se recuerda esta combinación, pero no se vuelve a cobrar sin tu confirmación.</p><p>Los ancianos cobran 30 monedas y los jóvenes 40. Los jóvenes trabajan a ×1,50 de velocidad. Los hombres generan un 20 % más de cosecha por ciclo. Las mujeres trabajan 12 horas frente a las 10 de los hombres: un 20 % más. Ambos sexos cobran lo mismo dentro de cada edad.</p><p>Los trabajadores atienden las tareas de su centro. La cosecha se cobra al entregar cada caja.</p></details>
 </div>
 <footer class="hiring-footer"><div class="hiring-budget"><div><span>Disponible</span><strong id="hireAvailable"></strong></div><div><span>Coste de hoy</span><strong id="hireCost"></strong></div><div><span>Saldo restante</span><strong id="hireBalance"></strong></div></div><p id="hireBudgetMessage" role="status" aria-live="polite"></p><div class="hire-confirm-row"><button type="button" class="hire-clear" data-hire="clear">Poner a cero</button><button type="button" class="wood-button hire-confirm" data-hire="confirm" id="hireConfirm" disabled>Contratar y empezar</button></div></footer>
 </section>`;
}
export function layoutHud(stage){
 const $=id=>stage.querySelector('#'+id);
 const px=n=>n+'px';
 const w=stage.clientWidth,h=stage.clientHeight,portrait=h>w*1.08,short=h<500;
 const reserve=portrait?Math.min(125,h*.16):short?Math.min(62,h*.18):Math.min(120,h*.17);
 const headerMin=portrait?100:short?71:78;
 stage.classList.toggle('portrait',portrait);
 stage.classList.toggle('short',short);
 stage.style.setProperty('--reserve',px(reserve));

 const menuRight=portrait?9:10;
 const menuSize=portrait?44:clamp(w*.06,44,52);
 const menuLeft=w-menuRight-menuSize,clockX=10,statGap=6;
 const statScale=clamp(w/1000,.64,.78);
 const preferredClock=portrait?clamp(w*.285,90,121):184*statScale;
 const preferredMoney=portrait?clamp(w*.30,96,132):173*statScale;
 const rowScale=Math.min(1,(menuLeft-clockX-3*statGap)/(preferredClock+2*preferredMoney));
 const clockW=preferredClock*rowScale,moneyW=preferredMoney*rowScale;
 const moneyX=clockX+clockW+statGap,dayX=moneyX+moneyW+statGap;
 const spriteHeight=(id,width)=>width*ASSETS[id].h/ASSETS[id].w;
 const clockHeight=spriteHeight('clock',clockW);
 const plateHalfHeight=Math.max(spriteHeight('money',moneyW),spriteHeight('days',moneyW),menuSize)/2;
 // The clock's sun sits above the face. Align the face with the other plates.
 const headerCenterY=8+Math.max(clockHeight*CLOCK_FACE_CENTER,plateHalfHeight);
 const header=Math.max(headerMin,Math.ceil(headerCenterY+plateHalfHeight));
 stage.style.setProperty('--header',px(header));
 const boxes={};
 function box(id,x,width,center=.5){
  const height=spriteHeight(id,width);
  boxes[id]={x,y:headerCenterY-height*center,w:width,h:height};
  Object.assign($(id).style,{left:px(x),top:px(headerCenterY-height*center),width:px(width),height:px(height)});
 }
 box('clock',clockX,clockW,CLOCK_FACE_CENTER);
 box('money',moneyX,moneyW);
 box('days',dayX,moneyW);
 $('clockValue').style.top=`${CLOCK_FACE_CENTER*100}%`;
 $('clockValue').style.fontSize=px(clamp(clockW*.12,11,17));
 $('moneyValue').style.fontSize=px(clamp(moneyW*.112,11,16));
 $('dayValue').style.fontSize=px(clamp(moneyW*.103,11,15));
 boxes.menu={x:menuLeft,y:headerCenterY-menuSize/2,w:menuSize,h:menuSize};
 Object.assign($('menuButton').style,{right:px(menuRight),top:px(headerCenterY-menuSize/2),width:px(menuSize),height:px(menuSize)});

 const nav=$('actions'),actionCount=nav.children.length;
 const actionGap=short?3:4,ratio=portrait?.715:2.17;
 const desiredWidth=portrait?clamp(w*.206,60,88):clamp(w*.15,96,128);
 const minWidth=portrait?58:96;
 const available=h-headerMin-reserve-10-(actionCount-1)*actionGap;
 // Leave the entire compact button tappable, including its transparent sprite edges.
 const aw=Math.max(minWidth,Math.min(desiredWidth,available/actionCount*ratio));
 const actionHeight=aw/ratio*actionCount+(actionCount-1)*actionGap;
 const preferredActionTop=Math.max(header+5,headerMin+(h-reserve-headerMin-actionHeight)/2);
 const actionTop=portrait?preferredActionTop:
  Math.max(headerCenterY+menuSize/2+3,Math.min(preferredActionTop,h-actionHeight-4));
 nav.style.top=px(actionTop);
 nav.style.gap=px(actionGap);
 stage.style.setProperty('--action-w',px(aw));
 stage.style.setProperty('--hud-actions-safe-right',portrait?'0px':px(aw+(short&&w<=600?30:24)));
 stage.style.setProperty('--action-font',px(portrait?clamp(aw*.143,10,15):clamp(aw*.082,10,11)));

 Object.assign($('events').style,{width:px(portrait?Math.min(240,w-aw-35):short?240:254),
  left:px(short?12:17),top:px(header+(portrait?10:9))});
 $('placementBanner').style.top=px(header+8);
 // These bounds remain valid while the HUD is display:none during loading.
 return {w,h,portrait,short,reserve,header,headerCenterY,aw,boxes,actionTop,actionHeight:aw/ratio,actionBottom:actionTop+actionHeight,actionGap,
  statsRight:dayX+moneyW,menuLeft};
}
export function framePaint(host,dims,A){const c=host.querySelector('.frame-canvas');if(!c)return;const panel=c.parentElement,w=panel.clientWidth,h=panel.clientHeight,dpr=Math.min(devicePixelRatio||1,2);c.width=Math.ceil(w*dpr);c.height=Math.ceil(h*dpr);const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);const cw=dims.short?74:dims.portrait?81:98,ch=cw*330/400;
 ctx.drawImage(A.frame_center,cw*.32,cw*.33,w-cw*.64,h-cw*.66);
 const barX=cw*.966,barW=w-barX*2;
 ctx.drawImage(A.frame_top,barX,cw*.22,Math.max(1,barW),cw*.19);
 ctx.drawImage(A.frame_bottom,barX,h-cw*.45,Math.max(1,barW),cw*.1975);
 ctx.drawImage(A.frame_left,cw*.245,cw*.79,cw*.19,Math.max(1,h-cw*1.58));
 ctx.drawImage(A.frame_right,w-cw*.4325,cw*.79,cw*.19,Math.max(1,h-cw*1.58));
 ctx.drawImage(A.frame_tl,0,0,cw,ch);ctx.drawImage(A.frame_tr,w-cw,0,cw,ch);ctx.drawImage(A.frame_bl,0,h-ch,cw,ch);ctx.drawImage(A.frame_br,w-cw,h-ch,cw,ch);
}
function svgWrap(body){return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="leaf" x2=".7" y2="1"><stop stop-color="#bada62"/><stop offset="1" stop-color="#508944"/></linearGradient><linearGradient id="gold" x2=".6" y2="1"><stop stop-color="#ffe891"/><stop offset="1" stop-color="#dc9538"/></linearGradient><linearGradient id="purple" x2=".5" y2="1"><stop stop-color="#e7bcee"/><stop offset="1" stop-color="#9955ad"/></linearGradient></defs>${body}</svg>`}
export function spellSVG(i){if(i===3)return svgWrap('<path d="M58 8L20 56h26l-6 36 42-52H56Z" fill="#ffd783" stroke="#fff8db" stroke-width="4" stroke-linejoin="round"/><path d="M14 23l7 6m61 46 7 5M82 13l-6 7" stroke="#fff0ae" stroke-width="4" stroke-linecap="round"/>');return svgWrap(i===0?'<path d="M50 10L82 23V48Q82 74 50 91Q18 74 18 48V23Z" fill="#bceff3" stroke="#fff5d8" stroke-width="4"/><path d="M50 21L72 30V49Q72 66 50 79Z" fill="#7acdd7"/><path d="M36 47l10 11 20-25" fill="none" stroke="#fff9db" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>':i===1?'<path d="M51 88V47" fill="none" stroke="#effbc8" stroke-width="7" stroke-linecap="round"/><path d="M51 64Q11 60 15 26Q47 25 51 64Z" fill="#d9f3a7" stroke="#fff8cd" stroke-width="3"/><path d="M51 49Q83 49 87 13Q57 17 51 49Z" fill="#a6dc8a" stroke="#fff8cd" stroke-width="3"/><path d="M76 61v-8m-4 4h8" stroke="#fff4a3" stroke-width="4" stroke-linecap="round"/>':'<path d="M32 87V52m39 35V52" stroke="#fbf0ff" stroke-width="6" stroke-linecap="round"/><path d="M32 57Q9 52 9 29Q36 29 32 57M32 50Q30 22 49 18Q60 38 32 50M71 57Q51 51 54 29Q77 30 71 57M72 49Q71 20 93 19Q95 41 72 49" fill="#e4c3ef" stroke="#fff4d9" stroke-width="2.5"/><path d="M52 62l4 9 10 2-8 6 1 10-8-5-8 5 1-10-7-6 10-2Z" fill="#ffe8ac"/>')}
