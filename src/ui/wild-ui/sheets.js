import {grid} from './controls.js';
import {panel,gradient,text,diamond,ivory,gold,ink} from './skin.js';
import {lines} from './hud-art.js';

export function translate(label){
 const language=globalThis.WildGuardiansLanguage;
 return label&&language?language.translate(label,language.getLanguage()):label;
}
function frame(c,{w,h}){
 panel(c,w,h,0,ink,22);
 panel(c,w,h,2,gradient(c,0,h,[ivory,'#a55a28',gold]),21);
 panel(c,w,h,4,gradient(c,0,h,['#5e3421','#261812','#382016']),19);
 c.strokeStyle='#b57640';c.lineWidth=1;
 c.beginPath();c.roundRect(8,8,w-16,h-16,14);c.stroke();
 for(const x of [10,w-10])for(const y of [20,h-20])diamond(c,x,y,5,gold);
}
function choice(c,item,image){
 const {w,h,label,detail,disabled}=item;
 panel(c,w,h,0,disabled?'#98795a':gold,12);
 panel(c,w,h,2,gradient(c,0,h,disabled?['#594438','#32241f']:['#a55629','#502510']),11);
 const side=h<88,size=Math.min(side?w*.29:w*.7,side?h-10:h-49,92);
 const x=side?8:(w-size)/2,y=side?(h-size)/2:(h-size-42)/2;
 if(image&&size>0){
  const scale=size/Math.max(image.width,image.height);
  c.save();c.shadowColor='#210f07ab';c.shadowBlur=5;c.shadowOffsetY=3;
  c.drawImage(image,x+(size-image.width*scale)/2,y+(size-image.height*scale)/2,image.width*scale,image.height*scale);c.restore();
 }
 const cx=side&&image?(w+size+8)/2:w/2,limit=2*(w-cx)-12,cy=side?h/2:h-25;
 text(c,label,cx,cy-(detail?9:0),18,ivory,limit);
 text(c,detail,cx,cy+10,14,gold,limit);
}
function paragraph(c,{w,h,label}){
 lines(c,label,0,0,w,h,16);
}
// Factories are evaluated on each invalidation so permissions, costs and
// cooldowns reflect the latest confirmed state, even in an open panel.
export function sheet(model){
 return ({w,h,put})=>{
  const {title,body,buttons=[],cards=[],close,side=false}=model();
  const margin=Math.min(w,h)<460?6:14;
  const cols=cards.length?Math.min(cards.length,w>=640||h<450?4:2):1;
  const rows=Math.ceil(cards.length/cols);
  const width=Math.min(w-2*margin,side?346:cards.length?Math.max(426,cols*164+40):470);
  const x=side?margin:(w-width)/2,inner=width-36;
  const label=translate(body),head=h<450?45:62;
  const note=label?Math.min(h*.25,Math.max(36,Math.ceil(label.length*8/inner)*20+12)):0;
  const buttonCols=buttons.length>4&&h<450?2:1,buttonRows=Math.ceil(buttons.length/buttonCols);
  const bh=Math.min(56,(h-2*margin-head-note-22)/(buttonRows+rows||1)-6);
  const controls=buttonRows*(bh+6);
  const space=rows?Math.min(rows*164,h-2*margin-head-note-22-controls):0;
  const height=head+note+space+controls+22,y=side?h-height-margin:(h-height)/2;
  put({id:'sheet',kind:'custom',x,y,w:width,h:height,paint:frame,block:true});
  put({id:'sheet-title',kind:'title',x:x+16,y:y+9,w:width-(close?77:32),h:head-8,label:translate(title)});
  if(close)put({id:'close',kind:'button',label:'×',aria:translate('Cerrar'),x:x+width-52,y:y+9,w:40,h:Math.min(40,head-4),action:close});
  let top=y+head+4;
  if(rows){
   const box={x:x+18,y:top,w:inner,h:space-6};
   for(const card of grid(cards,box,cols,6)){
    put({...card,label:translate(card.label),detail:translate(card.detail),kind:'custom',paint:choice,primary:true});
   }
   top+=space;
  }
  if(label){
   put({id:'sheet-body',kind:'custom',paint:paragraph,label,x:x+20,y:top,w:inner-4,h:note-6});
   top+=note;
  }
  if(buttonRows){
   const area={x:x+18,y:top,w:inner,h:controls-6};
   for(const button of grid(buttons,area,buttonCols,6)){
    put({kind:'button',...button,label:translate(button.label),detail:translate(button.detail)});
   }
  }
 };
}
