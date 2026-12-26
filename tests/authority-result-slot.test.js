import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthorityDispatchFence} from '../src/simulation/authority-dispatch-fence.js';
import {createAuthorityResultSlot} from '../src/simulation/authority-result-slot.js';

const packet=sequence=>({kind:'result',session:'s',sequence,terrainChanged:false,authorityRecovery:{running:true,base:sequence},
 snapshotDelta:{version:1,baseSequence:sequence-1,changed:[['label','"áfrica 🦁"']],removed:[]},events:[]});

test('the shared result slot returns the exact delta for its ticket and sequence',()=>{
 const writer=createAuthorityResultSlot(),reader=createAuthorityResultSlot(writer.buffer),fence=createAuthorityDispatchFence();
 const first=fence.admitAdvance(),second=fence.admitAdvance();
 assert(writer.write(first,packet(2)));
 assert.deepEqual(reader.read(first,'s',2),packet(2));
 assert.throws(()=>reader.read(first,'other',2),/identity/);
 assert.throws(()=>reader.read(first,'s',3),/identity/);
 assert.equal(reader.read(second,'s',3),null);
 assert(writer.write(second,packet(3)));
 assert.equal(reader.read(first,'s',2),null);
 assert.deepEqual(reader.read(second,'s',3),packet(3));
});

test('values that JSON would change and oversized or full snapshots stay on the ordinary wire',()=>{
 const slot=createAuthorityResultSlot(),fence=createAuthorityDispatchFence(),ticket=fence.admitAdvance();
 const alias={},sparse=[,1],extra=[0];extra.extra=true;
 for(const payload of [new Uint8Array([1]),{lost:undefined},[Infinity],[-0],new Date(),[alias,alias],sparse,extra,'🔸'.repeat(65535)])
  assert.equal(slot.write(ticket,{...packet(3),payload}),false);
 assert.equal(slot.write(ticket,{...packet(3),snapshotDelta:undefined,snapshot:'{}'}),false);
 for(const metadata of [{terrainChanged:true},{terrainCheckpoint:{sequence:3}},{nativeWorldResources:[{kind:4}]}])
  assert.equal(slot.write(ticket,{...packet(3),...metadata}),false);
 assert.equal(slot.read(ticket,'s',3),null);
});
