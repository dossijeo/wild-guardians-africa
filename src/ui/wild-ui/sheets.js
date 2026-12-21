import {grid} from './controls.js';
import {text,gradient,ink} from './skin.js';
import {button,card,change,disc,heading,paper,paragraph} from './panel-art.js';

export function translate(label){
 const language=globalThis.WildGuardiansLanguage;
 return label&&language?language.translate(label,language.getLanguage()):label;
}

const runes={
 'spell-shield':['#599eae','#103e57'],'spell-growth':['#77a13a','#234319'],
 'spell-multiply':['#9867af','#441f53'],'spell-attack':['#e87928','#7a2814']
};
function portrait(c,image,id,x,y,size){
 if(!image||size<4)return;
 const rune=runes[id],crop=id.startsWith('crop-');
 c.save();c.translate(x,y);
 if(crop||rune||id.startsWith('wall-')){
  const r=size/2;
  disc(c,r,r,r,'#6a3013');
  disc(c,r,r,r-2,gradient(c,0,size,['#fff2ad','#c78328','#f6bd51']));
  const backdrop=crop?['#ffeda7','#e7aa56','#a85629']:rune;
  disc(c,r,r,r-4,backdrop?gradient(c,0,size,backdrop):ink);
  // Transparent crop sprites fit inside the gold rim. Wall art fills its mask.
  if(!crop)c.clip();
  const inner=crop?Math.max(0,size-8):size*.72;
  const scale=backdrop?inner/Math.max(image.width,image.height):size/Math.min(image.width,image.height);
  const dw=image.width*scale,dh=image.height*scale;
  c.drawImage(image,(size-dw)/2,(size-dh)/2,dw,dh);
 }else{
  const scale=size/Math.max(image.width,image.height);
  c.shadowColor='#67291388';c.shadowBlur=4;c.shadowOffsetY=3;
  c.drawImage(image,(size-image.width*scale)/2,(size-image.height*scale)/2,image.width*scale,image.height*scale);
 }
 c.restore();
}
function choice(c,item,image){
 const {w,h,label,detail,disabled,id}=item;
 card(c,item);
 const side=h<98;
 const size=Math.max(0,side?Math.min(w*.31,h-22):Math.min(w*.72,h*.57,h-64,108));
 portrait(c,image,id,side?8:(w-size)/2,side?(h-size)/2:14,size);
 const cx=side?(w+size+5)/2:w/2,limit=Math.max(1,2*(w-cx)-(side?14:18));
 const base=side?8:14+size,space=h-base-(side?8:14);
 const fg=disabled?'#69533a':ink;
 text(c,label,cx,base+space*(detail?.29:.5),Math.min(19,space*.39),fg,limit);
 if(detail){
  if(detail.length>23&&space>=52){
   c.translate(cx-limit/2,base+space*.48);
   paragraph(c,{w:limit,h:space*.53,copy:detail,size:13,color:disabled?fg:'#884114'});
  }else text(c,detail,cx,base+space*.73,Math.min(15,space*.33),disabled?fg:'#884114',limit);
 }
}
// Recompute permissions, costs and cooldowns from the current confirmed state.
export function sheet(model){
 return ({w,h,put})=>{
  const {title,body,buttons=[],cards=[],close,side=false}=model();
  const short=h<450,margin=short||w<480?4:12;
  const maxCols=w<600&&!short?2:cards.length===5&&w>=720?5:cards.length===5?3:4;
  const cols=Math.max(1,Math.min(cards.length,maxCols)),rows=Math.ceil(cards.length/cols);
  const width=Math.min(w-2*margin,side?370:rows?Math.max(470,cols*177+88):524);
  const x=side?margin:(w-width)/2;
  const edge=Math.min(width*.15,short?51:82),pad=edge*.47+5,inner=width-2*pad;
  const label=translate(body),head=short?46:Math.min(69,width*.16);
  const note=label?Math.min(h*.25,Math.max(38,Math.ceil(label.length*8/inner)*20+12)):0;
  const buttonCols=buttons.length>4&&short?2:1,buttonRows=Math.ceil(buttons.length/buttonCols);
  const gap=short?5:9,budget=h-2*margin-head-note-pad-gap;
  const controls=Math.min(buttonRows*(short?52:67),budget*buttonRows/(buttonRows+rows||1));
  const space=rows?Math.min(rows*(short?144:192),budget-controls):0;
  const height=head+gap+space+note+controls+pad,y=side?h-height-margin:(h-height)/2;
  const plaque=Math.min(width*.65,Math.max(240,translate(title).length*21+80));
  put({id:'sheet',kind:'custom',x,y,w:width,h:height,image:'hud-frame',edge,paint:paper,block:true});
  put({id:'sheet-title',kind:'custom',paint:heading,x:x+(width-plaque)/2,y,w:plaque,h:head,title:translate(title),label:translate(title)});
  if(close)put({id:'close',kind:'button',label:'×',aria:translate('Cerrar'),x:x+width-pad-28,y:y+head-37,w:42,h:42,paint:change,action:close});
  let top=y+head+gap;
  if(rows){
   const box={x:x+pad,y:top,w:inner,h:space-gap};
   for(const option of grid(cards,box,cols,gap)){
    put({...option,label:translate(option.label),detail:translate(option.detail),kind:'custom',paint:choice,primary:true});
   }
   top+=space;
  }
  if(label){
   put({id:'sheet-body',kind:'custom',paint:paragraph,label,copy:label,x:x+pad,y:top,w:inner,h:note-5});
   top+=note;
  }
  if(buttonRows){
   const area={x:x+pad,y:top,w:inner,h:controls-gap};
   for(const action of grid(buttons,area,buttonCols,gap)){
    put({kind:'button',...action,label:translate(action.label),detail:translate(action.detail),paint:button});
   }
  }
 };
}
