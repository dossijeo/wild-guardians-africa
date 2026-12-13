import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnimalMotionPublisher} from '../src/simulation/animal-motion-publisher.js';
import {createAnimalMotionView} from '../src/rendering/animal-motion-view.js';

test('clock anchors are sparse but a program change, pause, rate, stop or departure publishes immediately',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 const publisher=createAnimalMotionPublisher(port);
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const route={reference:{kind:26},worldBoundary:{ticket:1}};
 const strike={reference:{kind:27},worldBoundary:{ticket:2}};
 const actor={id:'animal-1',bodyId:1,x:0,z:0,yaw:0,phase:0,program:route};
 let sequence=0;
 const publish=(elapsed,{paused=false,rate=1,actors=[actor]}={})=>{
  publisher.publish({captureAnimalMotion:()=>({sequence:++sequence,raidId:'r',elapsed,anchorMs:elapsed*1000,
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
 publisher.publish({captureAnimalMotion(){assert.fail('observed after detach');}});
 assert.equal(packets.at(-1).kind,'motionClosed');
 assert.equal(port.onmessage,null);
});

test('a ticket without its program cannot animate a replacement viewer or receive a receipt',()=>{
 const packets=[],errors=[];
 const port={postMessage:p=>packets.push(p),close(){}};
 const view=createAnimalMotionView(port,{prepare:()=>assert.fail('unexpected load'),onError:e=>errors.push(e)});
 port.onmessage({data:{kind:'animalMotion',version:1,serial:1,sequence:1,elapsed:1,anchorMs:10,paused:false,rate:1,
   actors:[{id:'animal-1',bodyId:1,x:0,z:0,yaw:0,phase:0,ticket:11}]}});
 assert.match(errors[0].message,/obsolete animal motion program/);
 assert.equal(view.status().closed,true);
 assert.deepEqual(packets,[{kind:'motionDetached'}]);
});

test('a departure or reordering never reloads another live body, even if a viewer falls behind',()=>{
 const packets=[],port={postMessage:p=>packets.push(p),close(){}};
 const publisher=createAnimalMotionPublisher(port);
 const receive=serial=>port.onmessage({data:{kind:'motionReceived',serial}});
 const actor=(id,ticket)=>({id:'animal-'+id,bodyId:id,species:'hyena',x:0,z:0,yaw:0,phase:0,
  program:{reference:{kind:26},worldBoundary:{ticket}}});
 const a=actor(1,11),b=actor(2,12),c=actor(3,13);
 function send(sequence,actors){
  publisher.publish({captureAnimalMotion:()=>({sequence,raidId:'wave',elapsed:sequence/10,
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
