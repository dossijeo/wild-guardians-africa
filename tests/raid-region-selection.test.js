import test from 'node:test';
import assert from 'node:assert/strict';
import {targetFor,reachableApproach,updateRaid} from '../src/simulation/raids.js';
import {raidResidentDemand} from '../src/world/raid-entry-residency.js';

test('a resumed raid skips shielded targets, waits if necessary and can retry after expiry',()=>{
 const animal={id:'animal-1',species:'warthog',x:10,z:-10,radius:1.1,hitsRemaining:3,status:'entering'};
 const wall={id:'structure-2',kind:'wall',material:'zarzas',status:'intact',x:0,z:0,yaw:0,hp:80,maxHp:100,cost:10};
 const other={...wall,id:'structure-3',x:-12};
 const shield={id:'spell-4',kind:'shield',x:0,z:0,radius:2,remaining:17};
 const center={id:'structure-1',kind:'center',status:'intact',x:-1,z:1,hp:600,cost:10};
 const state={plants:[],structures:[center,wall],spells:[shield],workers:[],elapsed:0,
  raid:{animals:[animal],reservations:{},waitRevision:0}};
 const planner={planAttackCrop:()=>({status:'blocked'})};
 const nav={state,intentTaskPlanner:planner,walkable:()=>true,path:(_,point)=>[point],segmentClear:()=>true};
 const resume=()=>targetFor(state,animal,nav,false,{actor:1,body:1,revocation:1});
 const select=()=>targetFor(state,animal,nav);
 assert.equal(select().shieldId,shield.id,'ordinary targeting still supports a shield edge');
 assert.equal(resume().unknown,true);
 state.structures.push(other);
 assert.equal(resume().target,other);
 animal.status='waiting';
 planner.nativeAnimalWaveWait=()=>({bodyId:1});
 assert.equal(select().target,other);
 state.structures.pop();
 assert.equal(select().unknown,true);
 state.spells=[];
 assert.equal(select().target,wall);
 const farm=fixture();
 farm.state.spells=[{...shield,x:14,z:4,radius:12}];
 farm.setConnectivity(true);
 farm.nav.intentTaskPlanner=planner;
 assert.equal(targetFor(farm.state,farm.animal,farm.nav).unknown,true);
 assert.equal(farm.routes(),0,'protected crops do not start an unusable route');
});

test('a finished wall strike holds its last hit until a new unshielded route is available',()=>{
 const animal={id:'animal-1',species:'warthog',x:10,z:-10,radius:1.1,hitsRemaining:1,
  status:'walking',attackId:'attack-7',hitApplied:true};
 const wall={id:'structure-2',kind:'wall',material:'zarzas',status:'intact',x:0,z:0,yaw:0,hp:80,maxHp:100,cost:10};
 const center={id:'structure-1',kind:'center',status:'intact',x:-1,z:1,hp:600,cost:10};
 const shield={id:'spell-4',kind:'shield',x:0,z:0,radius:2,remaining:5};
 const state={plants:[],structures:[center,wall],spells:[shield],workers:[],elapsed:0,events:[],
  raid:{animals:[animal],reservations:{},waitRevision:0}};
 const source={purpose:'wall',collapsed:true,body:13,attackId:7};
 const calls=[];
 const planner={planAttackCrop:()=>({status:'blocked'}),nativeFinishedAnimalCrop:()=>source,
  requestNativeStrikeSuccessor(s,a,finished,selected){
   assert.equal(finished,source);
   calls.push(selected.target.id);
   return !selected.shieldId;
  }};
 const nav={state,version:1,intentTaskPlanner:planner,walkable:()=>true,path:(_,point)=>[point],segmentClear:()=>true};
 updateRaid(state,.02,nav);
 assert.deepEqual(calls,[]);
 assert.deepEqual(state.raid.reservations,{});
 assert.equal(animal.hitsRemaining,1);
 assert.equal(animal.hitApplied,true);
 state.elapsed=1;
 state.structures.push({...wall,id:'structure-3',x:-12});
 nav.version++;
 updateRaid(state,.02,nav);
 assert.deepEqual(calls,['structure-3']);
 assert.equal(animal.targetId,'structure-3');
 assert.equal(state.raid.reservations[animal.reservation],animal.id);
 assert.equal(animal.hitsRemaining,1);
 assert.equal(wall.hp,80);
});

