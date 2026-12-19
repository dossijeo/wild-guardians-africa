import { hiringCost } from "../../src/simulation/workforce.js";
import { permission, wallSpec, cropSpec } from "../../src/simulation/rules.js";
import { previewSpell } from "../../src/simulation/game.js";
import { centerFootprint } from "../../src/world/centers.js";
import { wallStroke } from "../../src/world/wall-layout.js";
import {chooseGuardianAttack,chooseAwakening,desiredCrew,campaignReserve,dawnCrew} from './campaign-actions.mjs';

// Player decisions only. Commands always go through the running application's
// host. The modal is confirmed in the browser so that input and UI pauses agree.
async function play(){
 const {host}=self;
 let state=JSON.parse(self.observed),seq=0;
 const metrics=self.metrics={events:{},commands:{},duplicates:[],first:state.elapsed};
 const seen=new Set();
 const note=(...parts)=>console.log('PILOT '+JSON.stringify(parts));
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 self.onResult=r=>{
  if(r.snapshot)self.observed=r.snapshot;
  for(const e of r.events??[]){
   if(['Dawn','RaidSpawned','RaidEnded','CampaignWon','GameOver','BlessingApplied','GuardianMagicHit'].includes(e.type)) note('event',e.type,e.id,r.elapsed);
   metrics.events[e.type]=(metrics.events[e.type]??0)+1;
   if(e.id){if(seen.has(e.id))metrics.duplicates.push(e.id);seen.add(e.id)}
  }
 };
 const refresh=()=>{state=JSON.parse(self.observed)};
 const link=new BroadcastChannel('hire');
 const run=async c=>{
   seq++;metrics.commands[c.kind]=(metrics.commands[c.kind]??0)+1;
   if(c.kind==='hire'){
    link.postMessage(c.selection.olderFemale);
    for(let n=0;n<400;n++){
      await wait(50);refresh();
      if(!state.pauses.includes('hiring'))return;
    }
    throw Error('Hiring input timed out');
   }
   const reply=await host.submit(c);
   refresh();
   if((reply.rejection&&c.kind!=='plant'))note(c.kind,reply.rejection??reply.value,state.elapsed,state.pauses);
   return reply;
 };
 if(!self.realTimeSample)self.testTime=performance.now();
 await host.queueBarrier();refresh();
 const resumed=state.structures.some(c=>c.kind==='center');
 if(resumed)seq=state.commandIds.reduce((n,id)=>Math.max(n,Number(/^campaign-.*-(\d+)$/.exec(id)?.[1]??0)),0);
 note(resumed?'continue':'new',state.seed,state.biome,state.culture,state.elapsed,state.tutorial,state.pauses);
 if(state.tutorial.reading)await run({kind:'tutorialCommand',action:'dismiss',automatic:false,messageId:state.tutorial.reading,variant:null});
 if(!resumed){
    const p = state.villages[0].center;
    let r = await run({ kind: "placeStructure", id: "campaign-center", structure: { kind: "center", x: p.x, z: p.z, yaw: 0 } });
    if (!r.value) throw Error("First center rejected: " + r.rejection);
    for (let z = -12; z <= 12; z += 1.5) {
      let done = false;
      for (let x = -12; x <= 12; x += 1.5) {
        r = await run({ kind: "plant", id: "campaign-plant-" + seq, species: "mijo", x: p.x + x, z: p.z + z });
        if (r.value) {
          done = true;
          break;
        }
      }
      if (done) break;
    }
    if (!state.plants.length) throw Error("First seed not placed");
    if(!state.pauses.includes("hiring"))await run({ kind: "openInitialHiring" });
    const initialStaff = 2;
    await run({ kind: "hire", id: "campaign-hire-1", selection: { olderFemale: initialStaff } });

  }
  const p = state.villages[0].center;
  const money = () => Number(state.ledger.balance.n) / Number(state.ledger.balance.d);
  let staff = state.workers.filter(w => w.status !== "gone").length;
  const coords = [];
  for (let dz = -30; dz <= 30; dz += 1.5) for (let dx = -30; dx <= 30; dx += 1.5) coords.push({ x: p.x + dx, z: p.z + dz });
  coords.sort((a2, b) => Math.hypot(a2.x - p.x, a2.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z) || a2.z - b.z || a2.x - b.x);
  let cursor = 0, lastDay = state.day;
  let lastDefense = -Infinity;
  let enclosed = false, lastOrder;
  let plantedSequence = 1;
  let atBoundary=null,reported=-Infinity;
  for(let i=0;i<190000&&!state.result;i++){
    refresh();
    if(state.time<600||state.result)atBoundary=null;
    else if(!state.raid){
      atBoundary??=state.elapsed;
      if(state.elapsed-atBoundary>60){
        note('waiting-for-raid',state.day,state.elapsed,state.nightPlan?.group,state.messages.at(-1)?.text);
        throw Error('Day stalled at dawn without a raid');
      }
    }
    else {
      atBoundary??=state.elapsed;
      if(state.elapsed-reported>=30){
        reported=state.elapsed;
        const alive=state.raid.animals.filter(a=>a.status!=='gone');
        note('overtime',state.day,state.elapsed,state.raid.waveIndex,alive.length,!!state.raid.pendingWavePlan);
        for(const a of alive)note('actor',a.id,a.species,a.status,a.x,a.z,a.targetId,a.hitsRemaining,
          a.magicHealth,a.magicDown?.until,a.retreatRouteUnknown,a.exit??a.spawn);
      }
      if(state.elapsed-atBoundary>600)throw Error('Night still active after a full day of overtime');
    }
    if(state.tutorial.reading){
      const current=await run({kind:'tutorialCommand',action:'update',narrating:null});
      const msg=current.value?.presentation;
      if(msg?.reading)await run({kind:'tutorialCommand',action:'dismiss',automatic:false,messageId:msg.id,variant:msg.variant??null});
    }
    if (state.pauses.includes("hiring")) {
      staff = dawnCrew(state, money());
      if (!staff) throw Error('Unaffordable hiring pause at dawn');
      await run({ kind: "hire", id: "campaign-hire-" + seq, selection: { olderFemale: staff } });

      continue;
    }
    if(state.pauses.length){await wait(100);continue;}
    if (!state.raid && state.time < 280 && permission(state, "plant")) {
      const desired = desiredCrew(state), extra = desired - staff, center = state.structures.find((c) => c.kind === "center" && c.status === "intact");
      if (extra > 0 && center) {
        const selection = { olderFemale: extra }, cost = Number(hiringCost(selection, { time: state.time }));
        if (money() >= cost + campaignReserve(state, desired)) {
          const hire = await run({ kind: "hireAdditional", id: "campaign-extra-" + seq, selection, centerId: center.id });
          if (hire.events.some((e) => e.type === "HiringConfirmed")) staff += extra;
        }
      }
    }
    if (!state.raid && state.time < 280 && permission(state, "plant")) {
      const species = state.day >= 10 && money() > 1e3 ? ["mijo", "girasol", "sorgo", "maiz", "batata", "algodon", "yuca", "platano"][plantedSequence % 8] : "mijo";
      const price = Number(cropSpec(species).plant_cost);
      if (state.plants.filter(q=>q.alive).length<12&&money() >= campaignReserve(state, staff, 1) + price) {
        let bought = false;
        for (const source of state.plants.filter((p2) => p2.alive && p2.blessing)) {
          for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) {
            const q = { x: source.x + dx, z: source.z + dz };
            if (state.plants.some((p2) => p2.alive && Math.hypot(p2.x - q.x, p2.z - q.z) < 1.2)) continue;
            const r3 = await run({ kind: "plant", id: "campaign-plant-" + seq, species, ...q });
            if (r3.value) {
              bought = true;
              break;
            }
          }
          if (bought) break;
        }
        for (let j = 0; !bought && j < 8 && cursor < coords.length; j++) {
          const q = coords[cursor++], r3 = await run({ kind: "plant", id: "campaign-plant-" + seq, species, ...q });
          bought = !!r3.value;
        }
        if (bought) plantedSequence++;
      }
    }
    if (!enclosed && !state.raid && state.day >= 2 && permission(state, "wall") && state.elapsed - lastDefense >= 30) {
      lastDefense = state.elapsed;
      const land = [...state.plants.filter((p2) => p2.alive), ...state.structures.filter((c) => c.kind === "center" && c.status === "intact").flatMap((c) => centerFootprint(c, state).footprint)];
      if (land.length) {
        const raw = land.reduce((b, p2) => [Math.min(b[0], p2.x), Math.min(b[1], p2.z), Math.max(b[2], p2.x), Math.max(b[3], p2.z)], [Infinity, Infinity, -Infinity, -Infinity]);
        let bounds = [Math.floor((raw[0] - 3) / 6) * 6, Math.floor((raw[1] - 3) / 6) * 6, Math.ceil((raw[2] + 3) / 6) * 6, Math.ceil((raw[3] + 3) / 6) * 6];
        let [x0, z0, x1, z1] = bounds, points = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], options = { smooth: false, snap: false };
        let slots = wallStroke(points, state.structures, options);
        const key=JSON.stringify([bounds,state.structures.filter(s=>s.status==='intact').length]);
        if (key!==lastOrder && slots.length && money() >= campaignReserve(state, staff) + slots.length * Number(wallSpec("zarzas").cost)) {
          let order = await run({ kind: "buildWallChain", id: "campaign-wall-" + seq, material: "zarzas", points, options });
          enclosed=!!order.value;
          lastOrder=key;
        }
      }
    }
    if (!state.raid && permission(state, "plant")) {
      for (const c of state.structures.filter((x) => x.kind === "center" && x.status === "intact" && x.hp < 600)) if (!state.tasks.some((t) => t.kind === "repair" && t.targetId === c.id)) await run({ kind: "requestRepair", id: "campaign-repair-" + seq, targetId: c.id });
      for (const kind of ["multiply", "growth"]) if (state.day >= (kind === "multiply" ? 5 : 3) && state.cooldowns[kind] === 0) {
        const target = state.plants.find(plant => plant.alive && !plant.blessing &&
          (kind === "multiply" ? !plant.multiplyHarvest : plant.water.every(w => w.status !== "due")) &&
          previewSpell(state,kind,plant.x,plant.z,null,plant.id).valid);
        if (target) await run({kind:"castAgricultural", id:"campaign-" + kind + "-" + seq,
          spell:kind, selection:{targetId:target.id}, x:target.x, z:target.z});
      }
    }
    const blessing = chooseAwakening(state, "campaign-bless-" + seq);
    if (blessing) await run(blessing);
    const attack = chooseGuardianAttack(state, "campaign-attack-" + seq);
    if (attack) await run(attack);
    if (state.raid && state.cooldowns.shield === 0 && permission(state, "shield")) {
      const threats = state.raid.animals.filter((a2) => a2.hitsRemaining > 0).map((a2) => ({ a: a2, target: [...state.plants, ...state.structures].find((t) => t.id === a2.targetId) })).sort((a2, b) => Number(b.target?.kind === "center") - Number(a2.target?.kind === "center"));
      for (const { a: a2, target } of threats) if (target && Math.hypot(a2.x - target.x, a2.z - target.z) < 8 && !state.spells.some((x) => x.kind === "shield" && Math.hypot(x.x - target.x, x.z - target.z) < x.radius)) {
        let cast = await run({ kind: "castShield", id: "campaign-shield-" + seq, x: target.x, z: target.z });
        if (cast.value) break;
      }
    }
    // Move the host input clock. Its regular queue subdivides each batch and
    // handles pauses, collisions, speed changes and residency, including raids.
    if(self.realTimeSample){await wait(250);continue;}
    self.testTime+=state.raid?2000:state.time<22?1000:6000;
    host.setNightFastForward(true);
    await host.queueBarrier();
    refresh();
    if(state.day!==lastDay||i%60===0){
      note('day',state.day,state.time,state.elapsed,money(),state.plants.filter(p=>p.alive).length,state.completedNights,state.pauses);
      lastDay=state.day;
    }
    if(state.completedNights>=100)break;
  }
  self.done=true;note('end',state.completedNights,state.result);
}
play().catch(e=>{self.issue=e.stack;console.error('PILOT '+e.stack)});
