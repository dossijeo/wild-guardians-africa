'use strict';
// The frame uses the original HUD tiles. The illustrated cards have their
// own silhouette, with a quiet caption area and a green selected state.
const svg=(w,h,body)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w*2}" height="${h*2}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const gradient=(id,colors)=>`<linearGradient id="${id}" x2="0" y2="1">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const gold=gradient('gold',['#fff2ad','#c78328','#f6bd51']);
function card(chosen,crew){
  const rays=Array.from({length:24},(_,i)=>`<path transform="rotate(${i*15} 81 66)" d="M81 66L73 -56H88Z"/>`).join('');
  const base=chosen?['#75982a','#34551a','#243c16']:['#925023','#592913','#421e10'];
  const sky=chosen?['#abbf50','#fffaaf','#b8c76a']:['#e79940','#fff3b3','#e5ac4e'];
  const grass='<path d="M0 126V62Q6 65 11 93L11 75Q21 79 25 103Q33 83 48 84Q32 95 33 111L52 98L62 130Z"/>';
  const y=crew?87:124;
  return svg(162,192,`<defs>${gold}${gradient('sky',sky)}${gradient('base',base)}
    <clipPath id="window"><rect x="4" y="3" width="154" height="183" rx="14"/></clipPath></defs>
    <rect x="1" y="3" width="160" height="189" rx="17" fill="#401805" opacity=".34"/>
    <rect width="162" height="190" rx="17" fill="${chosen?'#425d19':'#713510'}"/>
    <rect x="1.7" y="1.5" width="158.6" height="185" rx="15" fill="url(#gold)"/>
    <g clip-path="url(#window)">
      <rect width="162" height="192" fill="url(#sky)"/>
      <g fill="#fffadc" opacity=".24">${rays}</g>
      <g fill="#96511e" opacity=".32">${grass}<g transform="translate(162) scale(-1 1)">${grass}</g></g>
      <path d="M0 ${y-15} Q81 ${y+9} 162 ${y-15} V192H0Z" fill="url(#base)" stroke="#ffdf8a" stroke-width="2"/>
    </g>`);
}
function heading(){
  return svg(330,64,`<defs>${gold}${gradient('wood',['#c47a36','#924617','#692e11','#441e10'])}</defs>
    <rect x="1" y="1" width="328" height="62" rx="23" fill="#371909"/>
    <rect x="3" y="3" width="324" height="58" rx="21" fill="url(#gold)"/>
    <rect x="5" y="5" width="320" height="54" rx="19" fill="url(#wood)"/>
    ${Array.from({length:7},(_,i)=>`<path d="M9 ${11+i*7}q75 -5 153 0t159 0" fill="none" stroke="${i%2?'#431507':'#ffeea6'}" opacity=".14"/>`).join('')}
    ${[25,305].map(x=>`<path d="M${x} 24l8 8-8 8-8-8Z" fill="#ffd574"/><path d="M${x} 28l4 4-4 4-4-4Z" fill="#502511"/>`).join('')}`);
}
function change(symbol){
  const positive=symbol==='+';
  return svg(44,44,`<defs>${gold}${gradient('base',positive?['#a6c837','#406318']:['#da8035','#883210'])}</defs>
   <circle cx="22" cy="22" r="21" fill="#502511"/><circle cx="22" cy="22" r="19" fill="url(#gold)"/>
   <circle cx="22" cy="22" r="17" fill="url(#base)"/>
   <path d="M14 22H30${symbol==='+'?'M22 14V30':''}" stroke="#fff1d2" stroke-width="3.5" stroke-linecap="round"/>`);
}
async function medal(sharp,file,colors,scale){
  const size=2*Math.min(120,Math.round(108*scale));
  const icon=await sharp(file,{density:192}).resize(size,size,{fit:colors?'contain':'cover',background:'#00000000'}).ensureAlpha().png().toBuffer();
  const mask=svg(120,120,'<circle cx="60" cy="60" r="55" fill="white"/>');
  const face=await sharp(svg(120,120,`<defs>${gradient('base',colors||['#502511','#351b10'])}</defs><rect width="120" height="120" fill="url(#base)"/>`))
    .composite([{input:icon},{input:mask,blend:'dest-in'}]).png().toBuffer();
  const rim=svg(120,120,`<defs>${gold}</defs><circle cx="60" cy="60" r="59" fill="#60290c"/><circle cx="60" cy="60" r="57" fill="url(#gold)"/>`);
  return sharp(rim).composite([{input:face}]).png().toBuffer();
}
// Carved walnut, burnished brass and a recessed centre shared by the HUD.
function timber(w,h,r,detail='',dark=false){
  const inset=(d,c)=>`<rect x="${d}" y="${d}" width="${w-2*d}" height="${h-2*d}" rx="${r-d}" fill="${c}"/>`;
  const grain=Array.from({length:7},(_,i)=>{
    const y=5+i*(h-10)/7;
    return `<path d="M0 ${y}q${w/8} -3 ${w/4} 0t${w/4} 0 ${w/4} 0 ${w/4} 0" fill="none" stroke="${i%2?'#f8ac60':'#170909'}" opacity=".095"/>`;
  }).join('');
  return svg(w,h+5,`<defs>
    ${gradient('bronze',['#ffdda0','#b67441','#74411e','#d39859'])}
    ${gradient('oak',dark?['#512d21','#392018','#311b14']:['#7c4c30','#563522','#452617','#59331d'])}
    <clipPath id="inside">${inset(5,'white')}</clipPath></defs>
    <g transform="translate(0 4)" opacity=".55">${inset(0,'#1c100b')}</g>
    ${inset(0,'#230f0a')}${inset(1.3,'url(#bronze)')}${inset(3.6,'#381e13')}${inset(5,'url(#oak)')}
    <g clip-path="url(#inside)">${grain}
    <path d="M0 6H${w}" stroke="#ffdaa3" opacity=".5"/>${detail}</g>`);
}
// Smoked amber glass. Reflections, bevel and inlay are baked into the
// existing atlas. Only the inner pane transmits the landscape behind it.
function glassRail(){
  const diamond=(x,y,r)=>`M${x} ${y-r}l${r*.77} ${r} -${r*.77} ${r} -${r*.77} -${r}Z`;
  const border=Array.from({length:7},(_,i)=>diamond(1076+i*12,9,4)).join('');
  const bead=`<path d="${border}" fill="#eca863" fill-opacity=".29" stroke="#f8c37a" stroke-width=".9"/>
    <path d="M1042 5h111m-91 8h90" stroke="#ffc37d" stroke-width=".85" opacity=".65"/>`;
  return svg(1232,77,`<defs>
    <linearGradient id="smoke" x2="0" y2="1">
      <stop stop-color="#aa7149" stop-opacity=".65"/>
      <stop offset=".23" stop-color="#4f2c1e" stop-opacity=".61"/>
      <stop offset=".7" stop-color="#241316" stop-opacity=".68"/>
      <stop offset="1" stop-color="#6c3e22" stop-opacity=".7"/>
    </linearGradient>
    ${gradient('bronze',['#ffe3a2','#b87942','#603619','#d89a50'])}
    <linearGradient id="glint" x2="1" y2=".16">
      <stop stop-color="white" stop-opacity="0"/>
      <stop offset=".32" stop-color="#fff5ce" stop-opacity=".14"/>
      <stop offset=".34" stop-color="white" stop-opacity=".03"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="pane"><rect x="4" y="4" width="1224" height="64" rx="32"/></clipPath>
    </defs>
    <rect x="1.7" y="1.7" width="1228.6" height="68.6" rx="34.3" stroke="#26140c" stroke-opacity=".87" stroke-width="3.3" fill="url(#smoke)"/>
    <rect x="1.8" y="1.8" width="1228.4" height="68.4" rx="34.2" stroke="url(#bronze)" stroke-width="1.65" fill="none"/>
    <g clip-path="url(#pane)">
      <path d="M0 26Q614 5 1232 17V0H0Z" fill="#ffddab" opacity=".075"/>
      <path d="M254 70L312 0H427L369 70ZM395 70L453 0H477L419 70ZM932 70L990 0H1110L1052 70Z" fill="url(#glint)"/>
      ${bead}<g transform="translate(0 72) scale(1 -1)">${bead}</g>
      <g transform="translate(1133 36)">
        <path d="M-65 0h46l9 -12m-9 12 9 12M-52 -4l6 4 -6 4m15 -8 6 4 -6 4M-16 0L0 -19 16 0 0 19Z"
          stroke="#edb46e" stroke-width="1.45" stroke-linejoin="round" fill="none" opacity=".84"/>
        <path d="${diamond(0,0,12)}" fill="#692c16" stroke="#eda954" stroke-width="1.6"/>
        <path d="${diamond(0,0,7)}" fill="#61afa2" stroke="#ffd28c" stroke-width="1.2"/>
      </g>
    </g>
    <path d="M7 34Q11 5 37 5H1164" stroke="#ffe0a6" stroke-width="1" fill="none" opacity=".51"/>
    <path d="M19 62Q25 67 39 67H1165" stroke="#eabb77" stroke-width="1" fill="none" opacity=".4"/>`);
}
async function liveHud(raw){
  await raw('hud-rail',glassRail());
  await raw('hud-inset',svg(140,46,`<rect x="1" y="1" width="138" height="44" rx="12" fill="#25130e" opacity=".58"/>
    <path d="M3 9Q5 1 14 1H126Q136 1 138 10" stroke="#28150e" fill="none"/>
    <path d="M2 36Q5 45 14 45H126Q136 45 138 36" stroke="#c89260" stroke-opacity=".7" fill="none"/>`));
  await raw('hud-divider',svg(14,56,`<path d="M7 1V19L2 28L7 37V55M7 19L12 28L7 37" fill="none" stroke="#2b180e" stroke-width="3"/>
    <path d="M7 1V19L2 28L7 37V55M7 19L12 28L7 37" fill="none" stroke="#d89e61" stroke-width="1.6"/>`));
  await raw('hud-options',timber(72,72,36,'<path d="M23 25H49M23 36H49M23 47H49" fill="none" stroke="#ffda91" stroke-width="5.6" stroke-linecap="round"/>'));
  await raw('hud-danger',timber(232,68,31,'<path d="M180 42l5 5 -5 5" stroke="#fdd493" stroke-width="2.4" fill="none" stroke-linejoin="round"/>',true));
  await raw('player',timber(170,60,29,'<path d="M67 12V48" stroke="#25120c" stroke-width="2"/><path d="M69 12V48" stroke="#b37c49"/>'));
  for(const play of [false,true]){
    const shape=play?'M21 15L37 26 21 37Z':'M18 16H23V36H18Z M29 16H34V36H29Z';
    await raw(play?'play-icon':'pause-icon',svg(52,52,`
      <defs>${gradient('key',play?['#849431','#395720']:['#975d35','#532c17','#6d4326'])}</defs>
      <circle cx="26" cy="26" r="25" fill="#2f170c"/>
      <circle cx="26" cy="25" r="23" stroke="#c08550" stroke-width="1.6" fill="url(#key)"/>
      <path d="${shape}" stroke="#ffe0a6" stroke-linejoin="round" fill="#ffe0a6"/>`));
  }
  await raw('forward-icon',svg(30,26,'<path d="M2 4L15 13 2 22Z M15 4L28 13 15 22Z" stroke="#ffdd9e" stroke-width="1.6" stroke-linejoin="round" fill="#ffdd9e"/>'));
  await raw('energy-base',svg(408,26,`<rect x="1" y="1" width="406" height="24" rx="12" stroke="#c39052" stroke-width="1.6" fill="#160d0a"/>
    <rect x="4" y="4" width="400" height="18" rx="9" fill="#291630"/>`));
  // The gems stay inside the fixed caps. Stretch only the polished centre.
  await raw('energy-ready',svg(196,56,`
    <defs>${gradient('rim',['#fff5b4','#ffc967','#a35a19','#ebad45'])}
      ${gradient('stone',['#d599ff','#9d51d5','#7133ab','#4a1f79','#7431aa'])}
    </defs>
    <rect x="1" y="3" width="194" height="53" rx="26.5" fill="#210f0b" fill-opacity=".72"/>
    <rect x="1" y="1" width="194" height="52" rx="26" fill="#753714" stroke="#33150d" stroke-width="2"/>
    <rect x="2" y="1" width="192" height="49" rx="24.5" fill="url(#rim)"/>
    <rect x="5" y="4" width="186" height="43" rx="21.5" stroke="#462047" stroke-width="2" fill="url(#stone)"/>
    <path d="M8 23Q11 6 27 6H169Q185 6 188 23L169 18H27Z" fill="#fff1ff" opacity=".13"/>
    <path d="M11 16Q17 5 28 5H168Q179 5 185 16" stroke="#fff1df" stroke-width="1.3" opacity=".72" fill="none"/>
    <path d="M15 42Q22 47 28 47H168Q176 47 181 42" stroke="#ef9aff" opacity=".55" fill="none"/>
    <g transform="translate(176 26)">
      <path d="M-8 0L0-10 8 0 0 10Z" fill="#57204c" stroke="#ffda87" stroke-width="1.6"/>
      <path d="M-4 0L0-5 4 0 0 5Z" fill="#ffdf91"/>
    </g>`));
}
async function panels(raw){
  await raw('notice',timber(312,54,24,'',true));
  await liveHud(raw);
  await raw('sheet-card',card(false));
  await raw('sheet-chosen',card(true));
  await raw('crew-card',card(false,true));
  await raw('crew-chosen',card(true,true));
  await raw('sheet-title',heading());
  for(const [id,symbol] of [['plus','+'],['minus','-']])await raw('sheet-'+id,change(symbol));
}
module.exports={medal,panels};