test('Guardian recovery defers crop selection until the wave can retry after the last center falls',()=>{
 const {state,animal,nav,setConnectivity}=fixture();
 animal.status='entering';
 const center={id:'structure-2',kind:'center',status:'collapsing',hp:1,x:30,z:0};
 state.structures.push(center);
 setConnectivity(true);
 const calls=[];
 nav.intentTaskPlanner={planAttackCrop:(_s,_a,{interruption})=>{
  calls.push(interruption);
  return {status:'occupied'};
 }};
 const source={actor:1,body:1,revocation:1};
 const resume=()=>targetFor(state,animal,nav,false,source);
 assert.equal(resume(),null);
 center.status='ruined';center.hp=0;
 assert.equal(resume(),null);
 assert.deepEqual(calls,[]);
 assert.equal(animal.hitsRemaining,2);
 assert.deepEqual(state.raid.reservations,{});
 animal.status='waiting';
 assert.equal(targetFor(state,animal,nav).waitReason,'contention');
 animal.status='entering';
 state.structures.push({...center,id:'structure-3',status:'intact',hp:600});
 assert.equal(resume().waitReason,'contention');
 assert.deepEqual(calls,[null,source]);
});

function fixture(){
  const animal={id:'animal-1',species:'warthog',x:0,z:0,radius:1.1,hitsRemaining:2,
    status:'waiting',spawn:{x:0,z:0},exit:{x:0,z:-3}};
  const plants=Array.from({length:100},(_,i)=>({id:`plant-${i}`,species:'mijo',
    x:10+(i%10),z:Math.floor(i/10),alive:true,growth:30}));
  const state={plants,structures:[],spells:[],workers:[],elapsed:0,
    raid:{animals:[animal],reservations:{},waitRevision:0}};
  let connectivity=null,sectors=0,queries=0,routes=0;
  const nav={state,version:1,raidSelectionStats:{},
    regionFor:point=>({key:point===animal?'origin':'crop',ids:[1]}),
    spatialSectorRevision:()=>sectors,
    regionConnected:()=>{queries++;return connectivity;},
    requestRaidConnectivity:()=>{},
    walkable:()=>true,
    approachPath:(_start,end)=>{routes++;return [{x:end.x,z:end.z}];}};
  return {animal,plants,state,nav,
    setConnectivity:value=>{connectivity=value;},advanceSector:()=>{sectors++;},
    queries:()=>queries,routes:()=>routes};
}

test('a native blocked service region skips detailed routes without hiding a reachable alternative',()=>{
  const animal={id:'animal',x:0,z:0,radius:1.1};
  const target={id:'structure',kind:'wall',x:4,z:0};
  let routes=0,checks=0;
  const nav={walkable:()=>true,regionConnected:(_start,point)=>{
    checks++;return point.x<2.1?false:true;
  },approachPath:(_start,point)=>{routes++;return [{x:point.x,z:point.z}];}};
  const selected=reachableApproach(animal,target,nav);
  assert(selected?.point);
  assert(checks>=2);
  assert.equal(routes,1);
});

test('unknown service connectivity still asks the native router',()=>{
  const animal={id:'animal',x:0,z:0,radius:1.1};
  const target={id:'plant',x:2,z:0};
  let routes=0;
  const nav={walkable:()=>true,regionConnected:()=>null,
    approachPath:(_start,point)=>{routes++;return [{x:point.x,z:point.z}];}};
  assert(reachableApproach(animal,target,nav)?.point);
  assert.equal(routes,1);
});

test('shared service-region decision is refreshed after a sector revision',()=>{
  const animal={id:'animal',x:0,z:0,radius:1.1};
  const target={id:'wall',kind:'wall',x:4,z:0};
  const scope={decisions:new Map()};
  let connected=false,queries=0,routes=0;
  const nav={walkable:()=>true,regionFor:()=>({key:'destination'}),
    regionConnected:()=>{queries++;return connected;},
    approachPath:(_start,point)=>{routes++;return [{x:point.x,z:point.z}];}};
  const decision=sectors=>({scope,origin:'origin',sectors});
  assert.equal(reachableApproach(animal,target,nav,null,null,decision(1)),null);
  const firstQueries=queries;
  assert.equal(reachableApproach(animal,target,nav,null,null,decision(1)),null);
  assert.equal(queries,firstQueries,'same regions must reuse the decision');
  connected=true;
  assert(reachableApproach(animal,target,nav,null,null,decision(2))?.point);
  assert(queries>firstQueries,'topology update must ask the native graph again');
  assert.equal(routes,1);
});

test('an unresolved crop region remains pending without enumerating its hundred plants',()=>{
  const f=fixture();
  for(let tick=0;tick<50;tick++){
    f.state.elapsed=tick;
    assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  }
  assert.equal(f.routes(),0);
  assert(f.queries()<20,`repeated region queries: ${f.queries()}`);
  assert.equal(f.nav.raidSelectionStats.cropAttempts??0,0);
});

test('a native missing-sector frontier displaces the heuristic crop-ring demand',()=>{
  const f=fixture(),frontier={x:-18,z:-30};
  let exact=0,heuristic=0;
  f.nav.intentTaskPlanner={planAttackCrop:()=>({status:'unknown',frontier})};
  f.nav.requestRaidFrontier=point=>{assert.deepEqual(point,frontier);exact++;return true;};
  f.nav.requestRaidConnectivity=()=>{heuristic++;return true;};
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  assert.equal(exact,1);
  assert.equal(heuristic,0);
  assert.equal(f.routes(),0);
});

