// Inverse of native/wild-runtime/crop-bridges.cjs. Reuse the two campaign
// pages, including their authored dual topology, for the Three.js laboratory.
import * as THREE from 'three';
import {readAsset} from './web-assets.js';

function root(code) {
  return [(code & 511)/510-.5, ((code>>>9)&2047)*2/2047, (code>>>20)/510-.5];
}
function spin(code) {
  const k = code>>>27, q = [0,0,0,0];
  for (let j=1;j<=3;j++) q[(k+j)%4] = (((code>>>(9*(j-1)))&511)/510-.5)*Math.SQRT2;
  q[k] = Math.sqrt(Math.max(0,1-q.reduce((n,x)=>n+x*x,0)));
  return q[3]<0 ? q.map(x=>-x) : q;
}
export function decode(buffer, p, bridge) {
  const words = new DataView(buffer), u = i=>words.getUint32(p+i,true);
  const count=u(52), start=u(60), data=new Float32Array(buffer,start,count*8);
  const g = new THREE.BufferGeometry();
  function field(name,n) {
    const bytes=new Float32Array(n*count);
    g.setAttribute(name,new THREE.BufferAttribute(bytes,n));
    return bytes;
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer.slice(u(64),u(64)+4*u(56))),1));
  const pos=field('position',3), normals=field('normal',3), uv=field('uv',2);
  const part=bridge&&field('_apart',3), anchor=bridge&&field('_aroot',3),
    peer=bridge&&field('_apeerroot',3), rotation=bridge&&field('_aspin',4);
  const unpack=i=>{
    const v=words.getUint32(start+4*i,true);
    return (v&0xfffffff)|((v>>>3)&0x10000000);
  };
  for(let i=0;i<count;i++) {
    const j=i*8;
    pos.set(data.subarray(j,j+3),i*3);
    if(!bridge) {
      normals.set(data.subarray(j+3,j+6),i*3);
      uv.set(data.subarray(j+6,j+8),i*2);
      continue;
    }
    const a=unpack(j+3), t=unpack(j+7);
    let x=(a&1023)*2/1023-1,y=((a>>>10)&1023)*2/1023-1;
    const z=1-Math.abs(x)-Math.abs(y);
    if(z<0) [x,y]=[(1-Math.abs(y))*(x<0?-1:1),(1-Math.abs(x))*(y<0?-1:1)];
    const n=Math.hypot(x,y,z);
    normals.set([x/n,y/n,z/n],i*3);
    uv.set([(t&16383)/16383,(t>>>14)/16383],i*2);
    part.set([(a>>>20)&1,(a>>>21)&3,((a>>>23)-31)*.65/31],i*3);
    anchor.set(root(unpack(j+4)),i*3);
    peer.set(root(unpack(j+5)),i*3);
    rotation.set(spin(unpack(j+6)),i*4);
  }
  return g;
}

export function cropPages() {
  const bakedTemplates=new Map();
  async function stages(signal) {
    const scene = new THREE.Group();
    for(const id of [0,1]) {
      const response=await readAsset(new URL('./placed'+id+'.wgl',import.meta.url),{signal});
      const b=await response.arrayBuffer(), view=new DataView(b), u=i=>view.getUint32(i,true);
      signal.throwIfAborted();
      if(u(0)!==0x314c4757 || u(16)!==b.byteLength) throw Error('Invalid crop page');
      const mats=new Map(),table=24+96*u(8);
      for(let p=24;p<table;p+=96) {
        const name=new TextDecoder().decode(new Uint8Array(b,p,48)).split('\0')[0];
        const [type,species,key]=name.split(':');
        if(type!=='crop') continue;
        const bridge=key.startsWith('b'), stage=Number(key.replace('b',''));
        const meta=WG_STAGES.find(m=>m.crop===species&&m.stage===stage);
        const j=u(p+48);
        if(!mats.has(j)) {
          const s=table+j*16, width=u(s),height=u(s+4);
          if(u(s+12)!==width*height*4) throw Error('Unexpected crop atlas');
          const map=new THREE.DataTexture(new Uint8Array(b.slice(u(s+8),u(s+8)+u(s+12))),width,height);
          map.colorSpace=THREE.SRGBColorSpace;
          map.magFilter=THREE.LinearFilter;
          map.minFilter=THREE.LinearMipmapLinearFilter;
          map.generateMipmaps=true;
          map.needsUpdate=true;
          mats.set(j,new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide}));
        }
        const mesh=new THREE.Mesh(decode(b,p,bridge),mats.get(j));
        if(bridge) {
          const a=meta.cropIndex*5+stage-1,index=meta.cropIndex*4+stage-1;
          mesh.userData={a,b:a+1,bridgeIndex:index};
          bakedTemplates.set(index,mesh);
        } else {
          mesh.userData=meta;
          scene.add(mesh);
        }
      }
    }
    if(scene.children.length!==40||bakedTemplates.size!==32)throw Error('Missing crop stages');
    return {scene};
  }
  return {stages,bridges:async()=>({recipeVersion:4,bakedTemplates})};
}
