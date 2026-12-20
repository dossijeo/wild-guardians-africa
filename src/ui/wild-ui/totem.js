import {Scene,PerspectiveCamera,Vector3,HemisphereLight,DirectionalLight,PointLight,Box3,PlaneGeometry,Mesh,MeshBasicMaterial,CanvasTexture,SRGBColorSpace,Sprite,SpriteMaterial,AdditiveBlending} from 'three';
import {createFireflies} from './fireflies.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

// Doorways on the original ten-unit sanctuary, from the authored menu.
const doors={
 continue:[.091,8.567,-1.746],new:[.14,7.02,1.09],options:[.162,4.866,1.646],
 library:[.154,2.996,1.176],exit:[.085,1.015,1.127]
};
export function frame(camera,{width,height,portrait},trip={},drift=0){
 const {progress:t=0,sway=0,arc=0}=trip;
 const door=doors[trip.door]??doors.new;
 const distance=10/(2*Math.tan(16*Math.PI/180)*Math.min(.652,width/height*1.03));
 const end=portrait?11.8:10.2;
 const y=4.85+(door[1]-4.85)*t;
 // Fixed field of view. Approach the chosen terrace on a shallow arc,
 // with the eye travelling farther sideways than the gaze.
 camera.aspect=width/height;
 camera.position.set(
  distance*(.014+drift)*(1-t)+(door[0]+.72)*t+sway,
  y+distance*.115*(1-t)+.65*t+.38*arc,
  distance*(1-t)+(door[2]+end)*t+.68*arc
 );
 camera.lookAt(door[0]*t+sway*.18,y,door[2]*t);
 camera.updateProjectionMatrix();
 camera.projectionMatrix.elements[8]=(portrait ? .23 : .035)*(1-t);
 camera.projectionMatrix.elements[9]=.115*(1-t);
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
 camera.updateMatrixWorld();
}

// The same resting camera projects the control centres and the model.
export function doorLayout(view){
 const camera=new PerspectiveCamera(32,1,.1,120);
 frame(camera,view);
 const {width:w,height:h}=view;
 return Object.entries(doors).map(([id,point])=>{
  const p=new Vector3(...point).project(camera);
  const x=(p.x+1)*w/2,y=(1-p.y)*h/2;
  const size=Math.min(52,h*.069),width=Math.min(size*4.05,w-x+size*.5-10);
  return {id,x:x-size/2,y:y-size/2,w:width,h:size};
 });
}

