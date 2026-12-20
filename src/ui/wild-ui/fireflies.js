import {
 AdditiveBlending,CanvasTexture,Color,DynamicDrawUsage,InstancedMesh,
 Matrix4,MeshBasicMaterial,PlaneGeometry,PointLight,Vector3
} from 'three';

// Front edge in model space at half-unit height intervals, from the sanctuary art.
const terrace=[3.94,3.91,3.49,3.09,3.31,2.84,2.29,2.30,2.39,2.22,1.64,1.68,1.55,1.18,.96,-.13,-.66,-1.35,-1.21,-1.63,-2];
const palette=[0xffbd36,0x51f9d1,0xc283ff,0xffaf39,0x7adfff,0xffdf62,0x52ffad,0xff8a35];
const count={low:26,balanced:43,high:58};
const capacity=count.high;

function sparkTexture(){
 const canvas=new OffscreenCanvas(128,128),ctx=canvas.getContext('2d');
 const spot=ctx.createRadialGradient(64,64,0,64,64,64);
 for(const [at,color] of [[0,'#fff'],[.075,'#fff'],[.13,'#ffffffaa'],[.25,'#ffffff44'],[.55,'#ffffff12'],[1,'#ffffff00']])
  spot.addColorStop(at,color);
 ctx.fillStyle=spot;ctx.fillRect(0,0,128,128);
 return new CanvasTexture(canvas);
}

// One draw for all the luminous motes. Only a few near the stone cast light.
// Leave depth testing on so that a terrace can hide a passing firefly.
export function createFireflies(scene){
 const map=sparkTexture();
 const swarm=new InstancedMesh(new PlaneGeometry(1,1),new MeshBasicMaterial({
  map,blending:AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false
 }),capacity);
 swarm.renderOrder=3;swarm.frustumCulled=false;
 swarm.instanceMatrix.setUsage(DynamicDrawUsage);
 swarm.setColorAt(0,new Color());
 swarm.instanceColor.setUsage(DynamicDrawUsage);
 const lights=Array.from({length:4},(_,i)=>new PointLight(palette[i],0,4.2,1.65));
 scene.add(swarm,...lights);
 const position=new Vector3(),size=new Vector3(),matrix=new Matrix4(),tint=new Color();
 function update(camera,time,style,arc=0,door){
  const t=style.reduced?0:time;
  const power=style.fireflies?style.firePower:0;
  swarm.visible=power>0;
  swarm.count=count[style.quality]??count.balanced;
  if(!swarm.visible){
   for(const light of lights)light.intensity=0;
   return;
  }
  for(let i=0;i<swarm.count;i++){
   const hero=i<lights.length,phase=i*2.399963;
   const y=(hero?1.27+i*2.32:.51+i*1.713%8.78)+.43*Math.sin(t*.64+phase);
   const level=Math.floor(y*2),fraction=y*2-level;
   const edge=terrace[level]+fraction*(terrace[level+1]-terrace[level]);
   const radius=hero?1.85-y*.083:3.85-y*.22;
   const x=radius*Math.sin(phase+t*(hero ? .47:.22))+.3*Math.cos(t*.55+phase);
   position.set(x,y,edge+.84+.48*Math.sin(phase+t*.72));
   if(i===0&&arc>0){
    // One of the existing lights accompanies the flight.
    position.x+=(door[0]+Math.sin(t*2)*.82-position.x)*arc;
    position.y+=(door[1]+.3+Math.cos(t*2)*.42-position.y)*arc;
    position.z+=(door[2]+1.6-position.z)*arc;
   }
   const pulse=.5+.5*Math.sin(phase+t*(1.9+i%4*.24));
   const strength=.23+.77*pulse*pulse;
   const diameter=(hero ? .69:.34+.14*(i%3))*(.77+.32*pulse);
   matrix.compose(position,camera.quaternion,size.setScalar(diameter));
   swarm.setMatrixAt(i,matrix);
   tint.setHex(palette[i%palette.length]);
   if(hero){
    const light=lights[i];
    light.position.copy(position);
    light.intensity=power*(4+10*strength);
   }
   swarm.setColorAt(i,tint.multiplyScalar((hero?3.5:2.6)*strength*power));
  }
  swarm.instanceMatrix.needsUpdate=true;
  swarm.instanceColor.needsUpdate=true;
 }
 function dispose(){
  scene.remove(swarm,...lights);
  swarm.dispose();swarm.material.dispose();swarm.geometry.dispose();map.dispose();
 }
 return {update,dispose};
}
