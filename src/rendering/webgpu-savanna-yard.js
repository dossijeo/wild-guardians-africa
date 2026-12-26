import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {attribute,cos,mix,positionLocal,sin,sRGBTransferOETF,varying,vec3,vec4} from 'three/tsl';
import {grassChunkFromConfirmedPayload,sampleGrassTerrain} from './grass-terrain-sampling.js';
import {indexConfirmedGrassWater,nearGrassWater} from './grass-water.js';

// Shared opaque silhouettes. Color gradients give even the smallest blades
// a dark heart and a sharp highlight. No alpha sorting or billboard rotation.
function tuft({width=1,blades=21}={}){
  const p=[],tints=[];
  for(let n=0;n<blades;n++){
    const t=n*2.39996, c=Math.cos(t), s=Math.sin(t);
    const reach=.17+.23*(n%7)/6, h=.18+.32*((n*5)%11)/10;
    const w=(.021+.017*(n%3)/2)*width, r=.14*(n%4)/3;
    const tone=.59+.53*(n%5)/4;
    p.push(c*r+s*w,-.042,s*r-c*w,c*r-s*w,-.042,s*r+c*w,c*reach+.07,h,s*reach);
    tints.push(.054*tone,.105*tone,.018*tone,.14*tone,.14*tone,.021*tone,.91*tone,.85*tone,.36*tone);
  }
  return {p,tints};
}

// Low rosettes with ivory blooms and a little group of granite fragments.
function verge({flowers=true,leafSize=1,stoneSize=1,petal=[1.3,1.5,1.6],rockTint=[1,1,1],leaf=[.084,.24,.036],tip=[.42,.51,.062]}={}){
  const p=[],tints=[];
  function face(a,b,c,ca,cb=ca,cc=ca){p.push(...a,...b,...c);tints.push(...ca,...cb,...cc);}
  const dark=[.035,.051,.009];
  for(let n=0;n<(flowers?14:10);n++){
    const a=2.4*n,c=Math.cos(a),s=Math.sin(a),h=.12+.29*(n%5)/4;
    const inner=[0,-.038,0],left=[.24*c+.049*s,h,.24*s-.049*c];
    const right=[.24*c-.049*s,h,.24*s+.049*c],outer=[.43*c,h*.92,.43*s];
    if(leafSize>1&&flowers){
      const spine=[.26*c,h+.037,.26*s];
      const edge=tip.map((v,i)=>.54*v+.46*leaf[i]);
      outer[1]=h*(.62+.54*(n%3)/2);
      face(inner,left,spine,dark,leaf,edge);
      face(inner,spine,right,dark,edge,leaf);
      face(left,outer,spine,leaf,tip,edge);
      face(spine,outer,right,edge,tip,edge);
    }else{
      face(inner,left,right,dark,leaf,tip);
      face(left,outer,right,leaf,tip,tip);
    }
    if(flowers&&n%3===0){
      const x=.21*c,z=.21*s,y=h+(leafSize>1 ? .145 : .087);
      face([x-.015,h-.05,z],[x+.015,h-.05,z],[x,y,z],leaf);
      for(let j=0;j<4;j++){
        const a=j*1.571+n,u=Math.cos(a)*.075,v=Math.sin(a)*.075;
        face([x,y,z],[x+u+v*.45,y+.055,z+v-u*.45],[x+u-v*.45,y+.045,z+v+u*.45],[1,.56,.05],petal,petal);
      }
    }
  }
  for(let i=0;i<p.length;i++)p[i]*=leafSize;
  const rockStart=p.length;
  const stones=[[.33,.16,.24],[.24,-.19,.137],[-.16,.33,.09]];
  const sides=flowers?6:5;
  for(const [x,z,r] of flowers?stones:stones.slice(0,2)){
    // Bake a soft ellipsoid normal into the existing vertex colours. Adjacent
    // faces share the lighting at the shoulder, including the wraparound.
    const bottom=[],rim=[],tones=[];
    for(let i=0;i<sides;i++){
      const a=i*Math.PI*2/sides,dx=Math.cos(a),dz=Math.sin(a);
      const l=r*(1+.14*Math.sin(2*a+r*20)),tilt=.12*Math.sin(a+r*40);
      bottom.push([x+dx*l,-r*(.24-tilt),z+dz*l*.87]);
      rim.push([x+dx*l*.80,r*(.42+tilt),z+dz*l*.70]);
      const light=Math.max(0,(-.57*dx+.33*dz/.87+.75*.82)/Math.hypot(dx,.82,dz/.87));
      const q=.135+.25*light;
      tones.push([q,q*.92,q*.84]);
    }
    const crown=[x+r*.12,r*.68,z-r*.07],top=[.36,.34,.30],foot=[.048,.042,.036];
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      face(bottom[i],bottom[j],rim[i],foot,foot,tones[i]);
      face(bottom[j],rim[i],rim[j],foot,tones[i],tones[j]);
      face(rim[i],rim[j],crown,tones[i],tones[j],top);
    }
  }
  for(let i=rockStart;i<p.length;i++){
    p[i]*=stoneSize;
    tints[i]*=rockTint[i%3];
  }
  return {p,tints,variegated:leafSize>1};
}
export function vergeShapes(profile){return [tuft(profile),verge(profile)];}
const defaults=vergeShapes();

