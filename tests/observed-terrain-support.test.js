import test from 'node:test';
import assert from 'node:assert/strict';
import {createObservedTerrainSupport} from '../src/rendering/observed-terrain-support.js';

test('waiting for the observed wall blocks only its own route and can be superseded',async()=>{
 const mesh={},ready={a:false,b:true},requests=[];
 const view=createObservedTerrainSupport({
  forEachVisibleGround(each){each(mesh,'0,0');},revisionAt:()=>({revision:1,epoch:1}),getVisible:()=>mesh
 },{prepareNativeRoute(route){requests.push(route);return {route,valid:()=>true};}});
 const wait=(route,controller)=>view.prepareTerrain({reference:{kind:'worker-route'},route},controller.signal,()=>ready[route]);
 const a=new AbortController(),b=new AbortController(),c=new AbortController();
 const first=wait('a',a),obsolete=wait('c',c);
 assert.equal((await wait('b',b)).route,'b');
 assert.deepEqual(requests,['b']);
 c.abort();
 await assert.rejects(obsolete,{name:'AbortError'});
 ready.a=ready.c=true;
 view.published();
 assert.equal((await first).route,'a');
 assert.deepEqual(requests,['b','a']);
});

test('waits locally for a complete visible revision and shares a manifest scan across programs',async()=>{
 const rows=new Map(),seen=[];
 let scans=0;
 const residency={
  forEachVisibleGround(each){scans++;for(const [key,row] of rows)each(row.mesh,key);},
  revisionAt(x,z){return rows.get(x+','+z);},
  getVisible(x,z){const r=this.revisionAt(x,z);return r.hidden?null:r.mesh;}
 };
 const view=createObservedTerrainSupport(residency,{
  prepareAnimalCrop(packet,{terrainManifest}){
   const {epoch,chunks}=terrainManifest;
   seen.push([packet,epoch,chunks.length]);
   if(chunks.length<2)return null;
   return {packet,valid:()=>chunks.every(({cx,cz,revision})=>residency.revisionAt(cx,cz).revision===revision)};
  }
 });
 const controller=new AbortController();
 const a=view.prepareTerrain(1,controller.signal),b=view.prepareTerrain(2,controller.signal);
 await Promise.resolve();
 assert.equal(scans,1);
 assert.deepEqual(seen,[]);
 rows.set('-1,0',{epoch:2,revision:7,mesh:{}});
 rows.set('0,0',{epoch:1,revision:2,mesh:{}});
 rows.set('1,0',{epoch:2,revision:6,mesh:{},hidden:true});
 view.published();view.published();
 await Promise.resolve();
 assert.deepEqual(seen,[[1,2,1],[1,1,1],[2,2,1],[2,1,1]]);
 rows.get('1,0').hidden=false;
 view.published();
 const grants=await Promise.all([a,b]);
 assert.deepEqual(grants.map(g=>g.packet),[1,2]);
 assert.ok(grants.every(g=>g.valid()));
 rows.get('-1,0').revision++;
 assert.ok(grants.every(g=>!g.valid()));
 view.published();
 await Promise.resolve();
 assert.equal(scans,3);
});

test('obsolete requests leave no waiter and cannot install after an abort',async()=>{
 let scans=0;
 const view=createObservedTerrainSupport({forEachVisibleGround(){scans++;}},{});
 const c=new AbortController(),first=view.prepareTerrain(1,c.signal);
 await Promise.resolve();
 c.abort();
 await assert.rejects(first,{name:'AbortError'});
 await assert.rejects(view.prepareTerrain(2,c.signal),{name:'AbortError'});
 view.published();
 await Promise.resolve();
 assert.equal(scans,1);
});

test('a failed terrain scan rejects all local waiters without blocking future requests',async()=>{
 let failed=true;
 const mesh={};
 const view=createObservedTerrainSupport({
  forEachVisibleGround(each){if(failed)throw Error('scan failed');each(mesh,'0,0');},
  revisionAt:()=>({revision:1,epoch:1}),getVisible:()=>mesh
 },{prepareAnimalCrop(packet){if(!packet)throw Error('invalid proposal');return {valid:()=>true};}});
 const request=packet=>view.prepareTerrain(packet,new AbortController().signal);
 await Promise.all([assert.rejects(request(1),/scan failed/),assert.rejects(request(2),/scan failed/)]);
 failed=false;
 await Promise.all([assert.rejects(request(null),/invalid proposal/),request(3).then(s=>assert.ok(s.valid()))]);
});
