'use strict';
// Check the real packages against the authoring data, including UV seams
// after cleanup and trees that share their former atlas with other props.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const [, ,root,out]=process.argv;
const sharp=createRequire(path.resolve(root,'package.json'))('sharp');
const read=url=>fs.readFileSync(path.join(root,'public',url));
const biomes=['savanna','grand_river','mangrove','volcanoes','canyons','desert'];
async function verify(key,number) {
 const source=JSON.parse(read('content/biome-'+key+'.json'));
 const data=read(source.binary.url);
 const pack=fs.readFileSync(path.join(out,'biome'+number+'.wgl'));
 const u=p=>pack.readUInt32LE(p);
 const table=24+96*u(8);
 let detailed=0,checked=0;
 for(const [slot,a] of source.assets.entries()) {
  const {index,position,normal,uv}=a.lods[0],entry=24+96*slot;
  const detail=a.nearTextures;
  const corners=detail&&read(detail.cornerUV);
  if(corners) {
   assert.equal(corners.length,8*index.count);
   const tex=table+16*u(entry+48);
   const image=await sharp(read(detail.textures.baseColor)).toColourspace('srgb')
        .ensureAlpha().raw().toBuffer({resolveWithObject:true});
   const {width,height}=image.info;
   assert.equal(u(tex),width);
   assert.equal(u(tex+4),height);
   assert.equal(width,height);
   assert.equal(width&(width-1),0);
   const span = pack.subarray(u(tex+8),u(tex+8)+u(tex+12));
   if (span.length === image.data.length) {
    assert.ok(span.equals(image.data),a.name);
   } else {
    assert.equal(span.toString('ascii', 0, 4), 'BC7M');
    assert.ok(span.subarray(4,36).equals(require('node:crypto').createHash('sha256').update(image.data).digest()), a.name);
    let bytes = 36;
    for (let w = width; w; w >>= 1) bytes += Math.max(w,4) ** 2;
    assert.equal(span.length,bytes,a.name);
   }
   ++detailed;
  }
  const removed=new Set(a.geometryCleanup?.removedTriangles?.[0]);
  let kept=0;
  for(let i=0;i<index.count;i++) {
   if(removed.has(Math.floor(i/3)))continue;
   const original=index.type==='<u2'?data.readUInt16LE(index.offset+2*i):data.readUInt32LE(index.offset+4*i);
   const idx=u(u(entry+64)+4*kept++);
   assert.ok(idx<u(entry+52));
   const dst=u(entry+60)+32*idx;
   for(const [attrib,offset] of [[position,0],[normal,12]]) {
    const start=attrib.offset+original*12;
    assert.ok(pack.subarray(dst+offset,dst+offset+12).equals(data.subarray(start,start+12)));
   }
   const at=corners?i*8:uv.offset+original*8;
   assert.ok(pack.subarray(dst+24,dst+32).equals((corners||data).subarray(at,at+8)));
  }
  assert.equal(kept,u(entry+56));
  checked+=kept;
 }
 console.log(key,'HD',detailed,'corners',checked,'bytes',pack.length);
 return detailed;
}
(async()=>{
 let total=0;
 for(const [i,key] of biomes.entries())total+=await verify(key,i);
 assert.ok(total>0);
 console.log('Verified detail textures',total);
})().catch(err=>{console.error(err);process.exitCode=1;});
