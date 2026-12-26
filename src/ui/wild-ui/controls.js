// Logical pixels are shared by drawing, pointer hit tests and focus navigation.
export function viewport(width,height){
 const portrait=height>width;
 const scale=Math.min(width/(portrait?390:940),height/(portrait?680:550));
 return {width:width/scale,height:height/scale,scale,portrait};
}
export function grid(items,box,columns,gap=12){
 const rows=Math.ceil(items.length/columns);
 const w=(box.w-gap*(columns-1))/columns,h=(box.h-gap*(rows-1))/rows;
 return items.map((item,i)=>{
  const row=Math.floor(i/columns);
  const empty=Math.max(0,columns-(items.length-row*columns));
  return {...item,x:box.x+(i%columns+empty/2)*(w+gap),y:box.y+row*(h+gap),w,h};
 });
}
export function hit(items,x,y){
 return items.find(item=>item.action&&!item.disabled&&x>=item.x&&x<item.x+item.w&&y>=item.y&&y<item.y+item.h);
}
export function nextFocus(items,id,key,reverse=false){
 const buttons=items.filter(item=>item.action&&!item.disabled);
 const i=buttons.findIndex(item=>item.id===id);
 if(!buttons.length)return;
 if(i<0||key==='Home')return buttons[0];
 if(key==='End')return buttons.at(-1);
 if(key==='Tab')return buttons[(i+(reverse?-1:1)+buttons.length)%buttons.length];
 const current=buttons[i],vertical=key==='ArrowDown'||key==='ArrowUp',sign=key==='ArrowDown'||key==='ArrowRight'?1:-1;
 let best=current,score=Infinity;
 for(const item of buttons){
  const dx=item.x-current.x+(item.w-current.w)/2,dy=item.y-current.y+(item.h-current.h)/2;
  const forward=(vertical?dy:dx)*sign,side=Math.abs(vertical?dx:dy);
  if(forward<=1)continue;
  const cost=forward+side*2;
  if(cost<score){score=cost;best=item;}
 }
 return best;
}

// Native hosts can forward the same logical events without browser elements.
export function controls({change,back}){
 let items=[],focus=null,pressed=null,hover=null;
 const active=()=>items.find(item=>item.id===focus&&!item.disabled&&item.action);
 function reset(){pressed=null;hover=null;}
 function select(button){focus=button?.id??null;change();}
 function adjust(button,x){button.adjust(Math.min(1,Math.max(0,(x-button.x-button.w*.49)/(button.w*.43))));}
 return {
  set(list,preferred=focus,resetPointer=false){
   items=list;if(resetPointer)reset();focus=preferred;
   focus=active()?.id??items.find(item=>item.primary&&item.action&&!item.disabled)?.id??items.find(item=>item.action&&!item.disabled)?.id??null;
  },
  state:()=>({focus,hover,pressed}),
  pointer(type,x,y){
   const button=hit(items,x,y);
   if(type==='cancel'){reset();change();return;}
   if(type==='down'){
    pressed=button?.id??null;
    if(button){select(button);if(button.adjust)adjust(button,x);}
   }else if(type==='move'){
    if(pressed&&active()?.adjust)adjust(active(),x);
    if(hover!==button?.id){hover=button?.id;change();}
   }else if(type==='up'){
    const commit=pressed&&pressed===button?.id&&!button.adjust;
    reset();change();if(commit)button.action();
   }
  },
  key(key,shift=false,repeat=false){
   const button=active();
   if(key==='Escape'){if(!repeat)back();return true;}
   if(key==='Enter'||key===' '){hover=null;if(!repeat&&button)(button.confirm??button.action)();return true;}
   if(!['Tab','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(key))return false;
   if(key==='Tab'){
    const targets=items.filter(item=>item.action&&!item.disabled);
    if(button&&button===(shift?targets[0]:targets.at(-1)))return false;
   }
   if(button?.adjust&&(key==='ArrowLeft'||key==='ArrowRight')){
    button.adjust(Math.max(0,Math.min(1,button.value+(key==='ArrowLeft'?-.05:.05))));
   }else {
    const next=nextFocus(items,focus,key,shift);
    hover=null;select(next);
    if(key!=='Tab')next?.navigate?.();
   }
   return true;
  }
 };
}