test('an unknown native result without a frontier retains bounded heuristic demand',()=>{
  const f=fixture();
  let heuristic=0;
  f.nav.intentTaskPlanner={planAttackCrop:()=>({status:'unknown'})};
  f.nav.requestRaidConnectivity=()=>{heuristic++;return true;};
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  assert.equal(heuristic,1);
  assert.equal(f.routes(),0);
});

test('unloaded crop components stay grouped instead of becoming one query per plant',()=>{
  const f=fixture();f.nav.regionFor=()=>null;
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  assert.equal(f.queries(),1);
  assert.equal(f.routes(),0);
});

test('separate crop groups in one native region share a connectivity decision',()=>{
  const f=fixture();
  f.state.plants=[...f.plants,{id:'distant-crop',species:'mijo',x:100,z:0,
    alive:true,growth:30}];
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  assert.equal(f.queries(),1);
});

test('native group decisions are capped per tick and continue on later ticks',()=>{
  const f=fixture();f.state.plants=f.plants.slice(0,30).map((plant,i)=>({...plant,x:20+i*10,z:0}));
  f.nav.regionFor=point=>({key:point===f.animal?'origin':`crop:${point.x}`,
    ids:[1]});
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  assert.equal(f.queries(),16);
  f.state.elapsed++;
  targetFor(f.state,f.animal,f.nav);
  assert(f.queries()>16,'deferred groups should be resumed next tick');
  assert(f.queries()<=32);
});

test('a newly resolved native region permits a concrete individually reserved crop',()=>{
  const f=fixture();
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
  f.setConnectivity(true);f.advanceSector();
  const selected=targetFor(f.state,f.animal,f.nav);
  assert.equal(selected.target.id,f.plants[0].id);
  assert.equal(selected.reservation,`crop:${f.plants[0].id}`);
  assert(f.routes()>0);
});

test('native proof of a blocked crop region does not make an unknown barrier attackable',()=>{
  const f=fixture();f.setConnectivity(false);
  const wall={id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,baseScaleX:1,
    material:'zarzas',status:'intact',hp:100,cost:50,gate:false};
  f.state.structures.push(wall);
  // The graph has not certified either side of this wall. The crop region is
  // blocked, but that alone cannot promote an arbitrary wall to a target.
  const chosen=targetFor(f.state,f.animal,f.nav);
  assert.equal(chosen,null);
  assert.equal(f.routes(),0);
});

