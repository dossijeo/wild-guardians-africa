// Run after savanna-blades.py, before baking ambient visibility. Pass the
// unmodified public directory and a separate output public directory.
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Vector3} from 'three';

const [source,output]=process.argv.slice(2);
if(!source||!output||resolve(source)===resolve(output))throw Error('Use separate source and output public directories');

function smooth(buffer,lod){
  const view=d=>new (d.type==='<f4'?Float32Array:d.type==='<u2'?Uint16Array:Uint32Array)(buffer.buffer,buffer.byteOffset+d.offset,d.count);
  const position=view(lod.position),normal=view(lod.normal),index=view(lod.index);
  const corners=new Map(),vertices=[];
  for(let i=0;i<position.length;i+=3){
    const p=new Vector3().fromArray(position,i),key=p.toArray().join(',');
    const v={p,n:new Vector3().fromArray(normal,i).normalize(),angle:0,key};
    vertices.push(v);
    if(!corners.has(key))corners.set(key,[]);
    corners.get(key).push(v);
  }
  // Shared positions can have several UV islands. Use corner angles so a
  // densely triangulated face cannot pull its neighbours into its plane.
  const a=new Vector3(),b=new Vector3();
  for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
    const v=vertices[index[i+j]];
    a.subVectors(vertices[index[i+(j+1)%3]].p,v.p);
    b.subVectors(vertices[index[i+(j+2)%3]].p,v.p);
    if(a.lengthSq()&&b.lengthSq())v.angle+=a.angleTo(b);
  }
  const sum=new Vector3();
  for(const [i,v] of vertices.entries()){
    const group=corners.get(v.key);
    if(group.length===1)continue;
    sum.set(0,0,0);
    for(const other of group){
      // Blend the shoulders, keeping ledges, fissures and undersides sharp.
      const weight=Math.min(1,Math.max(0,(v.n.dot(other.n)-.17)/.4));
      sum.addScaledVector(other.n,other.angle*weight);
    }
    if(sum.lengthSq()>1e-12)sum.normalize().lerp(v.n,.12).normalize().toArray(normal,3*i);
  }
}

for(const biome of ['savanna','grand_river','desert','canyons','mangrove','volcanoes']){
  const pack=JSON.parse(readFileSync(resolve(source,'content/biome-'+biome+'.json')));
  const path=pack.binary.url.slice(1),buffer=readFileSync(resolve(source,path));
  const changed=new Set();
  for(const asset of pack.assets.filter(a=>a.slot.startsWith('rock_'))){
    for(const lod of asset.lods){
      if(changed.has(lod.normal.offset))continue;
      smooth(buffer,lod);
      changed.add(lod.normal.offset);
    }
  }
  writeFileSync(resolve(output,path),buffer);
  console.log(biome,changed.size,'rock meshes');
}
