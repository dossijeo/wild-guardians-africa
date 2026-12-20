import {panel,gradient,text,diamond,ivory,gold,ink} from './skin.js';

// Offscreen sprite artwork. The renderer retains the textures while the
// clock, selection, notice lifetime and awakening energy change independently.
function plaque(c,w,h,colors,edge=gold){
 const radius=Math.min(16,h*.35);
 panel(c,w,h,0,ink,radius);
 panel(c,w,h,1.3,gradient(c,0,h,[ivory,edge,'#98501f',edge]),radius-1);
 panel(c,w,h,2.7,gradient(c,0,h,colors),radius-2);
}
export function lines(c,str,x,y,width,h,size){
 let rows;
 do{
  rows=[''];c.font='700 '+size+'px Banga,sans-serif';
  for(const word of str.split(/\s+/)){
   const line=(rows.at(-1)+' '+word).trim();
   if(rows.at(-1)&&c.measureText(line).width>width)rows.push(word);
   else rows[rows.length-1]=line;
  }
  if(rows.length*size*1.22<=h||size<=10)break;
  size-=.5;
 }while(true);
 const step=Math.min(size*1.22,h/rows.length);
 rows.forEach((value,i)=>text(c,value,x,y+(i+.5)*step,size,ivory,width,'left'));
}
export function paintHud(c,item,image){
 const {kind,w,h,label,detail,variant}=item;
 const portrait=variant==='portrait';
 if(kind==='art'){
  if(image){
   c.shadowColor='#210f07ab';c.shadowBlur=4;c.shadowOffsetY=2;
   c.drawImage(image,0,0,w,h);
  }else plaque(c,w,h,['#774022','#361b0e']);
  return;
 }
 if(kind==='ink'){
  c.shadowColor=ink;c.shadowBlur=3;c.shadowOffsetY=1;
  text(c,label,w/2,h*.51,Math.min(18,h*.76),ivory,w*.98);return;
 }
 if(kind==='energy'){
  const ready=item.chosen;
  plaque(c,w,h,ready?['#71481f','#30203d','#542550']:['#664133','#35203a','#2e1927'],ready?'#ffcd54':'#d7a460');
  const icon=portrait?Math.min(h*.45,w*.73):Math.min(h*.82,w*.32);
  const x=portrait?w/2:icon+(w-icon)*.5-2;
  const width=portrait?w-12:w-icon-16;
  if(image)c.drawImage(image,portrait?(w-icon)/2:4,portrait?4:(h-icon)/2,icon,icon);
  text(c,label,x,portrait?h*.55:h*.29,portrait?12:14,gold,width);
  c.save();c.translate(x-width/2,portrait?h*.66:h*.47);
  panel(c,width,h*.24,0,'#1a1025',7);
  const fill=width*item.value;
  if(fill>1)panel(c,fill,h*.24,0,gradient(c,0,h*.24,['#f8cbff','#ba5ad9','#7135cc']),7);
  c.restore();
  text(c,detail,x,portrait?h*.78:h*.6,portrait?12:13,'#fff',width);
  if(!portrait)diamond(c,x,h*.84,3.3,ready?ivory:gold);
  return;
 }
 if(kind==='notice'){
  plaque(c,w,h,item.danger?['#71372b','#341514']:['#463024','#271a15'],item.danger?'#f68f53':'#c39250');
  if(image)c.drawImage(image,3,(h-45)/2,45,45);
  text(c,label,48,17,14,gold,w-90,'left');
  lines(c,detail,48,28,w-90,h-37,12);return;
 }
 if(kind==='dismiss'){
  text(c,'×',w/2,h/2,23,gold,w);return;
 }
 if(kind==='message'){
  plaque(c,w,h,['#513524','#201519']);
  lines(c,label,13,9,w-26,h-18,14);return;
 }
 if(kind==='focus'){
  c.lineWidth=3;c.strokeStyle='#fff9b4';c.shadowColor='#45200d';c.shadowBlur=4;
  c.beginPath();c.roundRect(2,2,w-4,h-4,Math.min(15,h*.28));c.stroke();
 }
}