export function yardMaterial(night,visibility,{cool=[.31,.44,.21],warm=[1,.78,.52]}={}){
  const m=new MeshBasicNodeMaterial({side:THREE.DoubleSide,toneMapped:false});
  const base=attribute('meadowRoot','vec4'),tone=attribute('meadowTone','vec4');
  const c=cos(tone.x),s=sin(tone.x),p=positionLocal;
  m.positionNode=base.xyz.add(vec3(c.mul(p.x).sub(s.mul(p.z)),p.y.add(p.x.mul(tone.z)).add(p.z.mul(tone.w)),s.mul(p.x).add(c.mul(p.z))).mul(base.w));
  const hue=mix(vec3(...cool),vec3(...warm),tone.y);
  const blade=varying(hue.mul(attribute('straw','vec3')));
  const shade=mix(vec3(.28,.28,.36),vec3(1,.98,.89),visibility);
  m.outputNode=vec4(sRGBTransferOETF(blade.mul(mix(shade,vec3(.085,.12,.23),night))),1);
  return m;
}

export function yardTufts(field,payload,material,shapes=defaults){
  const {cx,cz}=payload, ox=cx*48,oz=cz*48,key=cx+','+cz;
  const bed=field.beds.get(key);
  if(!bed||!payload.groundMask)return [];
  const chunk=grassChunkFromConfirmedPayload(payload);
  // The canyon has a single horizontal river. Use the actual water
  // elevation on its banks instead of the oversized sheet footprint.
  const level=field.riverBanks&&payload.water?.length?payload.water[1]:null;
  const water=level===null&&payload.water?.length?new Map([[key,indexConfirmedGrassWater(payload,.4)]]):null;
  const batches=shapes.map(()=>({roots:[],tones:[]}));
  for(const {px,pz,scale,angle,straw,accent} of bed){
    const sample=sampleGrassTerrain(chunk,px,pz);
    if(level!==null&&sample.y<level+.03)continue;
    if(Math.abs(sample.sx)+Math.abs(sample.sz)>.68||water&&nearGrassWater(water,chunk,px,pz,.4))continue;
    const batch=batches[Number(accent)];
    batch.roots.push(px-ox,sample.y,pz-oz,scale);
    const c=Math.cos(angle),s=Math.sin(angle);
    const tone=accent?(shapes[1].variegated ? .46+.5*straw : .84):straw;
    batch.tones.push(angle,tone,c*sample.sx+s*sample.sz,c*sample.sz-s*sample.sx);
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
    meadow.name='village-verge';
    meadow.raycast=()=>{};
    meadow.receiveShadow=true;
    meshes.push(meadow);
  }
  return meshes;
}
