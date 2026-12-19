import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {attribute,cos,mix,positionLocal,sin,sRGBTransferOETF,varying,vec3,vec4} from 'three/tsl';
import {grassChunkFromConfirmedPayload,sampleGrassTerrain} from './grass-terrain-sampling.js';
import {indexConfirmedGrassWater,nearGrassWater} from './grass-water.js';

// Shared opaque silhouettes. Color gradients give even the smallest blades
// a dark heart and a sharp highlight. No alpha sorting or billboard rotation.
function tuft(){
  const p=[],tints=[];
  for(let n=0;n<21;n++){
    const t=n*2.39996, c=Math.cos(t), s=Math.sin(t);
    const reach=.17+.23*(n%7)/6, h=.18+.32*((n*5)%11)/10;
    const w=.021+.017*(n%3)/2, r=.14*(n%4)/3;
    const tone=.59+.53*(n%5)/4;
    p.push(c*r+s*w,-.042,s*r-c*w,c*r-s*w,-.042,s*r+c*w,c*reach+.07,h,s*reach);
    tints.push(.054*tone,.105*tone,.018*tone,.14*tone,.14*tone,.021*tone,.91*tone,.85*tone,.36*tone);
  }
  return {p,tints};
}

// Low rosettes with ivory blooms and a little group of granite fragments.
function verge(){
  const p=[],tints=[];
  function face(a,b,c,ca,cb=ca,cc=ca){p.push(...a,...b,...c);tints.push(...ca,...cb,...cc);}
  const dark=[.035,.051,.009],leaf=[.084,.24,.036],tip=[.42,.51,.062];
  for(let n=0;n<14;n++){
    const a=2.4*n,c=Math.cos(a),s=Math.sin(a),h=.12+.29*(n%5)/4;
    const inner=[0,-.038,0],left=[.24*c+.049*s,h,.24*s-.049*c];
    const right=[.24*c-.049*s,h,.24*s+.049*c],outer=[.43*c,h*.92,.43*s];
    face(inner,left,right,dark,leaf,tip);
    face(left,outer,right,leaf,tip,tip);
    if(n%3===0){
      const x=.21*c,z=.21*s,y=h+.087;
      face([x-.015,h-.05,z],[x+.015,h-.05,z],[x,y,z],leaf);
      for(let j=0;j<4;j++){
        const a=j*1.571+n,u=Math.cos(a)*.075,v=Math.sin(a)*.075;
        face([x,y,z],[x+u+v*.45,y+.055,z+v-u*.45],[x+u-v*.45,y+.045,z+v+u*.45],[1,.56,.05],[1.3,1.5,1.6],[1.3,1.5,1.6]);
      }
    }
  }
  for(const [x,z,r] of [[.33,.16,.24],[.24,-.19,.137],[-.16,.33,.09]]){
    const rock=(i,f,y)=>{
      const a=i*Math.PI/3, l=r*f*(1+.19*Math.sin(2*a+r*20));
      return [x+Math.cos(a)*l,r*(y+.17*Math.sin(a+r*40)),z+Math.sin(a)*l*.87];
    };
    for(let i=0;i<6;i++){
      const a=rock(i,1,-.63),b=rock(i+1,1,-.63),c=rock(i,.77,.39),d=rock(i+1,.77,.39);
      const q=.18+.084*Math.cos(i),side=[q,q*.89,q*.87],top=[q+.18,q+.17,q+.16];
      face(a,b,c,dark,dark,side);face(b,c,d,dark,side,side);face(c,d,[x+.04,r*.72,z],top);
    }
  }
  return {p,tints};
}
const shapes=[tuft(),verge()];

export function yardMaterial(night,visibility){
  const m=new MeshBasicNodeMaterial({side:THREE.DoubleSide,toneMapped:false});
  const base=attribute('meadowRoot','vec4'),tone=attribute('meadowTone','vec4');
  const c=cos(tone.x),s=sin(tone.x),p=positionLocal;
  m.positionNode=base.xyz.add(vec3(c.mul(p.x).sub(s.mul(p.z)),p.y.add(p.x.mul(tone.z)).add(p.z.mul(tone.w)),s.mul(p.x).add(c.mul(p.z))).mul(base.w));
  const hue=mix(vec3(.31,.44,.21),vec3(1,.78,.52),tone.y);
  const blade=varying(hue.mul(attribute('straw','vec3')));
  const shade=mix(vec3(.28,.28,.36),vec3(1,.98,.89),visibility);
  m.outputNode=vec4(sRGBTransferOETF(blade.mul(mix(shade,vec3(.085,.12,.23),night))),1);
  return m;
}

export function yardTufts(field,payload,material){
  const {cx,cz}=payload, ox=cx*48,oz=cz*48,key=cx+','+cz;
  const bed=field.beds.get(key);
  if(!bed||!payload.groundMask)return [];
  const chunk=grassChunkFromConfirmedPayload(payload);
  const water=payload.water?.length?new Map([[key,indexConfirmedGrassWater(payload,.4)]]):null;
  const batches=shapes.map(()=>({roots:[],tones:[]}));
  for(const {px,pz,scale,angle,straw,accent} of bed){
    const sample=sampleGrassTerrain(chunk,px,pz);
    if(Math.abs(sample.sx)+Math.abs(sample.sz)>.68||water&&nearGrassWater(water,chunk,px,pz,.4))continue;
    const batch=batches[Number(accent)];
    batch.roots.push(px-ox,sample.y,pz-oz,scale);
    const c=Math.cos(angle),s=Math.sin(angle);
    batch.tones.push(angle,accent?.84:straw,c*sample.sx+s*sample.sz,c*sample.sz-s*sample.sx);
  }
  const meshes=[];
  for(const [i,{roots,tones}] of batches.entries()){
    if(!roots.length)continue;
    const g=new THREE.InstancedBufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(shapes[i].p,3));
    g.setAttribute('straw',new THREE.Float32BufferAttribute(shapes[i].tints,3));
    g.setAttribute('meadowRoot',new THREE.InstancedBufferAttribute(new Float32Array(roots),4));
    g.setAttribute('meadowTone',new THREE.InstancedBufferAttribute(new Float32Array(tones),4));
    g.instanceCount=roots.length/4;
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,0,0),45);
    const meadow=new THREE.Mesh(g,material);
    meadow.name='savanna-verge';
    meadow.raycast=()=>{};
    meadow.receiveShadow=true;
    meshes.push(meadow);
  }
  return meshes;
}
