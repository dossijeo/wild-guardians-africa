import test from 'node:test';
import assert from 'node:assert/strict';
import {createSceneMotionPublisher} from '../src/simulation/scene-motion-publisher.js';
import {createSceneMotionView} from '../src/rendering/scene-motion-view.js';

test('clock anchors are sparse but a program change, pause, rate, stop or departure publishes immediately',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 const publisher=createSceneMotionPublisher(port);
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const route={reference:{kind:26},worldBoundary:{ticket:1}};
 const strike={reference:{kind:27},worldBoundary:{ticket:2}};
 const actor={id:'animal-1',bodyId:1,x:0,z:0,yaw:0,phase:0,program:route};
 let sequence=0;
 const publish=(elapsed,{paused=false,rate=1,actors=[actor]}={})=>{
  publisher.publish({captureSceneMotion:()=>({sequence:++sequence,raidId:'r',elapsed,anchorMs:elapsed*1000,
    paused,rate,actors:actors.map(a=>({...a}))})});
 };
 publish(0);
 assert.equal(packets[0].actors[0].program,route);
 receive(1);
 for(let i=1;i<=29;i++){actor.x=i;actor.phase=i/10;publish(i/10);}
 assert.equal(packets.length,1);
 publish(3);
 assert.equal(packets.length,2);
 assert.equal(packets[1].actors[0].program,undefined);
 receive(2);
 publish(3.1,{paused:true});receive(3);
 publish(3.1,{rate:2});receive(4);
 assert.equal(packets[2].paused,true);
 assert.equal(packets[3].rate,2);
 actor.program=strike;
 publish(3.2,{rate:2});receive(5);
 assert.equal(packets[4].actors[0].program,strike);
 publish(4.1,{rate:2});
 assert.equal(packets.length,5);
 publish(4.2,{rate:2});receive(6);
 assert.equal(packets[5].actors[0].ticket,2);
 actor.program=null;
 publish(4.3,{rate:2});receive(7);
 assert.equal(packets[6].actors[0].ticket,null);
 publish(20,{rate:2});
 assert.equal(packets.length,7);
 publish(20.1,{rate:2,actors:[]});
 assert.deepEqual(packets[7].actors,[]);
 port.onmessage({data:{kind:'motionDetached'}});
 publisher.publish({captureSceneMotion(){assert.fail('observed after detach');}});
 assert.equal(packets.at(-1).kind,'motionClosed');
 assert.equal(port.onmessage,null);
});

test('a slow observer only materializes the latest committed poses, with the original clock anchor',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 let reading=true,sequence=0,reads=0;
 const publisher=createSceneMotionPublisher(port,{workers:true,canSample:()=>reading});
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const authority={captureSceneMotion({workers,anchorMs}){
  reads++;
  assert.equal(workers,true);
  assert.equal(reading,true);
  return {sequence,elapsed:sequence,anchorMs,rate:1,paused:false,actors:[],raidId:sequence};
 }};
 const send=()=>{sequence++;publisher.publish(authority,1000+sequence);};
 send();
 for(let i=0;i<500;i++)send();
 assert.equal(reads,1);
 receive(1);
 assert.equal(reads,2);
 assert.equal(packets[1].sequence,501);
 assert.equal(packets[1].anchorMs,1501);
 send();
 reading=false;
 receive(2);
 assert.equal(reads,2);
 reading=true;
 send();
 assert.equal(packets[2].sequence,503);
 assert.equal(packets[2].anchorMs,1503);
 send();
 port.onmessage({data:{kind:'motionDetached'}});
 assert.equal(reads,3);
 assert.equal(packets.at(-1).kind,'motionClosed');
});

test('a ticket without its program cannot animate a replacement viewer or receive a receipt',()=>{
 const packets=[],errors=[];
 const port={postMessage:p=>packets.push(p),close(){}};
 const view=createSceneMotionView(port,{prepare:()=>assert.fail('unexpected load'),onError:e=>errors.push(e)});
 port.onmessage({data:{kind:'sceneMotion',version:1,serial:1,sequence:1,elapsed:1,anchorMs:10,paused:false,rate:1,
   actors:[{id:'animal-1',bodyId:1,x:0,z:0,yaw:0,phase:0,ticket:11}]}});
 assert.match(errors[0].message,/obsolete scene motion program/);
 assert.equal(view.status().closed,true);
 assert.deepEqual(packets,[{kind:'motionDetached'}]);
});

test('a departure or reordering never reloads another live body, even if a viewer falls behind',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 const publisher=createSceneMotionPublisher(port);
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const actor=(id,ticket)=>({id:'animal-'+id,bodyId:id,species:'hyena',x:0,z:0,yaw:0,phase:0,
  program:{reference:{kind:26},worldBoundary:{ticket}}});
 const a=actor(1,11),b=actor(2,12),c=actor(3,13);
 function send(sequence,actors){
  publisher.publish({captureSceneMotion:()=>({sequence,raidId:'wave',elapsed:sequence/10,
    anchorMs:sequence*100,paused:false,rate:1,actors})});
 }
 send(1,[a,b,c]);
 assert.equal(packets[0].actors.filter(row=>row.program).length,3);
 send(2,[b,c]);
 send(3,[c,b]);
 assert.equal(packets.length,1);
 receive(1);
 assert.deepEqual(packets[1].actors.map(row=>row.ticket),[13,12]);
 assert(packets[1].actors.every(row=>!row.program));
 receive(2);
 const next=actor(2,14);
 send(4,[next]);
 assert.equal(packets[2].actors[0].program,next.program);
 receive(3);
 send(5,[a,next]);
 assert.equal(packets[3].actors[0].program,a.program);
 assert.equal(packets[3].actors[1].program,undefined);
 publisher.close();
});

test('gate replacement and retirement coalesce without replaying intermediate motors',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 const publisher=createSceneMotionPublisher(port,{workers:true});
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const gate=(entityId,ticket)=>({entityId,worldBoundary:{ticket}});
 const a=gate('structure-1',4),b=gate('structure-2',4),replacement=gate('structure-1',7);
 function send(sequence,motors,paused=false){
  publisher.publish({captureSceneMotion:()=>({sequence,elapsed:sequence/10,
    anchorMs:sequence*100,paused,rate:1,actors:[],motors})});
 }
 send(1,[a,b]);
 send(2,[b]);
 send(3,[replacement,b]);
 assert.equal(packets.length,1);
 receive(1);
 assert.deepEqual(packets[1].gates,[{id:a.entityId,ticket:7,gate:replacement},{id:b.entityId,ticket:4}]);
 receive(2);
 send(4,[replacement,b],true);
 assert(packets[2].gates.every(row=>!row.gate));
 send(5,[]);
 receive(3);
 assert.equal(packets[3].gates,undefined);
 receive(4);
 send(6,[b]);
 assert.equal(packets[4].gates[0].gate,b);
 publisher.close();
});

test('a ticket alone cannot resurrect a gate after a viewer reconnects',()=>{
 const port={postMessage(){},close(){}},errors=[];
 const view=createSceneMotionView(port,{prepare:()=>assert.fail('stale motion reached loader'),onError:e=>errors.push(e)});
 port.onmessage({data:{kind:'sceneMotion',version:1,serial:1,sequence:8,elapsed:1,
   paused:false,anchorMs:1000,rate:1,actors:[],gates:[{id:'structure-3',ticket:5}]}});
 assert.equal(view.status().closed,true);
 assert.match(errors[0].message,/obsolete gate/);
});
