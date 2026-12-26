import {Scene,OrthographicCamera,Mesh,PlaneGeometry,MeshBasicMaterial,CanvasTexture,SRGBColorSpace,LinearFilter} from 'three';
import {paint} from './skin.js';

// Menu, loading and HUD share one renderer. Only the final owner closes it.
// Three r180 releases its caches without destroying the device it requested.
export function disposeWildRenderer(renderer){
 renderer.dispose();
 const backend=renderer.backend;
 if(!backend?.isWebGPUBackend||!backend.device||backend.parameters?.device!==undefined)return;
 const onLost=renderer.onDeviceLost;
 renderer.onDeviceLost=info=>{
  if(info.reason!=='destroyed')onLost.call(renderer,info);
 };
 backend.context?.unconfigure();
 backend.device.destroy();
}

// Retain each sprite across layout changes. Animation touches mesh transforms
// and uniforms only. A scene change releases the previous screen's sprites.
export function createWildRenderer({surface=(w,h)=>new OffscreenCanvas(w,h)}={}){
 const scene=new Scene(),camera=new OrthographicCamera(0,1,1,0,.1,10);
 camera.position.z=2;
 const quad=new PlaneGeometry(1,1);
 let sprites=new Map(),height=0;
 function build(item,image,ratio){
  const w=Math.ceil(item.w*ratio),h=Math.ceil(item.h*ratio);
  const target=surface(w,h),ctx=target.getContext('2d');
  ctx.scale(w/item.w,h/item.h);
  (item.paint??paint)(ctx,item,image);
  const map=new CanvasTexture(target);
  map.colorSpace=SRGBColorSpace;map.generateMipmaps=false;map.minFilter=LinearFilter;
  const mesh=new Mesh(quad,new MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  scene.add(mesh);return mesh;
 }
 function remove(mesh){
  scene.remove(mesh);mesh.material.map.dispose();mesh.material.dispose();
 }
 function layout(items,view,images,ratio){
  height=view.height;camera.right=view.width;camera.top=height;camera.updateProjectionMatrix();
  const next=new Map();
  for(const [index,item] of items.entries()){
   const image=images.get(item.kind==='logo'?'logo':item.image);
   const id=item.id??'#'+index;
   const key=JSON.stringify([item.kind,item.variant,item.label,item.detail,item.icon,item.chosen,item.primary,item.danger,item.disabled,item.adjust?item.value:null,
    item.w,item.h,image?item.image??'logo':null,ratio]);
   const old=sprites.get(id);
   let mesh;
   if(old?.key===key){mesh=old.mesh;sprites.delete(id);}
   else mesh=build(item,image,['veil','shade'].includes(item.kind)?32/Math.max(item.w,item.h):item.type==='overlay'?Math.min(ratio,720/Math.max(item.w,item.h)):ratio);
   mesh.renderOrder=index;
   next.set(id,{key,item,mesh});
  }
  for(const {mesh} of sprites.values())remove(mesh);
  sprites=next;
 }
 function draw(renderer,state,seconds,style,age,clearFrame=false,opacity=1){
  const intro=style.reduced?1:1-Math.pow(Math.max(0,1-age/.26),3);
  for(const {mesh,item} of sprites.values()){
   const focused=item.action&&item.id===(state.hover??state.focus);
   let scale=item.scale??(focused?1.035:1);
   if(state.pulse!=null&&state.pulse===item.id)scale*=1+state.strength;
   if(item.action&&state.pressed===item.id)scale=.96;
   let {x,y,w,h}=item;
   if(item.kind==='door'){
    if(x+w+(scale-1)*(w-h/2)>camera.right-2)scale=1;
    x+=(scale-1)*(w-h)/2;
   }
   if(item.kind==='progress'){
    if(item.value==null){if(!style.reduced)x+=w*.65*(.5+.5*Math.sin(seconds*3));else x+=w*.325;w*=.35;}
    else w*=item.value;
    mesh.visible=w>0;
   }
   mesh.material.opacity=(item.disabled&&!item.keepBright ? .76 : 1)*intro*opacity*(item.opacity??1);
   mesh.material.color.setScalar(focused?1.32+.25*style.glow:item.action&&!item.primary ? .86 : 1);
   mesh.scale.set(w*scale,h*scale,1);
   mesh.position.set(x+w/2,height-y-h/2-(1-intro)*14,0);
  }
  const clear=renderer.autoClear;
  try{renderer.autoClear=clearFrame;renderer.render(scene,camera);}
  finally{renderer.autoClear=clear;}
 }
 return {layout,draw,dispose(){for(const {mesh} of sprites.values())remove(mesh);sprites.clear();quad.dispose();}};
}
