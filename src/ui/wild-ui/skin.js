// Static sprite artwork. Labels are rasterized only when their content changes.
// Layout, focus, motion, composition and input all belong to Wild UI.
const ink='#28130e',ivory='#fff4d2',gold='#ffd581';
function gradient(c,y,h,colors){
 const g=c.createLinearGradient(0,y,0,y+h);
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
 return g;
}
function panel(c,w,h,inset,paint,r=13){
 c.beginPath();c.roundRect(inset,inset,w-2*inset,h-2*inset,r);c.fillStyle=paint;c.fill();
}
function text(c,str,x,y,size,color,limit,align='center',heading=false){
 if(!str)return;
 c.textAlign=align;c.textBaseline='middle';
 c.font=heading?size+'px "Ga Maamli",serif':'700 '+size+'px "Banga",sans-serif';
 const scale=Math.min(1,limit/Math.max(1,c.measureText(str).width));
 if(scale<1)c.font=heading?size*scale+'px "Ga Maamli",serif':'700 '+size*scale+'px "Banga",sans-serif';
 c.fillStyle=color;c.fillText(str,x,y,limit);
}
function diamond(c,x,y,r,color){
 c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();
 c.fillStyle=color;c.fill();
}
function ornament(c,w,y){
 for(const side of [-1,1]){
  const x=w/2+side*22;
  c.fillStyle=gold;c.fillRect(x,y,side*w*.24,1.3);
  diamond(c,x,y,3,gold);diamond(c,x+side*w*.24,y,2,gold);
 }
 diamond(c,w/2,y,9,gold);diamond(c,w/2,y,5,ink);diamond(c,w/2,y,2,gold);
}
const paths={
 zoom:'M2 9a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M14 14L22 22M6 9H12M9 6V12',
 new:'M12 21V12M12 15Q1 14 2 5Q12 5 12 15M12 12Q12 2 22 3Q22 12 12 12',
 continue:'M3 11L12 3L21 11V21H15V14H9V21H3ZM1 12L12 2L23 12',
 options:'M3 6H21M3 12H21M3 18H21M8 4V8M16 10V14M10 16V20',
 library:'M2 4Q7 2 12 6Q17 2 22 4V20Q17 18 12 22Q7 18 2 20ZM12 6V21',
 exit:'M11 3H4V21H11M9 12H22M17 7L22 12L17 17',
 back:'M22 12H3M11 4L3 12L11 20',
 play:'M6 3L21 12L6 21Z',
 audio:'M3 9H8L14 4V20L8 15H3ZM18 8Q22 12 18 16',
 mute:'M3 9H8L14 4V20L8 15H3ZM17 9L23 15M23 9L17 15',
 check:'M3 13L9 19L21 5'
};
function icon(c,key,x,y,size,color){
 c.save();c.translate(x-size/2,y-size/2);c.scale(size/24,size/24);
 c.strokeStyle=color;c.lineWidth=2;c.lineJoin='round';c.lineCap='round';
 c.stroke(new Path2D(paths[key]));c.restore();
}
export {panel,gradient,text,diamond,ivory,gold,ink};
export function paint(c,item,image){
 const {w,h,kind,label,detail,primary,chosen,value}=item;
 const bright=primary||chosen;
 if(kind==='veil'){
  panel(c,w,h,0,'rgba(14,9,10,.66)',0);return;
 }
 if(kind==='logo'){
  if(image){
   const ratio=Math.min(w/image.width,h/image.height);
   c.shadowColor='#210d05aa';c.shadowBlur=6;c.shadowOffsetY=3;
   c.drawImage(image,(w-image.width*ratio)/2,(h-image.height*ratio)/2,image.width*ratio,image.height*ratio);
  }
  return;
 }
 if(kind==='door'){
  const r=h*.5,y=h/2,x=r;
  const light=primary?'#c6fb77':'#ffce68';
  const base=primary?['#466423','#293a19','#182316']:['#73431f','#412513','#2b160d'];
  c.save();c.translate(r,h*.112);
  panel(c,w-r,h*.776,0,'#2c1409',9);
  panel(c,w-r,h*.776,1,gradient(c,0,h,[ivory,'#a96328','#ffdd89']),8);
  panel(c,w-r,h*.776,2.4,gradient(c,0,h,base),7);
  text(c,label,h*.63,y-h*.112,h*.375,ivory,w-h*1.62,'left');
  diamond(c,w-r-h*.26,y-h*.112,h*.07,light);diamond(c,w-r-h*.26,y-h*.112,h*.034,ink);c.restore();
  // Cut the plaque away behind the medallion. The terrace lights remain
  // visible through the tinted centre, even when the symbol has focus.
  c.save();
  c.beginPath();c.arc(x,y,r*.89,0,Math.PI*2);
  c.globalCompositeOperation='destination-out';c.fillStyle='#fff';c.fill();
  c.globalCompositeOperation='source-over';c.fillStyle=primary?'#213910be':'#341904ae';c.fill();
  c.strokeStyle='#321803';c.lineWidth=3.5;c.stroke();
  c.shadowBlur=5;c.shadowColor=light;c.strokeStyle=light;c.lineWidth=1.65;c.stroke();
  icon(c,item.icon,x,y,h*.49,primary?'#ebffb1':'#fff0bc');
  c.restore();
  return;
 }
 if(kind==='title'||kind==='caption'){
  const title=kind==='title';
  c.shadowColor='#1c0b05';c.shadowBlur=6;c.shadowOffsetY=2;
  text(c,label,w/2,h*(title?.38:.5),title?h*.65:Math.min(21,h*.68),title?ivory:gold,w*.96,'center',title);
  if(title)ornament(c,w,h*.86);return;
 }
 if(kind==='subtitle'){
  c.shadowColor='#08040a';c.shadowBlur=6;c.shadowOffsetY=1;
  let size=20,lines;
  do{
   c.font='700 '+size+'px "Banga", sans-serif';
   lines=[''];
   for(const word of label.split(/\s+/)){
    const line=(lines.at(-1)+' '+word).trim();
    if(c.measureText(line).width>w-16)lines.push(word);
    else lines[lines.length-1]=line;
   }
   if(lines.length*size*1.2<h-8)break;
  }while(--size>11);
  lines.forEach((line,i)=>text(c,line,w/2,h-9-(lines.length-i-.5)*size*1.2,size,ivory,w-12));
  return;
 }
 if(kind==='shade'){
  c.fillStyle=gradient(c,0,h,['#0d080300','#0d0803b0','#0d0803ec']);c.fillRect(0,0,w,h);return;
 }
 if(kind==='plate'){
  panel(c,w,h,0,ink);panel(c,w,h,2,gold);panel(c,w,h,4,gradient(c,0,h,['#62391e','#281610','#422517']));
  return;
 }
 if(kind==='track'){
  panel(c,w,h,0,ink);panel(c,w,h,2,'#765139');
  return;
 }
 if(kind==='progress'){
  panel(c,w,h,0,gradient(c,0,h,[ivory,'#ffb535','#c45315']));
  return;
 }
 const r=Math.min(h*.32,15),base=item.danger?['#a23e26','#601c14']:['#744427','#462718','#311911'];
 panel(c,w,h,0,'#1c0d0a',r+2);
 panel(c,w,h,2,gradient(c,0,h,bright?['#fff2a1','#fa9d23','#fff5a8']:['#ffc478','#a15b29','#df9956']),r);
 panel(c,w,h,4,bright?gradient(c,0,h,['#ffe398','#ffb332','#e48015']):gradient(c,0,h,base),r-2);
 if(kind==='chapter'){
  const art=Math.round(Math.min(w*.24,h*1.52));
  if(image){
   c.save();c.beginPath();c.roundRect(5,5,art,h-10,9);c.clip();
   c.drawImage(image,5,5,art,h-10);c.restore();
  }else{
   diamond(c,art/2+5,h/2,17,'#91532e');
   c.strokeStyle=gold;c.lineWidth=2;c.beginPath();c.arc(art/2+5,h/2-2,4,Math.PI,2*Math.PI);c.stroke();
   c.fillStyle=gold;c.fillRect(art/2-1,h/2-2,12,9);
  }
  text(c,label,art+16,h*.36,Math.min(23,h*.33),ivory,w-art-50,'left');
  text(c,detail,art+16,h*.72,Math.min(15,h*.26),gold,w-art-48,'left');
  if(!item.disabled)icon(c,'play',w-23,h/2,20,gold);
  return;
 }
 if(kind==='card'){
  c.save();c.beginPath();c.roundRect(5,5,w-10,h-10,r-3);c.clip();
  if(image){
   const ratio=Math.max(w/image.width,h/image.height),iw=ratio*image.width,ih=ratio*image.height;
   c.drawImage(image,(w-iw)/2,(h-ih)/2,iw,ih);
  }
  c.fillStyle=gradient(c,h*.35,h*.65,['#160b0300','#170a0377','#100705ff']);c.fillRect(0,0,w,h);
  c.restore();
  text(c,label,w/2,h-23,Math.min(24,h*.21),ivory,w-22);
  if(chosen){
   c.fillStyle=gold;c.beginPath();c.arc(w-23,23,14,0,2*Math.PI);c.fill();
   icon(c,'check',w-23,23,17,ink);
  }
  return;
 }
 const fg=bright?ink:ivory,accent=bright?'#682c10':gold;
 const size=Math.min(25,h*.43);
 if(item.adjust){
  text(c,label,16,h*(detail?.34:.5),size*.85,ivory,w*.4,'left');
  if(detail)text(c,detail,16,h*.71,Math.min(16,h*.27),gold,w*.4,'left');
  c.fillStyle='#26170e';c.fillRect(w*.49,h/2-4,w*.43,8);
  c.fillStyle=gold;c.fillRect(w*.49,h/2-3,w*.43*value,6);
  diamond(c,w*(.49+.43*value),h/2,9,ivory);return;
 }
 if(item.icon){
  const x=label?Math.min(39,h*.59):w/2;
  if(label){
   diamond(c,x,h/2,h*.365,bright?'#a2491c':'#2b130b');
   diamond(c,x,h/2,h*.32,bright?'#693213':'#512a15');
  }
  icon(c,item.icon,x,h/2,Math.min(h*.38,24),gold);
  if(label){
   text(c,label,x+h*.55,h*.5,size,fg,w-x-h*.55-28,'left');
   diamond(c,w-20,h/2,4,accent);
  }
 }else{
  text(c,label,w/2,h*(detail?.32:.5),size,fg,w-22);
  if(detail)text(c,detail,w/2,h*.7,Math.min(17,h*.27),accent,w-22);
 }
}
