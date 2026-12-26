import {
 Color,LinearFilter,Mesh,MeshBasicMaterial,OrthographicCamera,PlaneGeometry,Scene,SRGBColorSpace,Texture,Vector4
} from 'three';
import {installWebGpuTextureBindingInitialization} from '../../rendering/webgpu-texture-binding-initialization.js';
import {WebGPURenderer,MeshBasicNodeMaterial} from 'three/webgpu';
import {texture,sampler,uv,uniform,wgslFn,wgsl,sRGBTransferEOTF} from 'three/tsl';
import {CinematicPlayer,language} from '../cinematic-player.js';
import {drawPencil,strokes} from '../pencil-wgsl.js';
import {createSurface} from './surface.js';

const pencil=wgslFn(drawPencil,[wgsl(strokes)]);
const say=(es,en)=>language()==='ES'?es:en;
const mix=(a,b,t)=>a+(b-a)*t;

export function layerPose(motion,width,height,t,reduced){
 const w=Math.max(width,height*16/9),h=w*9/16;
 if(reduced)return {x:0,y:0,w,h};
 const scale=mix(motion.startScale,motion.endScale,t);
 return {x:w*mix(motion.startXPercent,motion.endXPercent,t)/100,
  y:-h*mix(motion.startYPercent,motion.endYPercent,t)/100,w:w*scale,h:h*scale};
}
function illustration(image,raw=false){
 const map=new Texture(image);
 if(raw)map.flipY=false;
 else map.colorSpace=SRGBColorSpace;
 map.generateMipmaps=false;map.minFilter=LinearFilter;map.needsUpdate=true;
 return map;
}

export class WildCinema extends CinematicPlayer{
 constructor(options){
  super({...options,pencilBackend:'wild'});
  this.shared=options.renderer;
 }
 async mount(token){
  const renderer=this.renderer=this.shared??new WebGPURenderer({alpha:true,antialias:false});
  const canvas=renderer.domElement;
  this.life=new AbortController();
  if(!this.shared){
   this.previousFocus=document.activeElement;
   canvas.tabIndex=0;
   canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;z-index:1000;touch-action:none';
   this.host.append(canvas);
   renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1));
   await renderer.init();
   if(this.token!==token)return;
   if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
   installWebGpuTextureBindingInitialization(renderer);
  }else{
   let resume=false;
   document.addEventListener('visibilitychange',()=>{
    if(document.hidden){resume=!this.voice.paused;this.voice.pause();}
    else if(resume&&!this.finishing){resume=false;this.voice.play().catch(()=>{});}
   },{signal:this.life.signal});
  }
  this.scene=new Scene();this.scene.background=new Color(0x080506);
  this.camera=new OrthographicCamera(-1,1,1,-1,.1,10);
  this.camera.position.z=2;
  this.quad=new PlaneGeometry(1,1);
  this.status=say('Cargando cinemática…','Loading cinematic…');
  this.exit=this.exitLabel??say('Saltar cinemática','Skip cinematic');
  this.action=()=>this.finish(token);
  this.surface=createSurface(renderer,{
   style:{reduced:this.reduced,glow:1},back:()=>this.action?.(),
   layout:view=>this.layout(view),draw:view=>this.draw(view)
  });
  const rerender=()=>this.surface.render();
  window.addEventListener('resize',rerender,{signal:this.life.signal});
  this.surface.render();
 }
 layout({width:w,height:h,portrait}){
  const list=[];
  if(this.caption){
   const height=portrait?202:126;
   list.push({kind:'shade',x:0,y:h-height-140,w,h:height+140},
    {kind:'subtitle',label:this.caption,x:(w-Math.min(w-24,810))/2,y:h-height-71,w:Math.min(w-24,810),h:height});
  }
  if(this.status)list.push({kind:'caption',label:this.status,x:12,y:h*.5-25,w:w-24,h:50});
  if(this.action)list.push({id:'skip',icon:'back',label:this.exit,x:w-262,y:h-62,w:246,h:48,action:this.action});
  return list;
 }
 createPencil(){
  // The same WGSL as the standalone player. No canvas copies or second
  // device for a frame. Only the background layer uses the drawing guide.
  const material=new MeshBasicNodeMaterial({transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
  this.params=uniform(new Vector4());
  return material;
 }
 async present({scene,images,guide,lang},token){
  if(this.layers){
   await this.dissolve(1,0,token);
   if(token!==this.token)return;
   this.clearLayers();
  }
  this.caption=lang==='ES'?scene.narrationRaw:scene.narrationRawEN;
  this.status=null;
  this.layers=images.map((image,i)=>{
   const sketch=i===0&&guide;
   const map=illustration(image,!!sketch);
   let material;
   if(sketch){
    const mask=illustration(guide,true);
    const color=texture(map);
    this.params.value.set(0,Number(scene.id)*.173,image.naturalWidth,image.naturalHeight);
    material=this.pencil;
    material.colorNode=sRGBTransferEOTF(pencil(uv().flipY(),color,texture(mask),sampler(color),this.params).rgb);
    material.needsUpdate=true;
    material.userData.guide=mask;
   }else material=new MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
   const mesh=new Mesh(this.quad,material);
   mesh.renderOrder=i;this.scene.add(mesh);
   return {mesh,map,motion:scene.layers[i].motion};
  });
  this.progress=0;
  this.surface.refresh();
  await this.dissolve(0,1,token);
 }
 async dissolve(from,to,token){
  const start=performance.now();
  while(this.token===token){
   const t=Math.min(1,(performance.now()-start)/(this.delay*.55));
   for(const {mesh} of this.layers)mesh.material.opacity=mix(from,to,t);
   this.surface.render(0,true);
   if(t===1)return;
   await new Promise(resolve=>requestAnimationFrame(resolve));
  }
 }
 animate(elapsed,duration,guide){
  if(!this.surface)return;
  this.progress=Math.min(1,elapsed/duration);
  if(guide)this.params.value.x=Math.min(1,2*this.progress);
  this.surface.render(elapsed,!this.reduced||!elapsed);
 }
 draw({width,height}){
  const cam=this.camera;
  cam.left=-width/2;cam.right=width/2;cam.top=height/2;cam.bottom=-height/2;cam.updateProjectionMatrix();
  for(const {mesh,motion} of this.layers??[]){
   const pose=layerPose(motion,width,height,this.progress,this.reduced);
   mesh.position.set(pose.x,pose.y,0);mesh.scale.set(pose.w,pose.h,1);
  }
  this.renderer.render(this.scene,cam);
 }
 clearLayers(){
  for(const {mesh,map} of this.layers??[]){
   this.scene.remove(mesh);
   map.dispose();
   mesh.material.userData.guide?.dispose();
   if(mesh.material!==this.pencil)mesh.material.dispose();
  }
  this.layers=null;
 }
 cover(){
  this.clearLayers();
  this.status=this.caption=this.action=null;
  this.surface?.refresh();this.surface?.render();
 }
 retry(complete){
  this.status=say('No se pudo continuar. Inténtalo de nuevo.','Could not continue. Please try again.');
  this.exit=say('Reintentar','Retry');
  this.action=complete;
  this.surface?.refresh();this.surface?.render();
 }
 fade(){}
 unmount(){
  this.life?.abort();
  this.clearLayers();
  this.surface?.dispose();this.surface=null;
  this.quad?.dispose();this.quad=null;
  if(this.renderer&&!this.shared){
   this.renderer.domElement.remove();this.renderer.dispose();
   this.previousFocus?.focus?.({preventScroll:true});
  }
  this.renderer=null;
 }
}