function ground(image){
 const canvas=new OffscreenCanvas(1024,1024),ctx=canvas.getContext('2d');
 ctx.drawImage(image,0,0,1024,1024);image.close();
 // Bake the contact shadow and the soft perimeter once, in ground UVs.
 const radial=(inner,outer,mode)=>{
  const wash=ctx.createRadialGradient(512,512,inner,512,512,outer);
  wash.addColorStop(0,'#1a0c06');wash.addColorStop(.55,'#1a0c0666');wash.addColorStop(1,'#1a0c0600');
  ctx.globalCompositeOperation=mode;ctx.fillStyle=wash;ctx.fillRect(0,0,1024,1024);
 };
 radial(65,186,'source-over');radial(235,510,'destination-in');
 const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
 const plane=new Mesh(new PlaneGeometry(30,26),new MeshBasicMaterial({map,transparent:true,depthWrite:false}));
 plane.rotation.x=-Math.PI/2;plane.position.y=-.065;
 return plane;
}
export async function createTotem(url,signal){
 const response=await fetch(url,{signal});
 if(!response.ok)throw Error('Sanctuary model HTTP '+response.status);
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 const {scene:model}=await loader.parseAsync(await response.arrayBuffer(),'');
 const scene=new Scene(),camera=new PerspectiveCamera(32,1,.1,120);
 const glow=new OffscreenCanvas(128,128),painter=glow.getContext('2d');
 const halo=painter.createRadialGradient(64,64,0,64,64,64);
 halo.addColorStop(0,'#fff');halo.addColorStop(.28,'#ffffffaa');halo.addColorStop(1,'#ffffff00');
 painter.fillStyle=halo;painter.fillRect(0,0,128,128);
 const map=new CanvasTexture(glow);
 const lights=Object.values(doors).map(anchor=>{
  const light=new Sprite(new SpriteMaterial({map,color:anchor===doors.new?0xaeff37:0xffb134,depthWrite:false,
   transparent:true,blending:AdditiveBlending,depthTest:false}));
  light.position.fromArray(anchor);light.renderOrder=2;
  scene.add(light);
  return {anchor,light};
 });
 const box=new Box3().setFromObject(model),center=box.getCenter(new Vector3());
 const scale=10/(box.max.y-box.min.y);
 model.scale.setScalar(scale);
 model.position.set(-center.x,-box.min.y,-center.z).multiplyScalar(scale);
 // The valley sun is behind the right-hand terraces. Neither the sun nor
 // the building moves, so the depth map can be reused across camera moves.
 const sun=new DirectionalLight(0xffb358,3.8);
 sun.position.set(9,12,-6);
 sun.target.position.set(0,4.8,0);
 sun.castShadow=true;
 sun.shadow.mapSize.set(1024,1024);
 Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.5,far:24});
 sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.normalBias=.018;sun.shadow.bias=-.0003;
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 model.traverse(object=>{
  if(!object.isMesh)return;
  object.castShadow=true;object.receiveShadow=true;
  const material=object.material;
  material.normalScale.setScalar(.78);
  material.roughness=.81;
  material.metalness=.28;
  material.aoMap=material.roughnessMap;
 });
 const fill=new DirectionalLight(0xffebcc,.25);fill.position.set(-4,6,9);
 const lamp=new PointLight(0xffab39,8,7);
 const fire=new PointLight(0xff9a27,5,4);fire.position.set(.9,1.8,3.8);
 const ambient=new HemisphereLight(0xc2cdff,0xf5ae7f,.28);
 scene.add(model,ambient,sun,sun.target,fill,lamp,fire);
 const fireflies=createFireflies(scene);
 function draw(renderer,view,seconds,style,trip,focus){
  const door=doors[trip.moving||trip.progress?trip.door:focus]??doors.new;
  frame(camera,view,trip,style.reduced?0:Math.sin(seconds*.5)*.021);
  lamp.position.set(door[0],door[1],door[2]+2);
  lamp.intensity=style.glow*(16+Math.sin(seconds*2)*2);
  lamp.color.set(door===doors.new?0xb4ff46:0xffac29);
  sun.intensity=2.2+style.sun*5;
  fill.intensity=.20+style.sun*.55;
  fireflies.update(camera,seconds,style,trip.arc,door);
  for(const {anchor,light} of lights){
   const active=anchor===door;
   light.scale.setScalar(active?2.45:1.75);
   light.material.opacity=style.glow*(active ? .58+.08*Math.sin(seconds*2.7):.32)*(1-trip.progress);
  }
  const clear=renderer.autoClear;
  try{renderer.autoClear=false;renderer.render(scene,camera);}
  finally{renderer.autoClear=clear;}
 }
 function dispose(){
  fireflies.dispose();sun.shadow.dispose();
  const textures=new Set();
  scene.traverse(object=>{
   if(!object.isMesh)return;
   object.geometry.dispose();
   for(const value of Object.values(object.material))if(value?.isTexture)textures.add(value);
   object.material.dispose();
  });
  for(const texture of textures){texture.dispose();texture.image?.close?.();}
  for(const {light} of lights)light.material.dispose();
  map.dispose();scene.clear();
 }
 if(signal.aborted){dispose();signal.throwIfAborted();}
 return {draw,dispose,addGround:image=>scene.add(ground(image))};
}
