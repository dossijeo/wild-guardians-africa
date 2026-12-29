'use strict';
const fs = require('node:fs'), path = require('node:path');

// Import the exact saves exported by wild-native-session-test. No JS authority
// or fallback spatial module is available on this server during this run.
module.exports = async function verifyNative(page, dir) {
  const read = name => fs.readFileSync(path.join(dir, name + '.json'), 'utf8');
  // Windows exports the same harvest on either side of the sound marker.
  // Reopening reconstructs the active contact but must never replay a pick.
  if (process.env.WILD_FARM_SAVES) {
    const slots = ['before-pick','after-pick'].map(name =>
      fs.readFileSync(path.join(process.env.WILD_FARM_SAVES, name+'.json'), 'utf8'));
    const counts = await page.evaluate(async slots => {
      const {campaignChannel} = await import('./campaign-channel.mjs');
      const results = [];
      for (const snapshot of slots) {
        const {tasks,workers,time} = JSON.parse(snapshot);
        const task = tasks.find(t => t.kind==='harvest');
        const worker = workers.find(w => w.taskId===task.id && w.status==='acting');
        const channel = campaignChannel({initialTerrain:false});
        const send = async order => (await channel.send(order)).state;
        const contacts = [];
        try {
          let view = await send({action:'start',snapshot});
          for (let i=0; i<=16; ++i) {
            if (i) view = await send({action:'advance',requestId:i,seconds:.25});
            for (const event of view.harvestAudio ?? []) {
              if (event.taskId!==task.id) continue;
              if (event.workerId!==worker.id || event.targetId!==task.targetId ||
                  (!i && event.kind!=='contact-start')) throw Error('Invalid farm cue '+JSON.stringify(event));
              contacts.push(event.kind);
            }
          }
          const expected = ['contact-start','contact-stop'];
          if (!results.length) expected.splice(1,0,'farm_harvest_pick');
          if (view.time!==time+4 || contacts.join()!==expected.join())
            throw Error('Harvest restore mismatch '+JSON.stringify({time,now:view.time,contacts,expected}));
          results.push(contacts);
        } finally { await channel.send({action:'close'}); }
      }
      return results;
    },slots);
    console.log('Native harvest contacts',JSON.stringify(counts));
  }
  if (process.env.WILD_HUD_PNG)
    await page.exposeFunction('captureNativeFarm', () =>
      page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG}).then(() => true));
  const controls = process.env.WILD_CAMPAIGN_CONTROLS;
  if (controls) {
    const load=name=>fs.readFileSync(path.join(controls,name+'.json'),'utf8');
    if (process.env.WILD_LESSON_SAVES) {
      // Import actual Windows slots before and after tutorialPresent. Use the same
      // store and default Continue path as the native worker, with audio enabled.
      for (const language of ['es','en']) for (const resume of [false,true]) {
        const name = 'lesson-' + (resume ? '' : 'new-') + language;
        const text = fs.readFileSync(path.join(process.env.WILD_LESSON_SAVES, name + '.json'), 'utf8');
        await page.evaluate(() => {
          document.querySelector('#wild').addEventListener('click', () => {
            window.unlocked = window.presentation.hud.enableGuide();
          }, {once:true});
        });
        await page.locator('#wild').click({position:{x:150,y:120}});
        const info = await page.evaluate(async ({text, language, resume}) => {
          if (!await window.unlocked) throw Error('Cannot enable guide audio');
          const store = window.nativeStore();
          const row = await store.save(text);
          const hud = window.presentation.hud;
          let failure;
          const session = window.openCampaign({store,slotId:row.id,english:language==='en',
            width:1280,height:720,back(){throw Error('Unexpected menu');},onError:e=>{failure=e;}});
          window.lessonTest = {session,store,row};
          const state = await session.ready;
          const message = state.tutorial?.presentation;
          if (message?.id !== 'magic.growth' || !message.reading || (message.narrate===false)!==resume ||
              state.tutorial.profileRecords.length || state.time!==JSON.parse(text).time)
            throw Error('Wrong lesson on load '+JSON.stringify(state.tutorial));
          const assets = await hud.settleActors();
          await hud.settlePlacement();
          const until = performance.now() + (resume ? 900 : 10000);
          // This line has facial animation but no authored skeletal gesture.
          let voice, targets = 0;
          do {
            if (failure) throw failure;
            await new Promise(resolve=>requestAnimationFrame(resolve));
            voice = hud.guideVoice();
            targets = hud.facialTargets();
            if (resume && (voice || hud.guideSpeaking() || targets)) throw Error('Repeated lesson voice');
            if (!resume && voice?.seconds>.25 && targets>0) break;
          } while (performance.now()<until);
          if (!hud.guideVisible() || !assets.faceBytes || !hud.guardianDraws() ||
              (!resume && (voice?.voiceId!=='magic.growth.'+language || !(voice.seconds>.25) || !targets)))
            throw Error('Missing lesson or voice '+JSON.stringify([message,voice,hud.guideVisible(),assets,targets,hud.guardianDraws()]));
          return {time:state.time,text:message.text,voice:voice?.voiceId??null,targets};
        },{text,language,resume});
        console.log('Native lesson',name,JSON.stringify(info));
        if (process.env.WILD_HUD_PNG)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-'+name+'.png')});
        await page.evaluate(async () => {
          const {session,store,row} = window.lessonTest;
          session.close();
          if (!await store.erase(row)) throw Error('Lesson row changed');
          store.close();
          await window.presentation.finish();
        });
        await page.reload();
        await page.locator('output[data-status="pass"]').waitFor();
      }
    }
    if(process.env.WILD_LEISURE_SAVES) {
      const slots=Object.fromEntries(['rest','watch','stroll','stroll-alarm','crowd'].map(name=>
        [name,fs.readFileSync(path.join(process.env.WILD_LEISURE_SAVES,name+'.json'),'utf8')]));
      const controls=await page.evaluate(async slots=>{
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const result={};
        for(const [name,text] of Object.entries(slots)) {
          const channel=campaignChannel({initialTerrain:false});
          const send=async order=>(await channel.send(order)).state;
          const before=JSON.parse(text), worker=before.workers[0];
          const save=async()=>JSON.parse((await send({action:'save'})).save);
          try {
            const first=await send({action:'start',snapshot:text});
            if(first.note || first.cues.length || first.raid) throw Error('Bad starting state '+name);
            const between=await save();
            if(between.time!==before.time || between.rng!==before.rng ||
                JSON.stringify(between.workers[0].idleState)!==JSON.stringify(worker.idleState))
              throw Error('Changed off-task state on reload '+name);
            if(name==='crowd' || name==='stroll-alarm') {
              const ack=(await send({action:'advance',requestId:1,seconds:.1})).advanceAck;
              const after=await save();
              if(!after.raid || after.time!==before.dayPlan.at ||
                  ack.inputMicrosConsumed!==(name==='crowd'?0:50000))
                throw Error('Late alarm '+name+' '+JSON.stringify(ack));
              if(name==='crowd') {
                if(after.wildEncounter.focus!==before.structures.at(-1).id ||
                    after.structures[0].hp!==600 || after.workers.length!==24)
                  throw Error('Blocked primary still targeted');
              } else if(after.workers[0].status!=='returning'||after.workers[0].idleState)
                throw Error('Stroll continued through alarm');
              result[name]=after.time;
              continue;
            }
            const frame=await send({action:'advance',requestId:1,seconds:.1});
            const after=await save(), w=after.workers[0];
            const distance=Math.hypot(w.x-worker.x,w.z-worker.z);
            if(after.rng!==before.rng || w.runRemaining!==worker.runRemaining || w.running ||
               frame.advanceAck.inputMicrosConsumed!==100000) throw Error('Changed stamina or campaign clock '+name);
            if(name==='stroll') {
              if(!(distance>0 && distance<=.108001) || worker.idleState.x!==w.idleState.x ||
                 worker.idleState.z!==w.idleState.z) throw Error('Bad walk '+JSON.stringify([distance,w.idleState]));
            } else if(distance || w.idleState.remainingMicros!==worker.idleState.remainingMicros-100000)
              throw Error('Bad wait '+name);
            result[name]=distance;
          } finally {await channel.send({action:'close'});}
        }
        return result;
      },slots);
      console.log('Native leisure',JSON.stringify(controls));
      for(const [name,clip] of [['rest','idle'],['watch','alert'],['stroll','walk']]) {
        const pose=await page.evaluate(async ({snapshot,clip})=>{
          const hud=window.presentation.hud;
          let failure;
          const session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
            back(){throw Error('Closed');},onError:e=>{failure=e;}});
          window.leisureSession=session;
          const first=await session.ready;
          if(!session.playback.control(11)) throw Error('Could not pause leisure');
          const w=JSON.parse(snapshot).workers[0], row=first.actors.find(a=>a[0]===w.id);
          if(!row || row[2]!==clip || row[3]!==w.x || row[4]!==w.z)
            throw Error('Incorrect restored pose '+clip+' '+JSON.stringify(row));
          const assets=await hud.settleActors();
          // Workers carry their own clips. Only wildlife loads separate motion packs.
          if(!(assets?.models>0 && assets.bytes>0) || !hud.camera(5,w.x,w.z) || !hud.camera(3,10))
            throw Error('Missing off-task scene '+JSON.stringify(assets));
          await hud.settlePlacement();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(failure) throw failure;
          return row.slice(0,7);
        },{snapshot:slots[name],clip});
        console.log('Leisure pose',JSON.stringify(pose));
        if(process.env.WILD_HUD_PNG)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-'+name+'.png')});
        await page.evaluate(async()=>{window.leisureSession.close();await window.presentation.finish();});
        await page.reload();
        await page.locator('output[data-status="pass"]').waitFor();
      }
    }
    if(process.env.WILD_GATE_SAVES) for(const material of ['zarzas','empalizada','reforzado']) {
      const snapshot=fs.readFileSync(path.join(process.env.WILD_GATE_SAVES,'gate-'+material+'.json'),'utf8');
      for(const stage of ['resume','open','closed']) {
        const travel=await page.evaluate(async ({stage,material,snapshot})=>{
          const hud=window.presentation.hud;
          if(stage==='resume') {
            const gate=JSON.parse(snapshot).structures.find(s=>s.gate);
            const test=window.gateTest={};
            test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
              back(){throw Error('Closed');},onError:e=>{test.failure=e;},onState:s=>{test.latest=s;}});
            const first=await test.session.ready;
            if(!test.session.playback.control(11)) throw Error('Gate pause failed');
            test.latest=first;
            const door=first.placed.structures.find(s=>s.gate);
            if(!door || door.material!==material || door.gateTravel!==gate.gateTravel ||
                !(door.gateTravel>0 && door.gateTravel<600000)) throw Error('Incorrect gate pose');
            if(!hud.camera(5,door.x,door.z) || !hud.camera(2,270,-36) || !hud.camera(3,10)) throw Error('Gate focus failed');
          } else {
            const test=window.gateTest, target=stage==='open'?600000:0;
            if(!test.session.playback.control(11)) throw Error('Gate resume failed');
            const deadline=performance.now()+45000;
            const start=JSON.parse(snapshot).elapsed;
            while(test.latest.placed.structures.find(s=>s.gate)?.gateTravel!==target) {
              if(test.failure) throw test.failure;
              // The field service point must leave the gate free after transit.
              if(performance.now()>deadline || test.latest.elapsed-start>20)
                throw Error('Gate timeout '+JSON.stringify([material,stage,test.latest.elapsed,
                  test.latest.placed.structures.find(s=>s.gate),test.latest.actors.map(a=>a.slice(0,5))]));
              await new Promise(resolve=>requestAnimationFrame(resolve));
            }
            if(!test.session.playback.control(11)) throw Error('Gate stop failed');
          }
          await hud.settlePlacement();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(window.gateTest.failure) throw window.gateTest.failure;
          const {latest}=window.gateTest;
          return {time:latest.elapsed,travel:latest.placed.structures.find(s=>s.gate).gateTravel};
        },{snapshot,stage,material});
        console.log('Gate',material,stage,JSON.stringify(travel));
        if(process.env.WILD_HUD_PNG)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-'+material+'-'+stage+'.png')});
      }
      await page.evaluate(async()=>{window.gateTest.session.close();await window.presentation.finish();});
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
    }
    const injuries=process.env.WILD_CONTACT_SAVES;
    if(injuries) {
      const results=await page.evaluate(async snapshots=>{
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const pictures={};
        for(const [name,text] of Object.entries(snapshots)) {
          const channel=campaignChannel({initialTerrain:false});
          const send=async order=>(await channel.send(order)).state;
          const before=JSON.parse(text), worker=before.workers[0];
          const clip=name==='rising'?'getup':'fall';
          try {
            const first=await send({action:'start',snapshot:text});
            const actor=first.actors.find(a=>a[0]===worker.id);
            if(!actor || first.cues.length || first.note || actor[3]!==worker.x || actor[4]!==worker.z ||
               (name!=='contact' && actor[2]!==clip)) throw Error('Wrong restored worker: '+name);
            const left=worker.injury?.remainingMicros;
            const elapsed=left?Math.floor(.72*left):1;
            let pending=elapsed;
            for(let id=1;pending>0;++id) {
              const amount=Math.min(125000,pending);
              const frame=await send({action:'advance',requestId:id,seconds:amount/1e6});
              const consumed=frame.advanceAck.inputMicrosConsumed;
              if(!(consumed>0 && consumed<=amount)) throw Error('Stalled recovery');
              pending-=consumed;
            }
            const save=(await send({action:'save'})).save;
            const after=JSON.parse(save), w=after.workers[0];
            if(w.hits!==worker.hits || w.personId!==worker.personId ||
               w.incapacitated!==worker.incapacitated || !after.plants[0].alive)
              throw Error('Replayed contact during '+name);
            if(name==='contact') {
              if(before.rng!==after.rng || after.raid.animals[0].hitsRemaining!==1 ||
                 after.raid.encounters.length!==1) throw Error('Repeated frontal attack');
            } else {
              if(w.injury.remainingMicros!==left-elapsed || w.x!==worker.x || w.z!==worker.z)
                throw Error('Recovery timer or position changed: '+name);
              if(name!=='disabled') pictures[name]=save;
            }
          } finally {await channel.send({action:'close'});}
        }
        return pictures;
      },Object.fromEntries(['fallen','rising','disabled','contact'].map(name=>
        [name,fs.readFileSync(path.join(injuries,name+'.json'),'utf8')])));
      console.log('Native contact: fall, getup, second hit and frontal contact restored');
      for(const [stage,snapshot] of Object.entries(results)) {
        const pose=await page.evaluate(async snapshot=>{
          const hud=window.presentation.hud;
          let failure;
          const session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
            back(){throw Error('Closed');},onError:e=>{failure=e;}});
          window.contactSession=session;
          const first=await session.ready;
          if(!session.playback.control(11)) throw Error('Could not pause injury');
          const assets=await hud.settleActors();
          const w=JSON.parse(snapshot).workers[0], row=first.actors.find(a=>a[0]===w.id);
          if(!assets?.motionBytes || !row || !hud.camera(5,w.x,w.z) || !hud.camera(3,10))
            throw Error('Missing contact scene');
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(failure) throw failure;
          return row[2];
        },snapshot);
        if(pose!==(stage==='fallen'?'fall':'getup')) throw Error('Incorrect recovery pose');
        if(process.env.WILD_HUD_PNG)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-'+stage+'.png')});
        await page.evaluate(async()=>{window.contactSession.close();await window.presentation.finish();});
        await page.reload();
        await page.locator('output[data-status="pass"]').waitFor();
      }
    }
    // Start just before an opportunity, then use a real canvas pointer.
    // The test never requests a specific event or submits a credit.
    const point=await page.evaluate(async snapshot=>{
      const hud=window.presentation.hud;
      const test=window.fieldCheck={completed:0,touches:0,payments:0,receipts:[]};
      const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
        back(){throw Error('Closed field scene');},onError:e=>{test.failure=e;},
        onState(state,command){
          test.latest=state;
          if(command?.microView?.completed) ++test.completed;
          for(const cue of state.cues ?? []) {
            if(cue==='farm_seeds_drop') ++test.touches;
            if(cue==='eco_gain') ++test.payments;
          }
          if(state.microReceipt) test.receipts.push(state.microReceipt);
        }});
      const start=await session.ready;
      test.initial=start.money;
      const plant=JSON.parse(snapshot).plants[0];
      if(!hud.camera(5,plant.x,plant.z)) throw Error('Cannot focus field');
      await hud.settlePlacement();
      await hud.settleActors();
      const until=performance.now()+15000;
      do {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(test.failure) throw test.failure;
        if(!test.latest?.microevent) continue;
        if(test.latest.microevent.type!=='seeds') throw Error('Unexpected microevent');
        for(let y=120;y<640;y+=16) for(let x=80;x<1150;x+=16) {
          if(hud.guideHit(x,y)===180) {
            const canvas=document.querySelector('#wild'), r=canvas.getBoundingClientRect();
            return {x:r.left+x*r.width/canvas.width,y:r.top+y*r.height/canvas.height};
          }
        }
      } while(performance.now()<until);
      throw Error('No visible seeds at '+test.latest?.time);
    },load('field'));
    await page.mouse.move(point.x,point.y);
    await page.mouse.down();
    try {
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-field.png')});
      await page.waitForFunction(()=>window.fieldCheck.failure ||
        window.fieldCheck.latest.money!==window.fieldCheck.initial,null,{timeout:10000});
    } finally {await page.mouse.up();}
    const field=await page.evaluate(async()=>{
      const test=window.fieldCheck;
      try {
        if(test.failure) throw test.failure;
        const {session,initial}=test;
        const saved=await session.playback.issue({action:'save'});
        const snapshot=JSON.parse(saved.save);
        if(test.completed!==1 || saved.money!==initial+1 || snapshot.wildMicro.rewards!==1 ||
           snapshot.wildMicro.ticket || snapshot.awakenings.current.eventsCompleted!==1)
          throw Error('Missing or repeated field reward');
        if(test.touches!==1 || test.payments!==1 || test.receipts.length!==1 ||
           test.receipts[0].delta!==1 || !snapshot.ledger.entries[test.receipts[0].ticket])
          throw Error('Invalid microevent audio or receipt '+JSON.stringify([test.touches,test.payments,test.receipts]));
        return {initial,paid:saved.money,completed:test.completed};
      } finally {test.session.close();await window.presentation.finish();}
    });
    console.log('Native HUD microevent',field);
    await page.reload();
    await page.locator('output[data-status="pass"]').waitFor();
    // The Windows slot was saved immediately after reaching full charge at dawn.
    await page.evaluate(async snapshot=>{
      const hud=window.presentation.hud;
      const test=window.blessCheck={};
      const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
        back(){throw Error('Closed awakening scene');},onError:e=>{test.failure=e;}});
      const first=await session.ready;
      const {blessingTerms:terms,blessings}=first.defense;
      if(first.energy!==100 || !first.defense.canBless || blessings.length!==1 ||
         terms?.growth!==20 || terms.harvest!==20 || !session.playback.control(11))
        throw Error('Missing ready crop offer');
      const [id,x,z]=blessings[0];
      test.id=id;
      test.initial=first.money;
      test.draw=async()=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(test.failure) throw test.failure;
      };
      if(!hud.camera(5,x,z) || !hud.camera(3,10)) throw Error('Cannot focus crop');
      await hud.settlePlacement();
      await test.draw();
      test.select=async()=>{
        for(const button of [23,6]){
          if(hud.panelInput(button,640,350)) throw Error('Spent charge before confirmation');
          await test.draw();
        }
        if(!hud.panelOpen() || hud.panelKey(3)!==130) throw Error('Missing default cancellation');
      };
      await test.select();
    },read('awakening-ready'));
    if(process.env.WILD_HUD_PNG)
      await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-bless.png')});
    const blessing=await page.evaluate(async()=>{
      const {session,select,id,draw,initial}=window.blessCheck;
      const hud=window.presentation.hud;
      let saved;
      try {
        if(hud.panelInput(130)) throw Error('Cancellation submitted a blessing');
        await draw();
        const player=session.playback;
        const before=await player.issue({action:'save'});
        if(hud.panelOpen() || before.energy!==100 || before.money!==initial)
          throw Error('Cancellation did not preserve the offer');
        await select();
        const order=hud.panelInput(131);
        if(order?.action!=='bless' || order.targetId!==id) throw Error('Wrong blessing target');
        const result=await player.issue(order);
        if(result.note || result.energy!==0 || result.defense.blessingTerms ||
           result.cues.filter(c=>c==='spirit_power_activate').length!==1)
          throw Error('Expected one charge and one activation');
        await draw();
        if(hud.panelInput(131)) throw Error('Stale blessing confirmation');
        saved=(await player.issue({action:'save'})).save;
      } finally {session.close();await window.presentation.finish();}
      const {campaignChannel}=await import('./campaign-channel.mjs');
      const channel=campaignChannel({initialTerrain:false});
      try {
        const {state}=await channel.send({action:'start',snapshot:saved});
        if(state.note || state.money!==initial || state.energy!==0 || state.defense.canBless ||
           state.defense.blessingTerms || state.cues.includes('spirit_power_activate'))
          throw Error('Spent offer replayed after loading');
        const restored=JSON.parse((await channel.send({action:'save'})).state.save);
        if(restored.awakenings.total!==1 || !restored.plants.find(p=>p.id===id)?.blessing)
          throw Error('Lost or repeated blessing');
        return {id,energy:state.energy,activations:restored.awakenings.total};
      } finally {await channel.send({action:'close'});}
    });
    console.log('Native HUD awakening',blessing);
    await page.reload();
    await page.locator('output[data-status="pass"]').waitFor();
    const summary=await page.evaluate(async ({ticket,wall,crop,centers,ready})=>{
      const {campaignChannel}=await import('./campaign-channel.mjs');
      const results={};
      async function open(snapshot,run) {
        const channel=campaignChannel({initialTerrain:false});
        const send=async order=>(await channel.send(order)).state;
        try {
          const first=await send({action:'start',snapshot});
          if(first.note) throw Error('Rejected Windows save: '+first.note);
          return await run(send,first);
        } finally { await channel.send({action:'close'}); }
      }
      const claim={action:'microSettle',ticket:JSON.parse(ticket).wildMicro.ticket.id,outcome:'completed'};
      const confirm={action:'microSchedule',speed:1,frequency:'adaptive',economy:true,losses:true,
        moving:false,blocked:false,visible:[JSON.parse(ticket).wildMicro.ticket.targetId]};
      const paid=await open(ticket,async(send,first)=>{
        if(first.microevent) throw Error('Restored offer shown before camera confirmation');
        const visible=await send(confirm);
        if(visible.microevent?.id!==claim.ticket || visible.microevent.remainingMicros!==13000000)
          throw Error('Missing restored ticket');
        const award=await send(claim);
        if(award.note || award.money!==first.money+1 || award.microReceipt?.ticket!==claim.ticket ||
           award.microReceipt.result!=='success' || award.defense?.microReceipt?.ticket!==claim.ticket) throw Error('Invalid ticket credit');
        results.award=award.money-first.money;
        return (await send({action:'save'})).save;
      });
      await open(paid,async(send,first)=>{
        await send(confirm);
        const repeat=await send(claim);
        if(repeat.note!=='rejected'||repeat.money!==first.money) throw Error('Duplicate ticket');
      });
      // A late reinforcement can invalidate the crop the player already selected.
      const reserved=await open(ready,async(send,first)=>{
        const id=first.defense.blessings[0][0];
        const targetId=JSON.parse(ready).structures.find(s=>s.kind==='center').id;
        const hired=await send({action:'extra',targetId,crew:[4,3,4,4]});
        if(hired.note || hired.money!==4 || hired.defense.canBless || hired.defense.blessings.length)
          throw Error('Last affordable harvest still offered');
        const result=await send({action:'bless',targetId:id});
        if(result.note!=='rejected' || result.energy!==100 || result.cues.includes('spirit_power_activate'))
          throw Error('Spent a charge on a stale crop offer');
        return (await send({action:'save'})).save;
      });
      await open(reserved,async(send,first)=>{
        const state=JSON.parse((await send({action:'save'})).save);
        if(first.defense.canBless || first.energy!==100 || first.money!==4 ||
           !state.plants.some(p=>p.alive && !p.blessing && p.centerId))
          throw Error('Lost protected crop on reload');
        results.reservedEnergy=first.energy;
      });
      const piece=JSON.parse(wall).structures.at(-1);
      const remove={action:'removeWall',targetId:piece.id};
      const cleared=await open(wall,async(send,first)=>{
        const sale=await send(remove);
        if(sale.note || sale.money!==first.money+10) throw Error('Incorrect bramble refund');
        results.refund=sale.money-first.money;
        return (await send({action:'save'})).save;
      });
      await open(cleared,async(send,first)=>{
        const repeat=await send(remove);
        const after=JSON.parse((await send({action:'save'})).save);
        if(repeat.note!=='rejected'||repeat.money!==first.money || after.structures.some(s=>s.id===piece.id)
           || after.awakenings.destroyed!==1) throw Error('Removed wall returned or credited twice');
      });
      for(const [name,source] of Object.entries({crop,centers})) {
        const base=JSON.parse(source);
        const next=base.structures.at(-1);
        const done=await open(source,async(send,first)=>{
          const restored=JSON.parse((await send({action:'save'})).save);
          if(name==='centers' && (restored.wildEncounter.focus!==next.id || next.hp!==600 ||
              restored.plants[0].centerId!==next.id)) throw Error('Stale center after import');
          if(name==='crop' && (restored.raid.animals[0].targetId!==base.plants[0].id || !restored.plants[0].alive))
            throw Error('Crop strike lost at import');
          for(let id=1;id<=320;id++) {
            const frame=await send({action:'advance',requestId:id,seconds:.25});
            if(frame.money!==first.money) throw Error('Settlement changed during raid');
            if(frame.raid) continue;
            const saved=(await send({action:'save'})).save;
            if(!JSON.parse(saved).raid) return saved;
          }
          throw Error('Stalled raid: '+name);
        });
        await open(done,async(send)=>{
          const after=JSON.parse((await send({action:'save'})).save);
          if(name==='crop') {
            if(after.plants[0].alive!==false || after.awakenings.current.losses!==1 || after.crates.length)
              throw Error('Crop loss not settled once');
            results.losses=after.awakenings.current.losses;
          } else {
            if(after.structures[0].status!=='ruined' || after.structures.at(-1).hp!==580 ||
               after.plants[0].centerId!==next.id) throw Error('Wrong second target or damage');
            results.hp=after.structures.at(-1).hp;
          }
        });
      }
      return results;
    },{ticket:load('ticket'),wall:load('wall'),crop:load('crop'),centers:load('centers'),ready:read('awakening-ready')});
    console.log('Native controls',summary);
    // Drive the shared removal panel on the Windows save, including its
    // safe default and a second attempt after the authoritative settlement.
    await page.evaluate(async snapshot=>{
      const hud=window.presentation.hud;
      const test=window.wallCheck={};
      const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
        back(){throw Error('Closed wall scene');},onError:e=>{test.failure=e;}});
      const first=await session.ready;
      const piece=JSON.parse(snapshot).structures.at(-1);
      const offer=first.defense.removals.find(row=>row[0]===piece.id);
      if(!offer || offer[5]!==10 || !offer[6] || !session.playback.control(11))
        throw Error('Wrong offer on blessed wall');
      test.id=piece.id;
      test.initial=first.money;
      test.draw=async()=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(test.failure) throw test.failure;
      };
      if(!hud.camera(5,piece.x,piece.z) || !hud.camera(3,10)) throw Error('Cannot focus wall');
      await hud.settlePlacement();
      await test.draw();
      test.select=async()=>{
        for(const id of [13,103,6]){
          if(hud.panelInput(id,640,350)) throw Error('Removed before confirmation');
          await test.draw();
        }
        if(!hud.panelOpen() || hud.panelKey(3)!==132) throw Error('Cancel is not the default');
      };
      await test.select();
    },load('wall'));
    if(process.env.WILD_HUD_PNG)
      await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-remove.png')});
    const refund=await page.evaluate(async()=>{
      const hud=window.presentation.hud,{session,initial,id,draw,select}=window.wallCheck;
      try {
        if(hud.panelInput(132)) throw Error('Cancel submitted a wall order');
        await draw();
        if(hud.panelOpen()) throw Error('Removal panel stayed open');
        const player=session.playback;
        const before=JSON.parse((await player.issue({action:'save'})).save);
        if(Number(before.ledger.balance.n)!==initial || !before.structures.find(s=>s.id===id)?.blessing)
          throw Error('Cancel changed the wall or balance');
        await select();
        const order=hud.panelInput(133);
        if(order?.action!=='removeWall' || order.targetId!==id || Object.keys(order).length!==2)
          throw Error('Wrong removal order '+JSON.stringify(order));
        const done=await player.issue(order);
        if(done.note || done.money!==initial+10 || done.defense.removals?.some(row=>row[0]===id))
          throw Error('Refund or wall list mismatch');
        await hud.settlePlacement();
        await draw();
        if(hud.panelInput(133)) throw Error('Stale removal confirmation');
        const after=JSON.parse((await player.issue({action:'save'})).save);
        if(after.structures.some(s=>s.id===id) || after.awakenings.destroyed!==1 ||
           Number(after.ledger.balance.n)!==done.money) throw Error('Removal state mismatch');
        return {id,initial,final:done.money};
      } finally {session.close();await window.presentation.finish();}
    });
    console.log('Native HUD removal',refund);
    await page.reload();
    await page.locator('output[data-status="pass"]').waitFor();
  }
  const expansion = process.env.WILD_EXPANSION_SAVES;
  if (expansion) {
    const load = suffix => fs.readFileSync(path.join(expansion, 'expansion-'+suffix+'.json'), 'utf8');
    if (process.env.WILD_TERRAIN_ACCESS) {
      // Use the Windows fixtures as an independent reference for the WebAssembly build.
      const cases = JSON.parse(load('terrain'));
      if (cases.length!==7 || !cases.some(s=>s.snapshot.biome==='gran-canon' && s.plan.needsCenter))
        throw Error('Missing terrain controls');
      for (const sample of cases) {
        const result = await page.evaluate(async ({snapshot,x,z,plan}) => {
          const {campaignChannel} = await import('./campaign-channel.mjs');
          const {culture,biome} = snapshot;
          const check = (ok,reason) => { if (!ok) throw Error(biome+'/'+culture+': '+reason); };
          const same = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)<1e-7;
          const channel = campaignChannel();
          const canyon=biome==='gran-canon';
          const sow={action:'plant',crop:0,x:-87,z:25};
          const unavailable=async balance=>{
            const {state:denied}=await channel.send(sow);
            check(denied.note==='rejected' && denied.money===balance,'charged unreachable plot');
          };
          let live, saved, money;
          try {
            const ask = action => channel.send({action,culture,x,z});
            const {state} = await channel.send({action:'start',snapshot:JSON.stringify(snapshot)});
            if (canyon) await unavailable(state.money);
            const {state:quote} = await ask('previewVillage');
            check(quote.money===state.money && quote.expansion.valid===plan.valid,'preview');
            const sale = await ask('foundVillage');
            check(sale.state.expansion.valid===plan.valid,'purchase');
            money = sale.state.money;
            if (canyon) {
              check(quote.expansion.needsCenter && sale.state.expansion.needsCenter &&
                state.money-money===50000,'missing local center requirement');
              await unavailable(money);
            }
            saved = (await channel.send({action:'save'})).state.save;
            const villages = JSON.parse(saved).villages;
            if (!plan.valid) {
              check(!sale.ground && sale.state.note==='rejected' && money===state.money &&
                villages.length===snapshot.villages.length,'rejected site changed settlement');
              return {biome,culture,rejected:true};
            }
            const site = villages.at(-1);
            check(quote.expansion.cost===plan.cost && state.money-money===plan.cost &&
              villages.length===snapshot.villages.length+1,'cost or size');
            check(same(quote.expansion.site,plan.site) && same(site,plan.site) &&
              same(site.entry,plan.site.entry),'wrong site or entrance');
            live = sale.ground;
            check(live?.villages.length===villages.length,'live terrain');
          } finally { await channel.send({action:'close'}); }
          const reload = campaignChannel();
          try {
            const {state,ground} = await reload.send({action:'start',snapshot:saved});
            check(state.money===money && live.villages.length===ground.villages.length,'reload');
            for (const key of ['tiles','masks','waterData','props']) {
              const a=live[key], b=ground[key];
              check(a.length===b.length && a.every((v,i)=>v===b[i]),'reload changed '+key);
            }
            if (canyon) {
              const {state:built}=await reload.send({action:'center',x:-90,z:22});
              const {state:planted}=await reload.send(sow);
              const game=JSON.parse((await reload.send({action:'save'})).state.save);
              const local=game.structures.at(-1);
              check(!built.note && !planted.note && built.money-planted.money===5 &&
                local.villageId===game.villages.at(-1).id && game.plants.length===1 &&
                game.plants[0].centerId===local.id,'wrong local center or seed cost');
            }
            return {biome,culture,money,shift:Math.hypot(plan.site.x-x,plan.site.z-z)};
          } finally { await reload.send({action:'close'}); }
        }, sample);
        console.log('Terrain access',JSON.stringify(result));
      }
      // Reopen the Windows save from the alarm itself. A remote center
      // must not claim a box that nobody can reach across the canyon.
      const island = cases.find(s=>s.alarm);
      if (!island?.stranded || island.income!==14) throw Error('Missing isolated delivery fixture');
      // Pick the isolated bank through the shared HUD. The preview must not
      // spend money, and a purchase must survive a new campaign channel.
      await page.evaluate(async ({snapshot,x,z})=>{
        const hud=window.presentation.hud;
        const test=window.foundCheck={};
        const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
          back(){throw Error('Closed settlement scene');},onError:e=>{test.failure=e;}});
        const start=await session.ready, player=session.playback;
        test.money=start.money;
        test.count=JSON.parse(snapshot).villages.length;
        test.draw=async()=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(test.failure) throw test.failure;
        };
        if(!player.control(11) || start.defense.settlement?.cost!==50000) throw Error('Missing settlement tool');
        await hud.settlePlacement();
        await hud.settleActors();
        if(!hud.camera(5,x,z)) throw Error('Cannot focus the new village');
        await test.draw();
        test.preview=async()=>{
          for(const id of [13,104]){
            if(hud.panelInput(id)) throw Error('Submitted before choosing a site');
            await test.draw();
          }
          const query=hud.panelInput(6,640,360);
          if(query?.action!=='previewVillage') throw Error('Missing preview request '+JSON.stringify(query));
          const reply=await player.issue(query);
          const offer=reply.defense.settlement, quote=offer?.quote;
          if(reply.note || reply.money!==test.money || offer?.cost!==50000 || !quote?.valid ||
             !quote.affordable || !quote.needsCenter || quote.buildings?.length!==10 ||
             quote.x!==query.x || quote.z!==query.z)
            throw Error('Unexpected quote '+JSON.stringify({query,offer}));
          await test.draw();
          if(!hud.panelOpen() || hud.panelKey(3)!==134) throw Error('Must default to cancel');
          return quote;
        };
        await test.preview();
      },{snapshot:JSON.stringify(island.snapshot),x:island.x,z:island.z});
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-village.png')});
      for (const [width,height] of [[568,320],[1280,720]]) {
        await page.evaluate(async ([w,h])=>{
          const {session,draw}=window.foundCheck;
          session.resize(w,h);
          await draw();
          const hud=window.presentation.hud;
          if(hud.panelKey(3)!==134 || hud.panelKey(1)!==-2 || hud.panelKey(3)!==136)
            throw Error('Cannot focus village inspection');
        },[width,height]);
        if(process.env.WILD_HUD_PNG && width===568)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-village-small.png')});
        await page.evaluate(async ()=>{
          const hud=window.presentation.hud;
          if(hud.panelInput(136))
            throw Error('Cannot inspect the village');
          await window.foundCheck.draw();
          if(!hud.panelOpen() || hud.panelKey(3)!==137 || hud.panelInput(135))
            throw Error('Purchase remained active during inspection');
        });
        if(process.env.WILD_HUD_PNG)
          await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-site-'+width+'.png')});
        await page.evaluate(async ()=>{
          const hud=window.presentation.hud;
          if(hud.panelInput(137)) throw Error('Inspection submitted a command');
          await window.foundCheck.draw();
          if(hud.panelKey(3)!==134) throw Error('Inspection lost safe default');
        });
      }
      const founded=await page.evaluate(async()=>{
        const {session,money,count,draw,preview}=window.foundCheck;
        const hud=window.presentation.hud, player=session.playback;
        let saved,site;
        try {
          if(hud.panelInput(134)) throw Error('Cancel submitted an order');
          await draw();
          if(hud.panelOpen()) throw Error('Village panel stayed open');
          const before=await player.issue({action:'save'});
          if(before.money!==money || JSON.parse(before.save).villages.length!==count)
            throw Error('Cancellation changed settlement');
          const quote=await preview();
          const order=hud.panelInput(135);
          if(order?.action!=='foundVillage' || order.x!==quote.x || order.z!==quote.z)
            throw Error('Wrong village order '+JSON.stringify(order));
          const sale=await player.issue(order);
          if(sale.note || !sale.expansion?.valid || sale.money!==money-50000) throw Error('Wrong village charge');
          await hud.settlePlacement();
          await draw();
          if(hud.panelInput(135)) throw Error('Stale village confirmation');
          hud.panelInput(10);
          await draw();
          const save=hud.panelInput(18);
          if(save?.action!=='save') throw Error('Missing village save order');
          saved=(await player.issue(save)).save;
          const villages=JSON.parse(saved).villages;
          site=villages.at(-1);
          if(villages.length!==count+1 || Math.hypot(site.x-quote.site[0],site.z-quote.site[1])>1e-6)
            throw Error('Saved settlement diverged from quote');
        } finally {session.close();await window.presentation.finish();}
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const next=campaignChannel();
        try {
          const {state,ground}=await next.send({action:'start',snapshot:saved});
          if(state.money!==money-50000 || ground.villages.length!==count+1) throw Error('Village reload failed');
          return {villages:ground.villages.length,paid:money-state.money,x:site.x,z:site.z};
        } finally {await next.send({action:'close'});}
      });
      console.log('Reopened HUD village',JSON.stringify(founded));
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
      const recovery = await page.evaluate(async ({alarm,stranded,income})=>{
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const box=alarm.crates[0], receipt='deliver:'+box.id;
        const check=(ok,reason)=>{if(!ok) throw Error('Isolated delivery: '+reason);};
        async function reopen(snapshot,run) {
          const channel=campaignChannel({initialTerrain:false});
          const send=async order=>(await channel.send(order)).state;
          const save=async()=>JSON.parse((await send({action:'save'})).save);
          try {
            const first=await send({action:'start',snapshot:JSON.stringify(snapshot)});
            check(!first.note,'start');
            let requestId=0;
            const step=()=>send({action:'advance',seconds:.25,requestId:++requestId});
            return await run({first,send,save,step});
          } finally {await channel.send({action:'close'});}
        }
        let state=await reopen(alarm,async({first,step,save})=>{
          check(first.raid && !first.defense.unservedCrate,'invalid alarm or premature hint');
          for(let i=0;i<240;i++) if(!(await step()).raid) break;
          const after=await save();
          check(!after.raid && after.structures[0].status==='ruined' &&
            after.structures.at(-1).status==='intact','wrong collapse');
          return after;
        });
        for(let i=0;i<2;i++) state=await reopen(state,async({save,step,first})=>{
          check(first.defense.unservedCrate,'missing center hint');
          for(let k=0;k<20;k++) await step();
          const idle=await save(), drop=idle.crates[0];
          check(drop.id===box.id && !drop.delivered && !drop.carrierId && !drop.centerId &&
            drop.x===box.x && drop.z===box.z && !idle.tasks.length &&
            idle.workers[0].status==='home' && !idle.ledger.entries[receipt],'inaccessible pickup');
          return idle;
        });
        check(state.time===stranded.time && state.ledger.balance.n===stranded.ledger.balance.n,
          'different time or balance from Windows');
        const rebuilt=await reopen(state,async({send,save})=>{
          const built=await send({action:'center',x:-90,z:22});
          check(!built.note && !built.defense.unservedCrate,'rebuild or hint reset');
          const game=await save(), id=game.structures.at(-1).id;
          check(game.tasks.length===1 && [game.workers[0],game.tasks[0],game.crates[0]]
            .every(row=>row.centerId===id),'collector assignment');
          return game;
        });
        const paid=await reopen(rebuilt,async({step,save,first})=>{
          let last;
          for(let k=0;k<200;k++) last=await step();
          const game=await save();
          check(game.crates[0].delivered && last.money===first.money+income &&
            game.ledger.entries[receipt].n===String(income),'sale');
          return game;
        });
        return reopen(paid,async({step,save,first})=>{
          const next=await step(), game=await save();
          check(next.money===first.money && JSON.stringify(game.ledger)===JSON.stringify(paid.ledger),'duplicate credit');
          return {time:state.time,income,box:box.id};
        });
      }, island);
      console.log('Isolated delivery',recovery);
      // After losing one of two centers the remaining box cannot pay for
      // tomorrow's seed. Check both the native quote and the reopened HUD.
      const payroll=await page.evaluate(async stranded=>{
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const channel=campaignChannel({initialTerrain:false});
        const send=async order=>(await channel.send(order)).state;
        const {balance,entries}=stranded.ledger;
        entries.profit.n=String(Number(entries.profit.n)+64-Number(balance.n));
        balance.n='64';
        Object.assign(stranded,{time:599.875,elapsed:60599.875,nightPlan:{at:360,done:true}});
        try {
          await send({action:'start',snapshot:JSON.stringify(stranded)});
          const dawn=await send({action:'advance',seconds:.25,requestId:1});
          if(!dawn.hiring || dawn.money!==64 || dawn.hiringReserve!==5) throw Error('Wrong seed reserve');
          const refused=await send({action:'hire',crew:[0,0,1,1]});
          if(!refused.note || refused.money!==64 || !refused.hiring) throw Error('Spent seed reserve');
          return (await send({action:'save'})).save;
        } finally {await channel.send({action:'close'});}
      },island.stranded);
      await page.evaluate(async snapshot=>{
        const hud=window.presentation.hud;
        const session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
          back(){throw Error('Closed payroll');},onError:e=>{window.payrollFailure=e;},
          onState:(state,input)=>{if(input?.action==='hire') window.payrollReply={state,crew:input.crew};}});
        window.payrollSession=session;
        const start=await session.ready;
        if(!start.hiring || start.hiringReserve!==5 || start.money!==64) throw Error('Lost payroll on reload');
        if(JSON.stringify(start.dayClock)!=='[425,600]' || start.suggestPlanting!==false)
          throw Error('Missing calendar or premature planting hint');
        await hud.settlePlacement();
        await hud.settleActors();
        for (const id of [0,72,73,80]) {
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if (window.payrollFailure) throw window.payrollFailure;
          if (id && hud.hireInput(id)) throw Error('Excess payroll enabled');
        }
      },payroll);
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-payroll.png')});
      // Hiring pauses simulation. Confirm through the modal's normal input
      // handler, since the free-play command channel is blocked until paid.
      await page.keyboard.press('Shift+Digit4');
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>window.payrollFailure || window.payrollReply,undefined,{timeout:10000});
      const paidSlot=await page.evaluate(async()=>{
        try {
          if(window.payrollFailure) throw window.payrollFailure;
          const {state:paid,crew}=window.payrollReply;
          if(JSON.stringify(crew)!=='[0,0,1,0]') throw Error('Wrong daily crew');
          if(paid.note || paid.money!==34 || paid.hiring || paid.defense.unservedCrate)
            throw Error('Wrong payroll or unfunded construction hint');
          if(paid.suggestPlanting!==true) throw Error('Missing affordable planting hint after payroll');
          return (await window.payrollSession.playback.issue({action:'save'})).save;
        } finally {window.payrollSession.close();await window.presentation.finish();}
      });
      console.log('Reopened payroll with seed reserve, paid balance',JSON.parse(paidSlot).ledger.balance.n);
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
      // Reopen after the first wage. Splitting the same request into a
      // daily hire and an extra worker must not spend the seed reserve.
      await page.evaluate(async snapshot=>{
        const hud=window.presentation.hud;
        const test=window.extraCheck={};
        const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
          back(){throw Error('Closed reinforcement check');},onError:e=>{test.failure=e;}});
        const start=await session.ready;
        if(!start.extra || !session.playback.control(11) || start.money!==34 ||
           start.defense.extraReserve!==5 || start.defense.staffCenters?.length!==1)
          throw Error('Missing reinforcement reserve on reopen');
        await hud.settlePlacement();
        await hud.settleActors();
        for(const id of [15,73,80]){
          if(hud.panelInput(id)) throw Error('Spent seed reserve on reinforcement');
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(test.failure) throw test.failure;
        }
        if(!hud.panelOpen()) throw Error('Rejected reinforcement dismissed the panel');
      },paidSlot);
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-reserve.png')});
      await page.evaluate(async()=>{
        const {session}=window.extraCheck;
        try {
          const hud=window.presentation.hud;
          hud.panelInput(81);
          const state=JSON.parse((await session.playback.issue({action:'save'})).save);
          if(state.workers.length!==1 || state.ledger.balance.n!=='34')
            throw Error('Declined reinforcement changed the roster or cash');
        } finally {session.close();await window.presentation.finish();}
      });
      console.log('Reopened reinforcement panel retained 5 of 34 coins');
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
      // The Windows fixture has two ripe plots, a single worker, and no
      // cash. Choose the second through the real HUD before dispatch.
      await page.evaluate(async snapshot=>{
        const hud=window.presentation.hud;
        const test=window.harvestCheck={};
        const session=test.session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
          back(){throw Error('Closed harvest scene');},onError:e=>{test.failure=e;}});
        const start=await session.ready;
        if(!session.playback.control(11) || start.money!==0 || start.defense.harvest?.length!==2)
          throw Error('Missing harvest offers');
        const {tasks,plants}=JSON.parse(snapshot);
        const crop=plants.find(p=>p.id===tasks[1].targetId);
        test.id=crop.id;
        if(!hud.camera(5,crop.x,crop.z) || !hud.camera(3,10)) throw Error('Cannot focus crop');
        await hud.settlePlacement();
        await hud.settleActors();
        for(const id of [14,48]){
          if(hud.panelInput(id)) throw Error('Submitted before choosing a crop');
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(test.failure) throw test.failure;
        }
      },JSON.stringify(island.choice));
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-harvest.png')});
      const choice=await page.evaluate(async()=>{
        const {session,id}=window.harvestCheck;
        let saved;
        try {
          const order=window.presentation.hud.panelInput(6,640,350);
          if(order?.action!=='harvest' || order.targetId!==id) throw Error('Wrong harvest '+JSON.stringify(order));
          const accepted=await session.playback.issue(order);
          if(accepted.note || accepted.money!==0 || accepted.defense.harvest?.length!==1 ||
             accepted.defense.harvest.includes(id)) throw Error('Stale harvest offer');
          saved=(await session.playback.issue({action:'save'})).save;
        } finally {session.close();await window.presentation.finish();}
        const {campaignChannel}=await import('./campaign-channel.mjs');
        const channel=campaignChannel({initialTerrain:false});
        const send=async order=>(await channel.send(order)).state;
        const save=async()=>JSON.parse((await send({action:'save'})).save);
        try {
          const start=await send({action:'start',snapshot:saved});
          if(start.note || start.defense.harvest?.length!==1) throw Error('Lost selection on reload');
          const tasks=JSON.parse(saved).tasks;
          const preferred=tasks.find(t=>t.targetId===id);
          if(tasks.length!==2 || !preferred?.preferred) throw Error('Missing or duplicated work');
          let assigned=false,money=0;
          for(let requestId=1;requestId<=480 && money<28;++requestId) {
            money=(await send({action:'advance',seconds:.25,requestId})).money;
            if(!assigned) {
              const job=(await save()).workers.at(-1).taskId;
              if(!job) continue;
              if(job!==preferred.id) throw Error('Wrong first assignment');
              assigned=true;
            }
          }
          if(!assigned || money!==28 || (await save()).tasks.length) throw Error('Two deliveries expected');
          return {id,money};
        } finally {await channel.send({action:'close'});}
      });
      console.log('Reopened HUD harvest choice',choice);
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
      if (process.env.WILD_HUD_PNG) {
        const image=await page.evaluate(async snapshot=>{
          const hud=window.presentation.hud;
          let failure;
          const session=window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
            back(){throw Error('Closed cargo scene');},onError:e=>{failure=e;}});
          window.islandSession=session;
          const start=await session.ready;
          const drop=JSON.parse(snapshot).crates[0], row=start.placed.crates?.[0];
          if (!session.playback.control(11) || !row || row.id!==drop.id || row.x!==drop.x || row.z!==drop.z)
            throw Error('Missing loose cargo after restore');
          if (!hud.camera(5,row.x,row.z) || !hud.camera(3,10)) throw Error('Cargo focus failed');
          await hud.settlePlacement();
          await hud.settleActors();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if (failure) throw failure;
          return row;
        },JSON.stringify(island.stranded));
        console.log('Isolated cargo scene',JSON.stringify(image));
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-stranded.png')});
        await page.evaluate(async()=>{window.islandSession.close();await window.presentation.finish();});
        await page.reload();
        await page.locator('output[data-status="pass"]').waitFor();
      }
    }
    if (process.env.WILD_REMOTE_CREW) {
      const hire = await page.evaluate(async snapshot => {
        const {campaignChannel} = await import('./campaign-channel.mjs');
        const crew = JSON.parse(snapshot), village = crew.villages[1].id;
        const center = crew.structures.find(s=>s.kind==='center' && s.villageId===village);
        const channel = campaignChannel({initialTerrain:false});
        const send = async order => (await channel.send(order)).state;
        const extra = targetId=>send({action:'extra',targetId,crew:[1,0,0,0]});
        let saved, result;
        try {
          const start = await send({action:'start',snapshot});
          const invalid = await extra('structure-99999');
          if (start.note || invalid.note!=='rejected' || start.money!==invalid.money)
            throw Error('Rejected reinforcement affected wages');
          const hired = await extra(center.id);
          saved = (await send({action:'save'})).save;
          const state=JSON.parse(saved), worker = state.workers.at(-1);
          if (hired.note || !(hired.money<start.money) || state.workers.length!==5 ||
              worker.villageId!==village || worker.centerId!==center.id)
            throw Error('Wrong reinforcement destination or wage');
          result={village,center:center.id,paid:start.money-hired.money,money:hired.money};
        } finally {await channel.send({action:'close'});}
        const next=campaignChannel({initialTerrain:false});
        try {
          const {state}=await next.send({action:'start',snapshot:saved});
          if (state.note || state.money!==result.money || state.workers!==5)
            throw Error('Wrong roster after reopening');
          return result;
        } finally {await next.send({action:'close'});}
      },load('crew'));
      console.log('Native remote hire',JSON.stringify(hire));
      // Move only the test clock across each cutoff, with the daytime alarm
      // already resolved. The host publishes the timetable and bills the order.
      const charges = await page.evaluate(async ({snapshot, targetId}) => {
        const {campaignChannel} = await import('./campaign-channel.mjs');
        const source = JSON.parse(snapshot), charges = [];
        for (const [time, profile, expected] of [
          [249.999999,2,1], [250,2,0], [250.000001,2,0], [250,3,5],
          [299.999999,3,1], [300,3,0], [300.000001,3,0]
        ]) {
          const copy = {...source, time, elapsed: source.elapsed - source.time + time,
                        dayPlan: {...source.dayPlan, done: true}};
          const channel = campaignChannel({initialTerrain:false});
          try {
            const {state: start} = await channel.send({action:'start', snapshot:JSON.stringify(copy)});
            if (start.note || start.time !== time || JSON.stringify(start.shiftEnds) !== '[250,300]' ||
                start.extra !== (time < 300)) throw Error('Wrong reinforcement window at '+time);
            const crew = [0,0,0,0];
            crew[profile] = 1;
            const {state: end} = await channel.send({action:'extra', targetId, crew});
            const paid = start.money - end.money;
            if (paid !== expected || (expected ? end.note : end.note !== 'rejected') ||
                end.workers !== start.workers + Number(expected > 0))
              throw Error('Wrong reinforcement at '+time+' for profile '+profile+': '+paid+' '+end.note);
            charges.push(paid);
            await channel.send({action:'close'});
          } finally { channel.terminate(); }
        }
        return charges;
      }, {snapshot:load('crew'), targetId:hire.center});
      console.log('Native shift boundary charges',JSON.stringify(charges));
      // Exercise the WebAssembly HUD, not just the native channel above.
      // Select the remote center on the map, then verify the saved assignment.
      const sheet = await page.evaluate(async ({snapshot,paid,target}) => {
        const hud = window.presentation.hud;
        let failure;
        const session = window.openCampaign({snapshot,tutorial:false,width:1280,height:720,
          back(){throw Error('Closed reinforcement sheet');},onError:e=>{failure=e;}});
        try {
          const start = await session.ready, player = session.playback;
          if (!start.extra || !player.control(11)) throw Error('Cannot pause before hiring');
          await hud.settlePlacement();
          const draw = async () => {
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            if (failure) throw failure;
          };
          await draw();
          const centers=start.defense.staffCenters;
          const point=centers.find(row=>row[0]===target);
          if(centers.length<2 || !point || !hud.camera(5,point[1],point[2]) || !hud.camera(3,10))
            throw Error('No remote center to pick');
          await draw();
          let focus;
          for(let i=0;i<24 && focus!==15;++i){
            hud.panelKey(1);
            focus=hud.panelKey(3);
          }
          if(focus!==15 || hud.panelInput(focus)) throw Error('Cannot focus reinforcement tool');
          await draw();
          const pick=hud.panelKey(3);
          if(pick!==6) throw Error('Enter did not switch from the tool to the map');
          for (const id of [pick,70]) {
            if (hud.panelInput(id,640,360)) throw Error('Premature order from reinforcement sheet');
            await draw();
          }
          const order = hud.panelInput(80);
          if (order?.action !== 'extra' || order.targetId!==target || JSON.stringify(order.crew) !== '[1,0,0,0]')
            throw Error('Wrong reinforcement payload '+JSON.stringify(order));
          const hired = await player.issue(order);
          if (hired?.note || hired?.workers !== 5 || start.money-hired.money !== paid)
            throw Error('Wrong charge from reinforcement sheet');
          hud.extraAccepted();
          await draw();
          if (hud.panelInput(80)) throw Error('Stale confirmation after hiring');
          hud.panelInput(10);
          await draw();
          const save = hud.panelInput(18);
          if (save?.action !== 'save') throw Error('Missing HUD save order');
          const state = JSON.parse((await player.issue(save)).save);
          const center = state.structures.find(s=>s.id===target && s.kind==='center' && s.status==='intact');
          if (!center || state.workers.at(-1).centerId !== center.id || state.workers.length !== 5 ||
              Number(state.ledger.balance.n)/Number(state.ledger.balance.d) !== hired.money)
            throw Error('Selected reinforcement changed when saving');
          return {center:center.id,paid,workers:hired.workers};
        } finally {session.close();}
      },{snapshot:load('crew'),paid:hire.paid,target:hire.center});
      console.log('Native HUD hire',JSON.stringify(sheet));
      await page.evaluate(()=>window.presentation.finish());
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
    }
    const result = await page.evaluate(async ({initial, expected}) => {
      const {campaignChannel} = await import('./campaign-channel.mjs');
      const reference = JSON.parse(expected);
      let snapshot = initial, hot;
      const fields = ['tiles','masks','waterData','props'];
      function difference(a,b,key) {
        const x=a[key],y=b[key];
        if (x.length!==y.length) return 'length '+x.length+' vs '+y.length;
        const i=x.findIndex((v,i)=>v!==y[i]);
        return i<0 ? '' : i+' ('+x[i]+' vs '+y[i]+')';
      }
      for (let i=1;i<=reference.villages.length;i++) {
        const channel=campaignChannel();
        try {
          const {state,ground}=await channel.send({action:'start',snapshot});
          if (state.note || ground.villages.length!==i) throw Error('Invalid settlement on load');
          if (hot) {
            for (const key of fields) {
              const diff = difference(hot,ground,key);
              if (diff) throw Error('Terrain mismatch at '+i+' '+key+' '+diff);
            }
          }
          if (i===reference.villages.length) {
            if (state.money!==Number(reference.ledger.balance.n) ||
                state.placed.villageLayout.length!==ground.villages.flatMap(v=>v.buildings).length)
              throw Error('Incorrect final settlement or balance');
            return {buildings:state.placed.villageLayout.length, money:state.money};
          }
          const {culture,x,z}=reference.villages[i];
          const ask=async action=>(await channel.send({action,culture,x,z})).state;
          const quote=await ask('previewVillage');
          const bought=await channel.send({action:'foundVillage',culture,x,z});
          const purchase=bought.state;
          hot=bought.ground;
          if (!hot || hot.villages.length!==i+1 || !difference(hot,ground,'tiles') ||
              !difference(hot,ground,'props')) throw Error('Missing live terrain change');
          if (!quote.expansion.valid || quote.money!==state.money || !purchase.expansion.valid ||
              purchase.money!==state.money-quote.expansion.cost ||
              purchase.placed.villageLayout.length!==reference.villages.slice(0,i+1).flatMap(v=>v.buildings).length)
            throw Error('Invalid expansion transaction '+i);
          const again=await ask('foundVillage');
          if (again.note!=='rejected' || again.money!==purchase.money)
            throw Error('Repeated settlement debit');
          snapshot=(await channel.send({action:'save'})).state.save;
        } finally {await channel.send({action:'close'});}
      }
    }, {initial:load('start'),expected:load('end')});
    console.log('Native expansion',result);
    for (const stage of ['live','reload']) {
      const shown=await page.evaluate(async ({start,expected,stage})=>{
        const villages=JSON.parse(expected).villages, hud=window.presentation.hud;
        let failure;
        const session=window.openCampaign({snapshot:stage==='live'?start:expected,tutorial:false,
          width:1280,height:720,back(){throw Error('Closed');},onError:e=>{failure=e;}});
        await session.ready;
        window.expansionSession=session;
        const player=session.playback;
        if(!player.control(11)) throw Error('Could not pause');
        const ready=async()=>{
          await hud.settlePlacement();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if(failure) throw failure;
        };
        await ready();
        if(stage==='live') for(const {culture,x,z} of villages.slice(1)) {
          const order={culture,x,z};
          const before=hud.placementStats().count;
          const quote=await player.issue({...order,action:'previewVillage'});
          if(failure) throw failure;
          if(!quote?.expansion.valid || hud.placementStats().count!==before) throw Error('Preview changed the scene');
          const sale=await player.issue({...order,action:'foundVillage'});
          if(failure) throw failure;
          await ready();
          if(!sale?.expansion.valid || hud.placementStats().count!==before+10) throw Error('Missing buildings');
        }
        if(!hud.camera(5,125,12)) throw Error('Missing site focus');
        await ready();
        return hud.placementStats();
      },{start:load('start'),expected:load('end'),stage});
      if(process.env.WILD_HUD_PNG)
        await page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG.replace(/\.png$/, '-'+stage+'.png')});
      console.log('Expansion scene',stage,shown);
      await page.evaluate(async()=>{window.expansionSession.close();await window.presentation.finish();});
      await page.reload();
      await page.locator('output[data-status="pass"]').waitFor();
    }
  }
  // Resume between two grid nodes on the clear opening stretch. The first
  // leg should continue forwards without spending metres retracing the path.
  const resumedSteps = await page.evaluate(async empty => {
    const {campaignChannel} = await import('./campaign-channel.mjs');
    const positions = [];
    for (const commute of [true,false]) for (const tasks of [2,3]) {
      let channel = campaignChannel({initialTerrain:false});
      const issue = async order => {
        const {state} = await channel.send(order);
        if (state.note) throw Error(order.action+' refused during route check: '+state.note);
        return state;
      };
      const save = async () => (await issue({action:'save'})).save;
      try {
        await issue({action:'start',snapshot:empty});
        await issue({action:'recommended'});
        await issue({action:'plant',crop:0,x:82.5,z:6});
        await issue({action:'hire',crew:[0,0,1,0]});
        for (const x of [85,80].slice(0,tasks-1)) await issue({action:'plant',crop:0,x,z:6});
        const hired=JSON.parse(await save()), origin=hired.workers[0];
        if (!commute) {
          // Keep the original urgency control on the same straight route
          // with a worker who is already on duty.
          origin.status='idle';
          await channel.send({action:'close'});
          channel=campaignChannel({initialTerrain:false});
          await issue({action:'start',snapshot:JSON.stringify(hired)});
        }
        await issue({action:'advance',seconds:1,requestId:1});
        const snapshot = await save();
        await channel.send({action:'close'});
        channel = campaignChannel({initialTerrain:false});
        await issue({action:'start',snapshot});
        const after=await issue({action:'advance',seconds:.1,requestId:1});
        const worker = JSON.parse(await save()).workers[0];
        const running = commute || tasks===3, distance = (running ? 2.4 : 1.08)*1.1;
        const pose=after.actors.find(a=>a[0]===worker.id);
        if (worker.id!==origin.id || worker.running!==running ||
            pose?.[2] !== (running?'run':'walk') ||
            Math.abs(worker.runPhase-origin.runPhase-(running?1.1:0))>1e-5 ||
            Math.abs(worker.x-origin.x-distance)>1e-4 || Math.abs(worker.z-origin.z)>1e-4 ||
            Math.abs(origin.runRemaining-worker.runRemaining-(!commute && running ? distance : 0))>1e-4)
          throw Error('Wrong resumed '+(commute?'commute':'field route')+' with '+tasks+' tasks');
        positions.push(worker.x);
      } finally {await channel.send({action:'close'});}
    }
    return positions;
  },read('empty'));
  console.log('Resumed worker positions',resumedSteps);
  const stats = await page.evaluate(async ({farm, attack, strike, harvest}) => {
    const {campaignChannel} = await import('./campaign-channel.mjs');
    const {campaignStore} = await import('./campaign-store.mjs');
    let channel, saved;
    const start = async (snapshot, generateVillage = false) => {
      channel = campaignChannel();
      const {state, ground} = await channel.send({action:'start', snapshot, generateVillage});
      if (state.note || ground.tiles.length !== 25*(2+49*49*4) || ground.masks.length !== 25*35*35*4 ||
          !ground.villages[0].buildings.length || !ground.props.length || ground.props.length%7)
        throw Error('Incomplete native terrain');
      return state;
    };
    const close = () => channel.send({action:'close'});
    const advance = async id => (await channel.send({action:'advance', seconds:.25, requestId:id})).state;
    const {freshSite} = await import('./fresh-site.mjs');
    for (let b=0;b<6;++b) {
      const first=await start(await freshSite(b,b%5,true));
      if(first.day!==1 || first.elapsed!==0) throw Error('Invalid authored village');
      await close();
    }
    const random=await freshSite(0,0,false);
    const fresh=await start(random,true);
    const resolved=JSON.parse((await channel.send({action:'save'})).state.save);
    if(fresh.day!==1 || !resolved.villages[0].buildings.length || resolved.seed!==JSON.parse(random).seed)
      throw Error('Unresolved new settlement');
    await close();
    // A worker already owns this automatic job in the Windows export.
    // Repeating the request on either side of a reload cannot add a job.
    let cutHarvest = harvest;
    const original = JSON.parse(harvest);
    const task = original.tasks.find(t=>t.kind==='harvest' && t.workerId);
    if (!task) throw Error('Missing harvest assignment');
    for (let attempt=0;attempt<2;attempt++) {
      await start(cutHarvest);
      const {state:result} = await channel.send({action:'harvest',targetId:task.targetId});
      if (result.note) throw Error('Rejected mature crop');
      cutHarvest=(await channel.send({action:'save'})).state.save;
      const snapshot=JSON.parse(cutHarvest);
      if (snapshot.elapsed!==original.elapsed || JSON.stringify(snapshot.tasks)!==JSON.stringify(original.tasks) ||
          JSON.stringify(snapshot.ledger)!==JSON.stringify(original.ledger))
        throw Error('Duplicated or reassigned harvest after restore');
      await close();
    }
    // Load the Windows export, move to one microsecond before impact and
    // reopen both sides of that boundary in independent WASM sessions.
    const attackCut = JSON.parse(strike), pending = attackCut.raid.animals[0];
    // The placement projection only carries drawing fields, without IDs.
    if (attackCut.structures.length !== 1 || attackCut.structures[0].id !== pending.targetId)
      throw Error('Expected the single center to be targeted');
    const hp = state => state.placed.structures.find(s=>s.kind==='center')?.hp;
    let hit = await start(strike);
    if (pending.status !== 'attacking' || hp(hit)!==600) throw Error('Expected pending first strike');
    let left = Math.round(pending.attackRemaining*1e6)-1;
    for (let id=1;left>0;++id) {
      const dt = Math.min(left,250000);
      hit = (await channel.send({action:'advance',requestId:id,seconds:dt/1e6})).state;
      if (hp(hit)!==600) throw Error('Early strike');
      left -= dt;
    }
    const reopen = async () => {
      const text = (await channel.send({action:'save'})).state.save;
      await close();
      const next = await start(text);
      if (next.cues.length) throw Error('Replayed an impact cue');
      return next;
    };
    hit = await reopen();
    if (hp(hit)!==600) throw Error('Strike applied during load');
    hit = (await channel.send({action:'advance',requestId:1,seconds:.000001})).state;
    if (hp(hit)!==580 || hp(await reopen())!==580 || hp(await advance(1))!==580)
      throw Error('Missing or duplicate impact after reload');
    await close();
    let night = await start(attack);
    if (!night.raid || night.money!==489 || !night.placed.structures.some(s=>s.gate))
      throw Error('Missing gate or raid');
    night = await advance(1);
    saved = (await channel.send({action:'save'})).state.save;
    if (!saved) throw Error('Missing native campaign save');
    await close();
    const cut = JSON.parse(saved);
    const record = cut.wildEncounter;
    if (record?.version !== 2 || 'origin' in record || 'steps' in record || 'events' in cut ||
        'reservations' in cut.raid || cut.raid.animals.some(a => 'path' in a || 'reservation' in a))
      throw Error('Expected only current encounter state');
    const store = window.nativeStore();
    const legacy = campaignStore();
    let slot;
    try {
      slot = await store.save(saved);
      if (await store.load(slot.id) !== saved || slot.money !== night.money)
        throw Error('Changed native slot');
      if ((await legacy.list()).some(s => s.id === slot.id))
        throw Error('Native slot leaked into legacy menu');
      // Unique IDs ensure a duplicate key cannot conceal an invalid import.
      const bad = [
        {wildEncounter:{...cut.wildEncounter,version:1}},
        {wildEncounter:{...cut.wildEncounter,orders:undefined}},
        {wildEncounter:{...cut.wildEncounter,steps:[]}},
        {villages:undefined}, {villages:[]}, {result:'defeat'},
        {workerPhysicsCheckpoint:{}}, {workerNativeAuthorityCheckpoint:null}
      ];
      const prior=await store.list();
      for (const [db,text] of [[legacy,saved],...bad.map(change=>
        [store,JSON.stringify({...cut,...change,slotId:crypto.randomUUID()})])]) {
        let rejected = false;
        try { await db.save(text); } catch (e) { rejected = e instanceof TypeError; }
        if (!rejected) throw Error('Accepted incompatible save');
      }
      if (JSON.stringify(await store.list())!==JSON.stringify(prior) || await store.load(slot.id)!==saved)
        throw Error('Rejected import changed native slots');
    } finally {store.close();legacy.close();}
    let state = await start(saved);
    if (!state.raid || state.time!==night.time || state.money!==night.money || state.cues.length)
      throw Error('Changed raid on reload');
    for(let i=1;i<=800 && state.day===1;++i) state=await advance(i);
    if (state.raid || state.day!==2 || !state.hiring || state.nights!==1)
      throw Error('Failed to reach dawn '+JSON.stringify([state.day,state.time,state.pauses,state.note]));
    await close();

    let latest, failure;
    const session=window.openCampaign({
      snapshot:farm, tutorial:false, width:1280, height:720,
      back(){throw Error('Unexpected back');}, onError:e=>{failure=e;}, onState:s=>{latest=s;}
    });
    try {
      const first=await session.ready;
      if(first.money!==475 || first.workers!==4 || !first.placed.structures.some(s=>s.gate))
        throw Error('Missing restored farm');
      const until=performance.now()+20000;
      while(!latest || latest.elapsed<first.elapsed+4) {
        if(failure) throw failure;
        if(performance.now()>until) throw Error('Farm stalled after restore');
        await new Promise(resolve=>setTimeout(resolve,30));
      }
      if (!latest.actors.length) throw Error('No visible workers');
      await window.captureNativeFarm?.();
      return {slotId:slot.id,impact:hit.elapsed,raid:night.time,day:state.day,money:state.money,workers:latest.actors.length,
              elapsed:latest.elapsed, commands:session.count};
    } finally {session.close();}
  }, {farm:read('gate-farm'),harvest:read('harvest'),attack:read('night-gate'),strike:read('night-strike')});
  const draws=await page.evaluate(()=>window.presentation.finish());
  if (!draws) throw Error('No farm draws');
  const {slotId, ...summary}=stats;
  console.log('Native worker',summary,'draws',draws);
  await page.reload();
  await page.locator('output[data-status="pass"]').waitFor();
  const dawn=await page.evaluate(async slotId=>{
    const store = window.nativeStore();
    let latest, failure;
    const session=window.openCampaign({
      store,slotId,tutorial:false,width:1280,height:720,
      back(){throw Error('Unexpected back');},onError:e=>{failure=e;},onState:s=>{latest=s;}
    });
    try {
      const first=await session.ready;
      const assets=await window.presentation.hud.settleActors();
      if (!assets?.motionBytes) throw Error('Raid motion did not load');
      if (!first.raid || !session.playback.control(12) || !session.playback.control(12) ||
          session.playback.speed!==5) throw Error('Could not resume at 5x');
      const until=performance.now()+90000;
      while (!latest || latest.day===1) {
        if(failure) throw failure;
        if(performance.now()>until) throw Error('Raid stalled at '+latest?.time);
        await new Promise(resolve=>setTimeout(resolve,30));
      }
      if (!latest.hiring || latest.raid || latest.nights!==1) throw Error('No hiring after raid');
      return {day:latest.day,money:latest.money,commands:session.count,motionBytes:assets.motionBytes};
    } finally {session.close();store.close();}
  },slotId);
  if (dawn.day!==summary.day || dawn.money!==summary.money) throw Error('Different outcome at 5x');
  const nightDraws=await page.evaluate(()=>window.presentation.finish());
  if (nightDraws<30) throw Error('No raid draws');
  console.log('Native night',dawn,'draws',nightDraws);
};
