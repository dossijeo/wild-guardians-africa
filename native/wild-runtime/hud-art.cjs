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
async function panels(raw){
  await raw('notice',svg(258,58,`
    <rect x="1" y="3" width="256" height="55" rx="14" fill="#240e05" opacity=".36"/>
    <rect x="1" y="1" width="256" height="54" rx="13" fill="#fff" stroke="#79441e" stroke-width="2"/>
    <rect x="4" y="4" width="250" height="48" rx="10" fill="none" stroke="#e9c990" stroke-width="1"/>`));
  await raw('player',svg(144,54,`<defs>${gold}${gradient('wood',['#955529','#542a15','#35170c'])}</defs>
    <rect x="0" y="1" width="144" height="53" rx="26" fill="#271305"/>
    <rect x="1.5" y="1.5" width="141" height="50" rx="25" fill="url(#gold)"/>
    <rect x="3.5" y="3.5" width="137" height="46" rx="23" fill="url(#wood)"/>
    <path d="M56 11V42" stroke="#32170a" stroke-width="2"/>
    <path d="M57 11V42" stroke="#d0924d"/>`));
  for (const play of [false,true]) {
    const shape=play?'M18 12L33 22 18 32Z':'M15 14H19V30H15Z M25 14H29V30H25Z';
    await raw(play?'play-icon':'pause-icon',svg(44,44,`
      <defs>${gold}${gradient('key',play?['#a8cd41','#376414']:['#cc8137','#75320f'])}</defs>
      <circle cx="22" cy="22" r="22" fill="#2f170c"/>
      <circle cx="22" cy="22" r="21" fill="url(#gold)"/>
      <circle cx="22" cy="22" r="18.5" fill="url(#key)"/>
      <path d="${shape}" stroke="#fff7d9" stroke-linejoin="round" stroke-width="1.8" fill="#fff7d9"/>`));
  }
  await raw('forward-icon',svg(24,22,'<path d="M2 4L12 11 2 18Z M12 4L22 11 12 18Z" stroke="#ffdb81" stroke-width="1.6" stroke-linejoin="round" fill="#ffdb81"/>'));
  await raw('sheet-card',card(false));
  await raw('sheet-chosen',card(true));
  await raw('crew-card',card(false,true));
  await raw('crew-chosen',card(true,true));
  await raw('sheet-title',heading());
  for(const [id,symbol] of [['plus','+'],['minus','-']])await raw('sheet-'+id,change(symbol));
}
module.exports={medal,panels};