test('a wall is selected only when it borders a sealed native crop region',()=>{
  const f=fixture();
  f.state.structures.push({id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  f.nav.regionConnected=(from,to)=>{
    if(from===f.animal&&to.x>=10)return null;
    return from.x<5&&to.x<5||from.x>5&&to.x>5;
  };
  f.nav.enclosureFor=point=>point.x>5?
    {ids:[2],status:'sealed'}:{ids:[1],status:'open-frontier'};
  const selected=targetFor(f.state,f.animal,f.nav);
  assert.equal(selected?.target.id,'wall-1');
  assert.equal(selected.reservation,'structure:wall-1');
  assert(f.routes()>0);
});

test('natural isolation without a wall on the native region boundary cannot nominate a wall',()=>{
  const f=fixture();f.setConnectivity(false);
  f.nav.enclosureFor=point=>point.x>5?
    {ids:[2],status:'sealed'}:{ids:[1],status:'open-frontier'};
  f.state.structures.push({id:'distant-wall',kind:'wall',x:-5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  assert.equal(targetFor(f.state,f.animal,f.nav),null);
});

test('a disconnected wall graph nominates only a reachable wall crossed toward a sealed crop',()=>{
  const f=fixture();f.state.plants=[{...f.plants[0],x:20,z:0}];
  const wall=(id,z)=>({id,kind:'wall',x:5,z,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:10,gate:false});
  f.state.structures.push(wall('unrelated',8));
  f.nav.regionConnected=(_from,to)=>to.x<5;
  f.nav.enclosureFor=point=>point.x>10?{ids:[3],status:'sealed'}:
    point.x>5?{ids:[2],status:'sealed'}:{ids:[1],status:'open-frontier'};
  assert.equal(targetFor(f.state,f.animal,f.nav),null);
  f.state.structures.push(wall('crossing',0));f.nav.version++;
  assert.equal(targetFor(f.state,f.animal,f.nav)?.target.id,'crossing');
});

test('an open-frontier region never licenses a wall attack',()=>{
  const f=fixture();f.setConnectivity(null);
  f.nav.enclosureFor=()=>({ids:[2],status:'open-frontier'});
  f.state.structures.push({id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  assert.deepEqual(targetFor(f.state,f.animal,f.nav),{unknown:true});
});

test('a nested crop enclosure nominates its reachable outer wall first',()=>{
  const f=fixture();
  f.state.plants=f.plants.map(plant=>({...plant,x:20+plant.x-10}));
  const wall=x=>({id:x===5?'outer-wall':'inner-wall',kind:'wall',x,z:0,
    yaw:Math.PI/2,baseScaleX:1,material:'zarzas',status:'intact',hp:100,
    cost:50,gate:false});
  f.state.structures.push(wall(5),wall(15));
  f.nav.regionFor=point=>({key:point===f.animal?'outside':'crop',ids:[1]});
  f.nav.regionConnected=(_from,to)=>to.x<5?true:null;
  f.nav.enclosureFor=point=>point.x<5?
    {ids:[1],status:'open-frontier'}:point.x<15?
      {ids:[2],status:'sealed'}:{ids:[3],status:'sealed'};
  const chosen=targetFor(f.state,f.animal,f.nav);
  assert.equal(chosen?.target?.id,'outer-wall');
});

test('animals in one origin region reuse the same reachable wall-side decision',()=>{
  const f=fixture(),other={...f.animal,id:'animal-2'};
  f.state.raid.animals.push(other);
  f.state.structures.push({id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  f.nav.regionFor=point=>({key:point.species==='warthog'?'origin':'crop',ids:[1]});
  let queries=0;
  f.nav.regionConnected=(_from,to)=>{queries++;return to.x<5?true:null;};
  f.nav.enclosureFor=()=>({ids:[1],status:'open-frontier'});
  const first=targetFor(f.state,f.animal,f.nav);
  const afterFirst=queries;
  const second=targetFor(f.state,other,f.nav);
  assert.equal(first?.target?.id,'wall-1');
  assert.equal(second?.target?.id,'wall-1');
  assert.equal(queries,afterFirst,'the second animal reuses crop and wall-side topology');
});

test('an alternative native access to crops retains crop-first selection',()=>{
  const f=fixture();f.setConnectivity(true);
  f.state.structures.push({id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  assert.equal(targetFor(f.state,f.animal,f.nav)?.target.id,f.plants[0].id);
});

test('an accessible second plantation wins over attacking a sealed first plantation',()=>{
  const f=fixture(),open={id:'open-crop',species:'mijo',x:-4,z:5,alive:true,growth:30};
  f.state.plants=[...f.plants,open];
  f.state.structures.push({id:'wall-1',kind:'wall',x:5,z:0,yaw:Math.PI/2,
    baseScaleX:1,material:'zarzas',status:'intact',hp:100,cost:50,gate:false});
  f.nav.regionFor=point=>({key:point===f.animal?'origin':point.x<0?'open':'sealed',ids:[1]});
  f.nav.regionConnected=(_from,to)=>to.x<0?true:false;
  f.nav.enclosureFor=point=>point.x<5?
    {ids:[1],status:'open-frontier'}:{ids:[2],status:'sealed'};
  assert.equal(targetFor(f.state,f.animal,f.nav)?.target?.id,open.id);
});

test('opening a breach invalidates the previous region decision',()=>{
  const f=fixture();f.setConnectivity(false);
  assert.equal(targetFor(f.state,f.animal,f.nav),null);
  f.setConnectivity(true);f.nav.version++;
  assert.equal(targetFor(f.state,f.animal,f.nav)?.target.id,f.plants[0].id);
});

test('bounded connectivity chunk demand is retained only during its raid',()=>{
  const f=fixture();
  f.nav.raidConnectivityDemand=new Set(['2,3','3,3']);
  assert(raidResidentDemand(f.state,f.nav).has('2,3'));
  f.state.raid=null;
  assert.equal(raidResidentDemand(f.state,f.nav).size,0);
});

test('occupied native crops preserve contention so released leases wake waiters',async()=>{
 const {enqueueWait,waitEpoch}=await import('../src/simulation/raid-contention.js');
 const f=fixture();f.nav.intentTaskPlanner={planAttackCrop:()=>({status:'occupied'})};
 const selected=targetFor(f.state,f.animal,f.nav);
 assert.deepEqual(selected,{unknown:true,waitReason:'contention'});
 enqueueWait(f.state,f.animal,selected.waitReason);
 const before=waitEpoch(f.state,f.nav,f.animal);f.state.raid.waitRevision++;
 assert.notEqual(waitEpoch(f.state,f.nav,f.animal),before);
 f.animal.raidWait.reason='unknown';const unknown=waitEpoch(f.state,f.nav,f.animal);
 f.state.raid.waitRevision++;assert.equal(waitEpoch(f.state,f.nav,f.animal),unknown);
});
