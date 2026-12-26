import {drawLoadingFrame} from '../loading-frame.js';
import {panel,gradient,text,diamond,ivory,gold,ink} from './skin.js';

const walnut='#502511';
export function paragraph(c,{w,h,copy,size=15,color=ink}){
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

export function disc(c,x,y,r,color){
 c.beginPath();c.arc(x,y,Math.max(0,r),0,Math.PI*2);c.fillStyle=color;c.fill();
}

export function wood(c,w,h,green=false){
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

export function paper(c,{w,h,edge},frame){
 const inset=edge*.32;
 c.save();c.translate(inset,inset);
 const width=w-2*inset,height=h-2*inset;
 panel(c,width,height,0,'#edc589',9);
 if(frame?.frame_center)c.drawImage(frame.frame_center,0,0,width,height);
 c.restore();
 if(frame)drawLoadingFrame(c,w,h,frame,edge);
}

export function heading(c,{w,h,title,subtitle}){
 wood(c,w,h);
 for(const x of [h*.38,w-h*.38]){
  diamond(c,x,h/2,h*.13,gold);diamond(c,x,h/2,h*.075,walnut);
 }
 c.shadowColor='#210700';c.shadowBlur=3;c.shadowOffsetY=2;
 text(c,title,w/2,h*(subtitle?.39:.49),h*(subtitle?.47:.52),ivory,w-h*1.22,'center',true);
 if(subtitle)text(c,subtitle,w/2,h*.76,Math.min(14,h*.205),gold,w-h);
}

export function card(c,{w,h,chosen}){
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

export function change(c,{w,h,label,disabled}){
 const r=Math.min(w,h)/2-1;
 disc(c,w/2,h/2,r,walnut);
 disc(c,w/2,h/2,r-2,gold);
 disc(c,w/2,h/2,r-4,gradient(c,0,h,disabled?['#bb9771','#906d43']:label==='+'?['#a6c837','#406318']:['#da8035','#883210']));
 text(c,label,w/2,h*.5,r*1.35,ivory,w*.65);
}

export function button(c,{w,h,label,detail,primary,chosen,disabled,adjust,value}){
 wood(c,w,h,(primary||chosen)&&!disabled);
 c.shadowColor=ink;c.shadowBlur=2;c.shadowOffsetY=1;
 const left=adjust?18:w/2,limit=adjust?w*.4:w-26,align=adjust?'left':'center';
 text(c,label,left,h*(detail?.34:.5),Math.min(21,h*(detail?.32:.42)),ivory,limit,align);
 if(detail)text(c,detail,left,h*.7,Math.min(16,h*.27),gold,limit,align);
 if(adjust){
  c.shadowBlur=0;c.shadowOffsetY=0;
  c.fillStyle=ink;c.fillRect(w*.49,h/2-4,w*.43,8);
  c.fillStyle=gold;c.fillRect(w*.49,h/2-3,w*.43*value,6);
  diamond(c,w*(.49+.43*value),h/2,Math.min(h*.2,9),ivory);
 }
}
