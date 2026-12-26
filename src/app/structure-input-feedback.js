import {Vector3} from 'three';

function paintCursor(c){
 c.beginPath();c.arc(22,22,15,0,Math.PI*2);
 c.lineWidth=2;c.strokeStyle='#d7edade6';c.shadowColor='#bfdc9299';c.shadowBlur=6;c.stroke();
}

// The initial cursor acknowledges input. Picking attaches it to the world
// until the matching client takes ownership of the provisional structure.
export function createStructureInputFeedback({stage,camera,canvas}={}){
 const hud=stage?.wildHud;
 if(!hud||!camera?.isCamera||!canvas)throw TypeError('Invalid structure input feedback');
 const active=new Set(),byId=new Map(),vector=new Vector3();
 let closed=false,sequence=0;
 const detach=hud.layer('placement',({put})=>{
  for(const item of active)if(item.visible)put({id:item.key,kind:'custom',x:item.x-22,y:item.y-22,w:44,h:44,paint:paintCursor});
 });
 function remove(item){
  if(!active.delete(item))return;
  if(item.id)byId.delete(item.id);
  hud.invalidate();
 }
 return {
  start({clientX,clientY},scope=null){
   if(closed||![clientX,clientY].every(Number.isFinite))return null;
   const item={key:'placement-'+(++sequence),x:clientX,y:clientY,visible:true,id:null,point:null,scope};
   active.add(item);hud.invalidate();
   return {
    bind(id,point,currentScope=scope){
     if(!active.has(item)||currentScope!==scope||typeof id!=='string'||!id||byId.has(id)||![point?.x,point?.y,point?.z].every(Number.isFinite))return false;
     if(item.id)byId.delete(item.id);
     item.id=id;item.point={x:point.x,y:point.y,z:point.z};byId.set(id,item);
     return true;
    },
    cancel(){remove(item);},
    cancelUnlessBound(){if(!item.id)remove(item);}
   };
  },
  remove(id,scope=undefined){const item=byId.get(id);if(item&&(scope===undefined||item.scope===scope))remove(item);},
  clearScope(scope){for(const item of active)if(item.scope===scope)remove(item);},
  update(){
   if(closed||!active.size)return;
   camera.updateMatrixWorld();
   const rect=canvas.getBoundingClientRect();
   for(const item of active){
    if(!item.point)continue;
    vector.copy(item.point).project(camera);
    const visible=Math.abs(vector.z)<=1&&Math.abs(vector.x)<=1&&Math.abs(vector.y)<=1;
    const x=rect.left+(vector.x+1)*rect.width/2,y=rect.top+(1-vector.y)*rect.height/2;
    if(item.visible!==visible||visible&&(item.x!==x||item.y!==y))hud.invalidate();
    item.visible=visible;item.x=x;item.y=y;
   }
  },
  dispose(){closed=true;active.clear();byId.clear();detach();}
 };
}
