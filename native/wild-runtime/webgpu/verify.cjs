'use strict';
// Developer-only integration test. Serve only whitelisted build files on loopback.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const [graphics, simulation, snapshot, lib, channel = 'msedge'] = process.argv.slice(2);
if (!snapshot)
  throw Error(
      'usage: verify.cjs <webgpu-build> <web-campaign> <raid-motion.json> [playwright-core path] [channel]');
const {chromium} = require(lib || 'playwright-core');
const nativeSaves = process.env.WILD_NATIVE_SAVES;
const files = new Map([['/raid-motion.json', snapshot]]);
files.set('/index.html', path.join(graphics, 'index.html'));
const actors = process.env.WILD_ACTOR_DIR || path.join(graphics, 'actors');
const tutorialDir = process.env.WILD_TUTORIAL_SITES
  ? process.env.WILD_TUTORIAL_DIR || path.join(graphics, 'tutorial') : null;
require('./stage-play.cjs').addRuntimeFiles((name, root, rel) => {
  if (files.has('/' + name)) throw Error('Duplicate browser asset ' + name);
  files.set('/' + name, path.join(root, rel));
}, graphics, simulation, actors, tutorialDir, require('../campaign-physics/web-resources.cjs').resources,
   nativeSaves ? process.env.WILD_NATIVE_WORKER || simulation : null);
if (!nativeSaves) {
  // The comparison worker and its companion modules are test inputs only.
  for (const name of ['campaign-worker.mjs', 'spatial-savanna.wasm', 'spatial-simd.wasm',
                      'wild-campaign-physics.mjs', 'wild-campaign-physics.wasm',
                      'content/destruction.json', 'content/worker-center-templates.json'])
    files.set('/engine/' + name, path.join(simulation, name));
}
for (const f of files.values()) fs.accessSync(f);
const types = {
  '.wav': 'audio/wav',
  '.opus': 'audio/ogg',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.html': 'text/html',
  '.json': 'application/json'
};
const server = http.createServer((req, res) => {
  if (req.headers.host !== '127.0.0.1:' + server.address().port || !files.has(req.url)) {
    if (req.url !== '/favicon.ico') console.error('Miss', req.url);
    res.writeHead(req.url === '/favicon.ico' ? 204 : 404).end();
    return;
  }
  const file = files.get(req.url);
  if (req.url.endsWith('.wrs')) {
    const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '');
    const size = fs.statSync(file).size;
    if (!m || +m[1] > +m[2] || +m[2] >= size) return res.writeHead(416).end();
    const start = +m[1], end = +m[2];
    res.writeHead(206, {'Content-Type':'application/octet-stream', 'Content-Length':end-start+1,
                        'Content-Range':'bytes '+start+'-'+end+'/'+size});
    fs.createReadStream(file, {start,end}).pipe(res);
    return;
  }
  res.writeHead(
      200,
      {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length':fs.statSync(file).size, 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
async function selectSite({en, random}) {
  const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const show=async label=>{await wait();await window.captureGround(label+(en?'-en':'-es'));};
  const menu=window.newCampaign({english:en});
  const key=window.tutorialKeys;
  try {
    await menu.ready;
    menu.resize(1280,720);
    await wait();
    if(random){
      // Desert / Ethiopian, with a different seed each time.
      await key({x:900,y:412});
      await key({x:710,y:613});
      await key({x:775,y:412});
      await show('random');
      await key({x:610,y:613});
    }else{
      await show('biomes');
      if(en) {
        menu.resize(390,844);
        await show('biosmall');
        menu.resize(1280,720);
        await wait();
        await key(['ArrowRight','ArrowLeft']);
        await key(['v']);
        await window.waitArt('full-biome0');
        await show('zoom');
        await key(['Escape','Enter']);
        await show('cultures');
        menu.resize(390,844);
        await show('cultsmall');
        menu.resize(1280,720);
        // Hit-test before the resized menu's first redraw.
        await key({x:1136,y:106});
        await window.waitArt('full-culture0');
        await show('portraitzoom');
        await key(['Escape','Enter']);
      }else{
        await key({x:380,y:240});
        await key({x:710,y:613});
        await key({x:380,y:240});
        await show('cultures');
        await key({x:850,y:613});
      }
    }
    const choice=await Promise.race([menu.selection,new Promise((_,reject)=>
      setTimeout(()=>reject(Error('New campaign selection timed out')),5000))]);
    if(!choice || choice.generateVillage!==random)throw Error('Incorrect selection type');
    const data=JSON.parse(choice.snapshot);
    if(data.biome!==(random?'desierto':'sabana') || data.culture!==(random?'etiope':'mapungubwe') ||
       data.slotId?.length!==36 || data.elapsed!==0) throw Error('Wrong choice '+data.biome+'/'+data.culture);
    return choice;
  }finally{menu.close();}
}
async function startRandom(choice) {
  let session;
  try{
    session=window.openCampaign({...choice,english:true,width:1280,height:720,back(){},tutorial:false});
    const first=await session.ready;
    if(first.day!==1||first.elapsed!==0||first.note)throw Error('Random terrain not ready');
    await new Promise(resolve=>setTimeout(resolve,300));
    await window.captureGround('randomworld-en');
    console.log('Random village',first.day,first.money);
  }finally{session?.close();await window.presentation.finish();}
}
// Advance the campaign only after a gesture on each reading.
async function tutorial({snapshot, en}) {
  const {hud, check} = window.presentation;
  // Probe the published hit map at the test viewport and click its interior.
  // Never synthesize a control ID or bypass pointer handling.
  function button(id) {
    for(let y=10;y<720;y+=16) for(let x=10;x<1280;x+=16)
      if(hud.guideHit(x,y)===id && hud.guideHit(x-6,y-6)===id && hud.guideHit(x+6,y+6)===id)
        return {x,y};
    throw Error('Missing button '+id);
  }
  if(!await window.unlocked) throw Error('Guide audio not enabled');
  const {campaignStore}=await import('./campaign-store.mjs');
  const store=campaignStore();
  let session, playback, saved, returned=false, latest, clockError, advances=0, onCommand;
  try {
  session=window.openCampaign({
    snapshot, english:en, width:1280, height:720,
    store,onSaved: row=>{saved=row;},onSaveError:error=>{clockError=error;}, back:()=>{returned=true;},
    onError:error=>{clockError=error;},
    onState(state,command,binary){
      if(binary?.length) throw Error('Unexpected physical poses in tutorial');
      latest=state;
      if(command.action==='advance') ++advances;
      else if(onCommand){const fn=onCommand;onCommand=null;fn(command,state);}
    }
  });
  const first=await session.ready;
  playback=session.playback;
  if(first.tutorial?.presentation?.id!=='basic.introduction'||!first.tutorial.presentation.reading||
     !Array.isArray(first.tutorial.profileRecords))throw Error('Missing tutorial introduction');
  const lang = en?'en':'es';
  const loaded=await hud.settleActors();
  const start=await check(first,1280,720,en);
  if (!loaded.faceBytes || !hud.guideVisible() || !hud.guardianDraws()) throw Error('Missing tutorial guide');
  const spoken = async () => {
    const until = performance.now() + 10000;
    while(performance.now()<until){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const span=hud.guideVoice();
      if(span?.language===lang && span.seconds>.25 && hud.guideSpeaking() && hud.facialTargets()>0)
        return {...span,targets:hud.facialTargets()};
    }
    throw Error('Missing voiced pose for '+lang+' '+JSON.stringify(hud.guideVoice()));
  };
  const voice = await spoken();
  if (window.captureGround) await window.captureGround('intro-'+lang);
  const from=hud.submitted;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(hud.submitted<=from) throw Error('Portrait stopped on a paused view');
  await check(first,390,844,en);
  if(window.captureGround) await window.captureGround('narrow-'+lang);
  if(!hud.nextGuidePage()) throw Error('Expected paginated introduction');
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(window.captureGround) await window.captureGround('continued-'+lang);
  await check(first,1280,720,en);
  async function interact(expected, automatic=false, keys=null) {
    let timer;
    const completion=new Promise((resolve,reject)=>{
      onCommand=async (command,reply)=>{
        try {
          if(keys ? command.action!==expected : command.automatic!==automatic ||
             (expected && (reply.tutorial?.presentation?.id!==expected || !reply.tutorial.presentation.reading)))
            throw Error('Unexpected tutorial input '+JSON.stringify(command));
          if(reply.note) throw Error(command.action+' rejected: '+reply.note);
          const view=await check(reply,1280,720,en);
          resolve({reply,view});
        } catch(error){reject(error);}
      };
      timer=setTimeout(()=>reject(Error('Guide control timeout '+JSON.stringify({
        lang,seq:session.count,expected,keys,automatic,hit:keys?.x && hud.guideHit(keys.x,keys.y),
        panel:hud.guideVisible(),voice:hud.guideVoice()?.voiceId}))),automatic?60000:10000);
    });
    try {
      // Finish local text pages before waiting for a dismissal command.
      if (!automatic && !keys) {
        for (let page=0; hud.nextGuidePage(); ++page) {
          if (page>=32) throw Error('Unbounded guide pagination');
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      }
      if (keys?.x && !hud.guideHit(keys.x,keys.y)) throw Error('Missing button at '+JSON.stringify({keys,expected,seq:session.count}));
      const [result]=await Promise.all([completion,automatic ? null : keys ? window.tutorialKeys(keys) : window.advanceGuide(en)]);
      return result;
    } finally {clearTimeout(timer);}
  }
  const {reply:second,view:next}=await interact('basic.center');
  if(start.hash!==next.hash || start.lower===next.lower || !hud.guideVisible())
    throw Error('Tutorial view mismatch');
  const centerVoice=await spoken();
  if (voice.voiceId===centerVoice.voiceId) throw Error('Old voice retained');
  if(window.captureGround) await window.captureGround('center-'+lang);
  await check(second,740,360,en);
  if(window.captureGround) await window.captureGround('wide-'+lang);
  if (!hud.nextGuidePage()) throw Error('New reading inherited previous page on resize');
  await check(second,1280,720,en);
  await interact(undefined,!en);
  if(hud.guideVisible() || hud.guardianDraws()) throw Error('Guide survived dismissal');
  const submitted=hud.submitted;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(hud.submitted!==submitted) throw Error('Redraw after dismissal');
  const repaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await repaint();
  if (window.captureGround) await window.captureGround('build-'+lang);
  const {reply:goal}=await interact('tutorialGuide',false,en?button(3):['b']);
  if(en && goal.guide?.target!==null) throw Error('Manual dismissal should suppress the site');
  if(!en) {
    if(goal.guide?.target?.target!=='center-site') throw Error('Missing center site '+JSON.stringify(goal.guide));

    let progress=hud.guideFlight(), moving=false;
    const until=performance.now()+8000;
    while(progress<1000 && performance.now()<until) {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const weight=hud.guideFlight();
      if(weight<progress || hud.guideVoice()) throw Error('Invalid pointing phase');
      if(weight>0 && weight<1000) moving=true;
      progress=weight;
    }
    if(!moving || progress!==1000 || !hud.guardianDraws()) throw Error('Guide flight failed '+progress);
    if(window.captureGround) await window.captureGround('site-'+lang);
  }
  const progress=hud.guideFlight();
  await repaint();
  if (en) {
    if(hud.groundPick(1164,504,1280,720)) throw Error('Powers button leaked a ground pick');
    const pick=()=>hud.groundPick(810,425,1280,720);
    const original=pick();
    if (!original) throw Error('Missing ground before camera input');
    let prior=original;
    // The village opens close to the houses. Zoom out before panning
    // to the free plot used for the manual center and planting checks.
    for (const gesture of ['orbit','zoom','reset','wide','pan','zoom']) {
      await window.cameraGesture(gesture);
      await repaint();
      const p=pick();
      if (!p || Math.hypot(p.x-prior.x,p.z-prior.z)<.05)
        throw Error('Camera did not respond to '+gesture);
      if (gesture==='reset' && Math.hypot(p.x-original.x,p.z-original.z)>.002)
        throw Error('Recenter changed the home view');
      prior=p;
    }
    if (window.captureGround) await window.captureGround('moved-'+lang);
  }
  const {reply:built}=await interact('center',false,en?{x:810,y:425}:['Enter']);
  if(built.note || !built.placed) throw Error('Center placement failed '+built.note);
  if(!built.center || hud.guideFlight()!==-1) throw Error('Center missing or flight survived tool change');
  let hired=0;
  {
    if(built.tutorial?.presentation?.id!=='basic.plant') throw Error('No planting reading '+JSON.stringify(built.tutorial));
    await spoken();
    await interact(undefined,!en);
    await repaint();
    const {reply:plant}=await interact('tutorialGuide',false,en?button(3):['c']);
    if(en ? plant.guide?.target!==null : plant.guide?.target?.target!=='plant-site')
      throw Error('Unexpected planting site '+JSON.stringify(plant.guide));
    const until=performance.now()+8000;
    while(!en && hud.guideFlight()<1000 && performance.now()<until)
      await new Promise(resolve=>requestAnimationFrame(resolve));
    await repaint();
    if(hud.guideFlight()!==(en?-1:1000)) throw Error('Unexpected plant gesture');
    if(window.captureGround) await window.captureGround('plant-'+lang);
    const {reply:staff}=await interact('plant',false,en?{x:655,y:535}:['Enter']);
    if(!staff.hiring || staff.placed?.plants?.length!==1 || staff.tutorial?.hiringNarration?.id!=='basic.hiring')
      throw Error('No hiring task');
    await window.tutorialKeys(['2','3','4']);
    await window.tutorialKeys(button(70));
    await check(staff,390,844,en);
    if(window.captureGround) await window.captureGround('hire-narrow-'+lang);
    await check(staff,1280,720,en);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(window.captureGround) await window.captureGround('hire-'+lang);
    const {reply:team}=await interact('hire',false,['Enter']);
    if(team.hiring || team.workers!==4 || team.tutorial.presentation?.id!=='basic.work')
      throw Error('Missing team or work lesson');
    // The hiring panel counts the entire crew. Only the first worker
    // has a body at the gate when the hiring command returns.
    if(team.actors.length!==1)throw Error('Incorrect arrival roster '+team.actors.length);
    hired=team.workers;
    await hud.settleActors();
    if(window.captureGround) await window.captureGround('work-'+lang);
    const started=performance.now();
    const {reply:working}=await interact(undefined,false);
    const waitFor=async (condition, name)=>{
      const end=performance.now()+8000;
      while (!condition()) {
        if (clockError) throw clockError;
        if (performance.now()>end) throw Error(name+' timed out '+JSON.stringify({
          advances,elapsed:latest?.elapsed,pauses:latest?.pauses??working.pauses,
          guide:latest?.tutorial?.presentation?.id??working.tutorial?.presentation?.id}));
        await new Promise(resolve=>setTimeout(resolve,16));
      }
    };
    await waitFor(()=>advances>=3,'clock start');
    await repaint();
    await window.tutorialKeys(button(11));
    await waitFor(()=>playback.paused && !playback.busy,'pause');
    const before=latest.elapsed, count=advances;
    if(before-working.elapsed>(performance.now()-started)/1000+.01)
      throw Error('Tutorial time counted toward simulation');
    await window.tutorialKeys(['x']);
    if(playback.speed!==2) throw Error('Expected double speed');
    await window.tutorialKeys(button(12));
    if(playback.speed!==5) throw Error('Expected 5x speed');
    await repaint();
    if(window.captureGround) await window.captureGround('player-'+lang);
    await new Promise(resolve=>setTimeout(resolve,120));
    if(count!==advances || latest.elapsed!==before) throw Error('Paused campaign advanced');
    await window.tutorialKeys(['p']);
    await waitFor(()=>latest.elapsed>=before+1,'resume');
    await window.tutorialKeys(['p']);
    await waitFor(()=>playback.paused && !playback.busy,'final pause');
    if(latest.workers!==4 || latest.placed?.plants?.length!==1 || latest.elapsed<=team.elapsed)
      throw Error('Work did not start '+latest.elapsed+' '+latest.note);
    await window.tutorialKeys(['x']);
    if(playback.speed!==1) throw Error('Expected regular speed');
    const click=async (x,y)=>{await window.tutorialKeys({x,y});await repaint();};
    const press=async id=>{const {x,y}=button(id);await click(x,y);};
    const expectPanel=(open,name)=>{
      if(hud.panelOpen()!==open) throw Error('Wrong panel state: '+name);
    };
    const keys=async (...names)=>{await window.tutorialKeys(names);await repaint();};
    const beforeFocus=session.count;
    await keys('c','Shift+Tab');
    expectPanel(true,'keyboard focus');
    if(window.captureGround && !en) await window.captureGround('keyboard-'+lang);
    await keys('Space');
    expectPanel(false,'keyboard close');
    await keys('Escape','Tab','Enter');
    expectPanel(true,'keyboard information');
    button(81);
    await keys('Tab','Enter');
    expectPanel(false,'keyboard close information');
    await press(17);
    await keys('Enter');
    expectPanel(false,'keyboard cancel exit');
    if(returned || session.count!==beforeFocus || !playback.paused)
      throw Error('Keyboard navigation modified the campaign');
    for(const [id,label] of [[17,'back'],[13,'build'],[14,'grow'],[21,'powers']]) {
      await press(id);
      expectPanel(true,label);
      if(window.captureGround && !en && id===21) await window.captureGround('powers-'+lang);
      await window.tutorialKeys(['Escape']);
      await repaint();
      expectPanel(false,label+' cancel');
    }
    if(en) {
      // Click a confirmed plant with the free camera used for sowing. No
      // synthetic IDs are passed to the spell or construction commands.
      const card=press;
      const target=latest.defense.crops[0];
      if(!target?.[4] || !latest.defense.enabled[1])throw Error('Missing growth target');
      const elapsed=latest.elapsed;
      await press(21);
      await card(111);
      expectPanel(false,'growth selected');
      if(hud.guideHit(655,520)!==6)throw Error('Missing spell targeting');
      const actions=session.count;
      await click(330,330);
      if(session.count!==actions)throw Error('Empty ground consumed a targeted spell');
      await click(655,520);
      await waitFor(()=>!playback.busy,'growth');
      if(session.count!==actions+1 || latest.note || !latest.defense.effects.some(e=>
          e[0]==='growth' && Math.hypot(e[1]-target[1],e[2]-target[2])<.001))
        throw Error('Growth miss '+JSON.stringify({target,note:latest.note,count:session.count-actions}));
      if(window.captureGround)await window.captureGround('growth-en');
      await press(14);
      await card(40);
      expectPanel(false,'plant selected');
      const planted=session.count;
      await click(520,510);
      await waitFor(()=>!playback.busy,'new plant');
      if(session.count!==planted+1 || latest.note || latest.placed.plants.length!==2)
        throw Error('Plant miss '+JSON.stringify([latest.note,latest.placed.plants.length]));
      const wallMode=async()=>{
        await press(13);
        await card(101);
        await card(120);
        expectPanel(false,'wall selected');
      };
      const beforeWall=session.count, balance=latest.money;
      await wallMode();
      await click(350,525);
      await window.tutorialKeys(['Escape']);
      await repaint();
      await wallMode();
      await click(890,590);
      if(session.count!==beforeWall)throw Error('Wall started without an endpoint');
      await click(1080,575);
      await waitFor(()=>!playback.busy,'wall');
      const walls=latest.placed.structures.filter(s=>s.kind==='wall');
      if(session.count!==beforeWall+1 || latest.note || !walls.length ||
         balance-latest.money!==walls.length*latest.defense.cost[0])
        throw Error('Wall miss '+JSON.stringify([latest.note,walls.length,balance,latest.money]));
      for (const id of ['spirit_power_activate','ui_buy','build_place'])
        await waitFor(()=>window.playedEffects.includes(id),'Web Audio '+id+': '+window.playedEffects);
      await hud.settlePlacement();
      if(window.captureGround)await window.captureGround('wall-en');
      if(latest.elapsed!==elapsed || !playback.paused) throw Error('Action changed pause');
    }
    if(returned) throw Error('Cancellation left the session');
    if(latest.energy!==0 || latest.defense.canBless)
      throw Error('Expected the locked awakening meter');
    await press(23);
    expectPanel(false,'locked awakening');
    await check(latest,390,844,en);
    if(window.captureGround && !en) await window.captureGround('portrait-'+lang);
    if(hud.guideHit(340,365)!==13 || hud.guideHit(340,475)!==14)
      throw Error('Misplaced portrait actions');
    await check(latest,1280,720,en);
    await press(10);
    expectPanel(true,'menu');
    await press(16);
    expectPanel(true,'information');
    await press(81);
    expectPanel(false,'information closed');
    await press(10);
    await press(18);
    await waitFor(()=>!!saved,'menu save '+latest.note);
    if(!latest.save || !JSON.parse(latest.save).workerNativeAuthorityCheckpoint || saved.day!==latest.day)
      throw Error('Invalid menu save');
    const slots=await store.list();
    if(slots.length!==1 || slots[0].id!==saved.id || slots[0].nights!==latest.nights ||
        slots[0].money!==latest.money ||
        await store.load(saved.id)!==latest.save)throw Error('Slot bytes or summary changed');
    // A competing insert must leave the first checkpoint intact in both stores.
    let collision;
    try{await store.save(latest.save+' ');}catch(error){collision=error.name;}
    if(collision!=='ConstraintError'||await store.load(saved.id)!==latest.save||(await store.list()).length!==1)
      throw Error('Expected immutable checkpoint '+collision);
    if(window.captureGround)await window.captureGround('saved-'+lang);
    if(!en)await store.erase(saved);
    await waitFor(()=>!playback.busy,'saved');
    await press(17);
    await press(83);
    if(!returned || playback.active) throw Error('Exit confirmation missing');
  }
  playback.close();
  const draws=await window.presentation.finish();
  return {copy:en?saved.id:null,lang,draws,seq:session.count,advances,elapsed:latest.elapsed,loaded,voice,centerVoice,progress,hired,first:first.tutorial.presentation.text,second:second.tutorial.presentation.id};
  } finally {
    session?.close();
    store.close();
  }
}
async function resumeSaved(slotId) {
  const {campaignStore}=await import('./campaign-store.mjs');
  const store=campaignStore();
  const slots=await store.list();
  if(slots.length!==1 || slots[0].id!==slotId)throw Error('Missing slot after reload');
  if(!Number.isInteger(slots[0].money))throw Error('Missing saved balance '+slots[0].money);
  const menu=window.openSlots({store,english:true});
  await menu.ready;
  const draw=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await draw();
  await window.captureGround('slots-en');
  await window.tutorialKeys({x:989,y:344});
  await draw();
  await window.captureGround('delete-en');
  await window.tutorialKeys(['Escape']);
  if((await store.list()).length!==1)throw Error('Cancellation deleted the slot');
  menu.resize(390,844);
  await draw();
  await window.captureGround('slots-narrow-en');
  menu.resize(1280,720);
  await draw();
  await window.tutorialKeys({x:575,y:345});
  const selected=await Promise.race([menu.selection,new Promise((_,reject)=>
    setTimeout(()=>reject(Error('Load slot timed out')),4000))]);
  if(selected!==slotId)throw Error('Incorrect slot selection');
  let latest, advances=0, failure;
  const {hud}=window.presentation;
  const session=window.openCampaign({
    store,slotId:selected,english:true,width:1280,height:720,
    back(){throw Error('Unexpected back');},onError:e=>{failure=e;},
    onState(state,command){latest=state;if(command.action==='advance') ++advances;}
  });
  try {
    const first=await session.ready;
    if(!first.actors.length || first.actors.some((a,i)=>first.actors.slice(0,i).some(b=>
        a[0]===b[0] || Math.hypot(a[3]-b[3],a[4]-b[4])<.56-1e-6)))
      throw Error('Missing or overlapping farm arrivals on restore');
    if(first.hiring || first.workers!==4 || first.placed.plants.length!==2 ||
        !first.placed.structures.some(s=>s.kind==='wall') ||
        !first.defense.effects.some(e=>e[0]==='growth') || hud.guideVisible())
      throw Error('Incomplete restoration '+JSON.stringify([first.hiring,first.workers,first.placed.plants.length,first.defense.effects]));
    const until=performance.now()+8000;
    while(advances<3){
      if(failure) throw failure;
      if(performance.now()>until)throw Error('Stalled after restore');
      await new Promise(resolve=>setTimeout(resolve,16));
    }
    await window.tutorialKeys(['p']);
    if(latest.elapsed<=first.elapsed || !session.playback.paused)throw Error('Restored clock');
    session.resize(390,844);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(hud.guideHit(340,365)!==13)throw Error('Restored portrait controls');
    session.close();
    const draws=await window.presentation.finish();
    return {advances,elapsed:latest.elapsed,draws};
  }finally{session.close();store.close();}
}
async function eraseSaved(id) {
  const {campaignStore}=await import('./campaign-store.mjs');
  const store=campaignStore();
  const original=await store.load(id);
  const menu=window.openSlots({store,english:false});
  try {
    await menu.ready;
    await window.tutorialKeys({x:989,y:344});
    await new Promise(resolve=>setTimeout(resolve,450));
    await window.tutorialKeys({x:810,y:588});
    const until=performance.now()+4000;
    while((await store.list()).length){
      if(performance.now()>until)throw Error('Erased summary still visible');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    let missing=false;
    try{await store.load(id);}catch(e){missing=e.message==='Campaign slot not found';}
    if(!missing)throw Error('Erased snapshot still visible');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await window.captureGround('empty-es');
    await window.importSlot(original);
    const deadline=performance.now()+4000;
    while(!(await store.list()).length){
      if(performance.now()>deadline)throw Error('Imported summary missing');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    if(await store.load(id)!==original)throw Error('Imported snapshot changed');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await window.captureGround('slots-es');
    await window.tutorialKeys(['Escape']);
    const result=await Promise.race([menu.selection,new Promise((_,reject)=>
      setTimeout(()=>reject(Error('Exit timed out')),4000))]);
    if(result!==null)throw Error('Back selected a slot');
    await store.erase((await store.list()).find(row=>row.id===id));
    await window.presentation.finish();
  }finally{menu.close();store.close();}
}
async function resumeAwakening({slotId,row,day,target,elapsed}){
  const {campaignStore}=await import('./campaign-store.mjs');
  const store=campaignStore();
  let session;
  try{
    session=window.openCampaign({store,slotId,width:1280,height:720,
      back(){throw Error('Unexpected back');},onError:e=>{throw e;}});
    const first=await session.ready;
    if(first.day!==day || first.elapsed!==elapsed || first.energy!==0 || first.defense.canBless ||
       !first.defense.effects.some(e=>e[0]==='blessing' && Math.hypot(e[1]-target[1],e[2]-target[2])<.001))
      throw Error('Blessing lost after reload');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(!window.presentation.hud.defenseVertices())throw Error('Missing restored blessing geometry');
    session.close();
    return {day,target:target[0],draws:await window.presentation.finish()};
  }finally{
    session?.close();
    await store.erase(row);
    store.close();
  }
}
// Restore an actual night under a new storage key. Only clicks may select spells or targets.
async function nightControls(earned) {
  const {campaignStore}=await import('./campaign-store.mjs');
  const store=campaignStore(), {hud}=window.presentation;
  const {musicEnabled,scoreEnabled} = await import('./event-catalog.mjs');
  const snapshot=earned ?? await (await fetch('/raid-motion.json')).json();
  snapshot.slotId=crypto.randomUUID();
  const slot=await store.save(JSON.stringify(snapshot));
  let failure, latest, last, session, saved, hired;
  const repaint=async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(failure)throw failure;
  };
  const wait=async (condition,timeout=8000)=>{
    const limit=performance.now()+timeout;
    do{
      await repaint();
      if(condition())return;
    }while(performance.now()<limit);
    throw Error('Night input timeout '+JSON.stringify([last,latest?.note]));
  };
  const click=async(x,y)=>{await window.tutorialKeys({x,y});await repaint();};
  const item=async id=>{
    for(let y=15;y<710;y+=16)for(let x=15;x<1270;x+=16){
      if(hud.guideHit(x,y)===id){await click(x,y);return;}
    }
    throw Error('Missing night control '+id+' '+JSON.stringify([latest.energy,latest.defense.enabled,latest.note]));
  };
  const aim=async(x,y)=>{
    await window.aimAt({x,y});
    await repaint();
  };
  try {
    session=window.openCampaign({
      store,slotId:slot.id,width:1280,height:720,onSaved:row=>{saved=row;},
      back(){throw Error('Unexpected back');},onError:e=>{failure=e;},
      onState(s,command){
        latest=s;last=command;
        if(command?.action==='hire')hired={state:s,crew:command.crew};
      }
    });
    const first=await session.ready;
    if(musicEnabled && (!first.music?.starting || first.music.facts.length || window.playedMusic.length))
      throw Error('Missing music baseline or historical replay');
    if(!earned && (!first.raid || !first.defense.enabled[3] || !first.defense.enabled[0]))
      throw Error('Expected attack and shield during a raid');
    await window.tutorialKeys(['p']);
    await wait(()=>session.playback.paused && !session.playback.busy);
    await hud.settleActors();
    await repaint();
    const before=session.count, elapsed=latest.elapsed;
    if(earned){
      const candidates=latest.defense.blessings, initialVertices=hud.defenseVertices();
      if(latest.energy!==100 || !latest.defense.canBless || !candidates.length)
        throw Error('Expected an earned awakening and an eligible target');
      if(window.captureGround) {
        for(const [w,h,label] of [[390,844,'bless-narrow'],[1680,720,'bless-wide'],[1280,720,'bless-ready']]) {
          session.resize(w,h);
          await repaint();
          let reachable=false;
          for(let y=8;y<h&&!reachable;y+=16) for(let x=8;x<w;x+=16)
            if(hud.guideHit(x,y)===23){reachable=true;break;}
          if(!reachable) throw Error('Missing awakening button '+label);
          await window.captureGround(label);
        }
      }
      // Find a visible target with the same ground picker as the player.
      await item(23);
      let point;
      for(let y=175;y<=600&&!point;y+=10)for(let x=240;x<=1040;x+=10){
        if(hud.guideHit(x,y)!==6)continue;
        const p=hud.groundPick(x,y,1280,720);
        if(p && candidates.some(row=>Math.hypot(row[1]-p.x,row[2]-p.z)<.32)){
          point={x,y};break;
        }
      }
      if(!point)throw Error('No visible blessing target');
      await aim(point.x,point.y);
      await click(point.x,point.y);
      if(!hud.panelOpen())throw Error('Missing blessing confirmation');
      if(window.captureGround)await window.captureGround('bless-confirm');
      await window.tutorialKeys(['Enter']);
      await repaint();
      if(hud.panelOpen() || session.count!==before || !latest.defense.canBless)
        throw Error('Default selection should cancel without spending');
      await item(23);
      await click(point.x,point.y);
      await item(131);
      await wait(()=>!session.playback.busy && session.count>before);
      const target=candidates.find(row=>row[0]===last?.targetId);
      if(last?.action!=='bless'||!target||latest.note||session.count!==before+1||
         latest.energy!==0 || latest.defense.canBless || latest.elapsed!==elapsed ||
         !latest.defense.effects.some(e=>e[0]==='blessing' && Math.hypot(e[1]-target[1],e[2]-target[2])<.001))
        throw Error('Unconfirmed blessing '+JSON.stringify([last,latest.note,latest.energy]));
      await item(23);
      if(hud.targeting()||session.count!==before+1)throw Error('Charge spent twice');
      const added=hud.defenseVertices()-initialVertices;
      if(added<=0)throw Error('Missing persistent blessing geometry at '+elapsed);
      if(window.captureGround)await window.captureGround('bless-spent');
      await item(10);
      await item(18);
      await wait(()=>!!saved);
      const checkpoint=JSON.parse(await store.load(saved.id));
      if(checkpoint.awakenings.progress!==0 || !checkpoint.workerNativeAuthorityCheckpoint ||
         ![...checkpoint.plants,...checkpoint.structures].some(v=>v.id===target[0] && v.blessing))
        throw Error('Missing blessing in checkpoint');
      session.close();
      const draws=await window.presentation.finish();
      // Keep just the new copy for the subsequent page reload.
      const copy={slotId:saved.id,row:saved,day:first.day,target:target.slice(0,3),elapsed,added,draws};
      saved=null;
      return copy;
    }
    const priorDraws=hud.submitted;
    await item(22);
    // Between two taps the camera must finish even with no worker ticks.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      await wait(()=>hud.submitted>=priorDraws+6);
    if(!session.playback.paused || latest.elapsed!==elapsed || session.count!==before)
      throw Error('Threat framing advanced the paused campaign');
    const focus=latest.defense.beasts.find(row=>row[4]);
    if(!focus)throw Error('No eligible threat');
    const canBless=latest.defense.canBless;
    await item(23);
    if(hud.targeting()!==!!(canBless && latest.defense.blessings.length))
      throw Error('Unexpected blessing availability');
    if(hud.targeting())await item(19);
    await item(21);
    await item(113);
    await aim(115,100);
    const base=hud.defenseVertices();
    await aim(640,345);
    const ring=hud.defenseVertices()-base;
    if(ring<=0 || session.count!==before)throw Error('Attack preview '+JSON.stringify([ring,base,focus]));
    if(window.captureGround)await window.captureGround('aim-attack');
    await click(640,345);
    await wait(()=>!session.playback.busy);
    if(session.count!==before+1 || last?.action!=='attack' || last.targetId!==focus[0] || last.attackView?.length!==8 ||
       !last.attackView.every(Number.isFinite) || !(last.attackView[6]>0 && last.attackView[7]>0) || latest.note)
      throw Error('Attack miss '+JSON.stringify([last,latest.note,focus]));
    await item(21);
    await item(110);
    await aim(640,360);
    const picked=hud.groundPick(640,360,1280,720);
    if(!picked || Math.hypot(picked.x-focus[1],picked.z-focus[2])>.25)
      throw Error('Threat focus '+JSON.stringify([picked,focus]));
    // The focused animal occupies this spot. A refused cast must leave the shield available.
    await click(640,360);
    await wait(()=>!session.playback.busy);
    if(session.count!==before+2 || last?.action!=='shield' || 'targetId' in last || !latest.note ||
       latest.defense.effects.some(e=>e[0]==='shield') || !latest.defense.enabled[0])
      throw Error('Overlapping shield '+JSON.stringify([last,latest.note]));
    await item(21);
    await item(110);
    // The projected crop moves with the home orbit and the viewport.
    // Keep the overlap rejection above, then target a visible crop with
    // clearance for the shield using only the ordinary ground picker.
    let cursor;
    for(let y=180;y<=570&&!cursor;y+=8)for(let x=265;x<=1015;x+=8){
      if(hud.guideHit(x,y)!==6)continue;
      const p=hud.groundPick(x,y,1280,720);
      if(!p||latest.defense.beasts.some(b=>Math.hypot(b[1]-p.x,b[2]-p.z)<2.1+b[3]))continue;
      if(latest.defense.crops.some(c=>Math.hypot(c[1]-p.x,c[2]-p.z)<.32)){
        cursor={x,y};break;
      }
    }
    if(!cursor)throw Error('Missing visible crop clear of beasts');
    await aim(cursor.x,cursor.y);
    const crop=hud.groundPick(cursor.x,cursor.y,1280,720);
    if(!crop || !latest.defense.crops.some(p=>Math.hypot(p[1]-crop.x,p[2]-crop.z)<.32))
      throw Error('Expected crop under cursor '+JSON.stringify(crop));
    if(window.captureGround)await window.captureGround('aim-shield');
    await click(cursor.x,cursor.y);
    await wait(()=>!session.playback.busy);
    if(session.count!==before+3 || last?.action!=='shield' || 'targetId' in last || latest.note ||
       !latest.defense.effects.some(e=>e[0]==='shield'&&Math.hypot(e[1]-crop.x,e[2]-crop.z)<.01))
      throw Error('Shield miss '+JSON.stringify([last,latest.note,latest.defense.effects]));
    if(!session.playback.paused || latest.elapsed!==elapsed || hud.targeting())
      throw Error('Night command changed pause or kept the tool');
    // Continue the same night via the live clock. The hiring modal owns input at dawn.
    await window.tutorialKeys(['x','x','p']);
    if(session.playback.speed!==5 || session.playback.paused)throw Error('Night speed');
    await wait(()=>latest.hiring || latest.result!==null,90000);
    const dawn=latest, pendingCount=session.count;
    if(!dawn.hiring || dawn.day!==first.day+1 || dawn.nights!==first.nights+1 ||
       dawn.tutorial?.presentation || dawn.tutorial?.hiringNarration || session.playback.active)
      throw Error('Daybreak without ordinary hiring '+JSON.stringify([dawn.day,dawn.pauses,dawn.result]));
    if(musicEnabled) {
      if(!dawn.music?.facts.some(row=>row[0]==='Dawn'))throw Error('Missing dawn event');
      const bank=first.day%2?'A':'B';
      await wait(()=>window.playedMusic.some(id=>id.startsWith(bank+'/WG_08_') || id===bank+'/WG_12_memoria'));
      if (scoreEnabled) {
        const times = new Map();
        for (const [at] of window.playedScore) times.set(at, (times.get(at)||0)+1);
        if (times.size < 2 || [...times.values()].some(n=>n!==8) ||
            !window.scoreRanges.some(([id])=>id === 'b') ||
            !window.scoreRanges.every(([,status,range])=>status===206 && range))
          throw Error('Score did not stream in sync '+JSON.stringify([...times]));
      }
    }
    if(window.captureGround)await window.captureGround('daily-hire');
    await item(73);
    await item(84);
    if(!hud.hireLeaving())throw Error('Missing exit confirmation');
    if(window.captureGround)await window.captureGround('daily-exit');
    await window.tutorialKeys(['4','p','x','Enter']);
    await repaint();
    if(hud.hireLeaving() || session.count!==pendingCount || session.playback.active ||
       latest.elapsed!==dawn.elapsed || session.playback.speed!==5)
      throw Error('Hiring confirmation leaked input');
    await item(80);
    await wait(()=>hired);
    if(hired.state.note || hired.state.hiring || hired.crew.join(',')!=='0,0,0,1' ||
       hired.state.workers!==1 || Math.abs(dawn.money-hired.state.money-dawn.wages[1])>1e-6)
      throw Error('Unexpected team '+JSON.stringify([hired.crew,hired.state.workers,hired.state.note,
        dawn.money,hired.state.money,dawn.wages]));
    await wait(()=>latest.elapsed>dawn.elapsed && latest.actors.length);
    if (scoreEnabled) await wait(()=>window.scoreRanges.some(([id])=>id === 'a'));
    await window.tutorialKeys(['p']);
    await wait(()=>session.playback.paused && !session.playback.busy);
    await hud.settleActors();
    await repaint();
    if(window.captureGround)await window.captureGround('daily-work');
    session.close();
    const draws=await window.presentation.finish();
    return {music:window.playedMusic,score:[window.scoreRanges.length,window.playedScore.length],day:first.day,target:focus[0],ring,canBless,draws,dawn:dawn.day,
            crew:hired.crew,wage:dawn.money-hired.state.money,resumed:latest.elapsed-dawn.elapsed};
  }finally{
    session?.close();
    if(saved)await store.erase(saved);
    await store.erase(slot);
    store.close();
  }
}
async function night() {
  const {hud, check} = window.presentation;
  const snapshot = await (await fetch('/raid-motion.json')).text();
  const {campaignChannel}=await import('./campaign-channel.mjs');
  const open=(initialTerrain=false)=>campaignChannel({initialTerrain});
  let worker=open(true),ground;
  let seq=0,requestId=0,bytes=0,session,lastBinary;
  async function send(command) {
    const id=++seq;
    const {state:r,binary,ground:tiles,closed}=await worker.send(command);
    if(closed)return;
    if(tiles)ground=tiles;
    bytes+=binary.byteLength;
    if (r.error) throw Error(r.error);
    session ??= r.impactOwners.session;
    if (!session || session !== r.impactOwners.session || r.impactOwners.seq !== id)
      throw Error('session mismatch');
    if (command.action === 'advance' &&
        (r.advanceUnconfirmed || r.advanceAck?.requestId !== requestId ||
         !(r.advanceAck.inputSecondsConsumed > 0 && r.advanceAck.inputSecondsConsumed <= command.seconds)))
      throw Error('advance receipt');
    // The test caller drives commands independently, even during recovery.
    lastBinary = binary.byteLength ? binary : undefined;
    hud.publish(r, 1280, 720, false, lastBinary);
    return r;
  }
  try {
    const start = await send({action: 'start', snapshot});
    const angle = .5, pitch = .27;
    hud.view(-Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch));
    const daytime = {...start, time: 120};
    const skyOnly = await check(daytime, 1280, 720);
    const chunks = ground.tiles.length / 9606, terrainBytes = ground.tiles.byteLength,
          waterBytes = ground.waterData.byteLength;
    if (ground.masks.byteLength !== chunks * 35 * 35 * 4 || !ground.masks.some(v => v !== 0))
      throw Error('Missing ground material masks');
    let nearWater = null;
    for (let i = 0; i < ground.waterData.length;) {
      const offset = ground.waterData[i++] * 9606, n = ground.waterData[i++];
      for (let j = 0; j < n; j += 3) {
        const x = ground.waterData[i + j] + ground.tiles[offset] * 48 - ground.x,
              z = ground.waterData[i + j + 2] + ground.tiles[offset + 1] * 48 - ground.z;
        const distance = Math.hypot(x, z);
        if (distance > 5 && (!nearWater || distance < nearWater.distance)) nearWater = {x, z, distance};
      }
      i += n + 97 * 97;
    }
    // Count terrain, then static object commands and a redraw with the same bundles.
    const selection = {indirect: 0, moving: 0, dispatches: 0, bundles: 0};
    const restore = [];
    function track(proto, name, key) {
      const original = proto[name];
      proto[name] = function(...args) {
        ++selection[key];
        return original.apply(this, args);
      };
      restore.push(() => { proto[name] = original; });
    }
    const objects = ground.props.length / 7;
    let sunlit, landscape, objectSelection;
    try {
      track(GPURenderBundleEncoder.prototype, 'drawIndexedIndirect', 'indirect');
      // Measure the actual indirect and compact-ID buffers used by moving
      // cover. Static geometry is encoded in bundles, not in this pass.
      let ids = 0;
      const pass = GPURenderPassEncoder.prototype;
      // Before actors arrive, each resident page draws its disks once.
      // Slot zero uses only camera IDs, leaving the solar half untouched.
      const pages = new Set();
      let residentIds, contactRows = 0, contactDraws = 0;
      const draw = pass.draw;
      pass.draw = function(n, count = 1, first = 0, base = 0) {
        if (n === 6 && residentIds) {
          if (first || base || !count || count * 4 > residentIds.size / 2 || pages.has(residentIds))
            throw Error('Invalid or repeated resident contact draw');
          pages.add(residentIds);
          contactRows += count;
          ++contactDraws;
        }
        return draw.apply(this, arguments);
      };
      restore.push(() => { pass.draw = draw; });
      const vertex = pass.setVertexBuffer, indirect = pass.drawIndexedIndirect;
      pass.setVertexBuffer = function(slot, buffer, offset = 0, size) {
        if (slot === 0)
          residentIds = buffer && (buffer.usage & GPUBufferUsage.VERTEX) && offset > 0 &&
            offset === size && offset * 2 === buffer.size ? buffer : null;
        if (slot === 1 && buffer) {
          if (offset + (size ?? buffer.size - offset) > buffer.size) throw Error('Cover ID overflow');
          ids = buffer.size;
        }
        return vertex.apply(this, arguments);
      };
      pass.drawIndexedIndirect = function(buffer, offset) {
        if (!ids || offset % 20 || offset + 20 > buffer.size) throw Error('Cover command overflow');
        ++selection.moving;
        selection.coverBytes = ids + buffer.size;
        return indirect.apply(this, arguments);
      };
      restore.push(() => { pass.setVertexBuffer = vertex; pass.drawIndexedIndirect = indirect; });
      track(GPUComputePassEncoder.prototype, 'dispatchWorkgroups', 'dispatches');
      track(GPURenderPassEncoder.prototype, 'executeBundles', 'bundles');
      // Only terrain is loaded here. Its resident bundle must outlive a turn
      // while unused indirect commands are cleared on the same encoder.
      const tails = [], oldClear = GPUCommandEncoder.prototype.clearBuffer;
      GPUCommandEncoder.prototype.clearBuffer = function(buffer, start = 0, bytes = buffer.size - start) {
        if (buffer.usage & GPUBufferUsage.INDIRECT) {
          if (start % 20 || bytes % 20 || start + bytes !== buffer.size)
            throw Error('Misaligned terrain tail');
          tails.push(start / 20);
        }
        return oldClear.apply(this, arguments);
      };
      restore.push(() => { GPUCommandEncoder.prototype.clearBuffer = oldClear; });
      if (!await hud.loadTerrain(ground)) throw Error('Terrain cancelled');
      sunlit = await check(daytime, 1280, 720);
      if (selection.indirect < chunks || !selection.dispatches || !selection.bundles)
        throw Error('Missing GPU terrain selection ' + JSON.stringify(selection));
      if (skyOnly.patch === sunlit.patch) throw Error('Terrain missing below horizon');
      if (window.captureGround) await window.captureGround('day');
      const draws = selection.indirect;
      const active = () => tails.at(-1) ?? draws;
      const forward = active();
      tails.length = 0;
      hud.view(Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), Math.cos(angle) * Math.cos(pitch));
      const turned = await check(daytime, 1280, 720);
      const backward = active();
      tails.length = 0;
      hud.view(-Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch));
      const returned = await check(daytime, 1280, 720);
      if (selection.indirect !== draws || !forward || !backward || Math.min(forward, backward) >= draws ||
          active() !== forward || turned.lower === sunlit.lower || returned.lower !== sunlit.lower)
        throw Error('Terrain camera round trip ' + JSON.stringify({draws, forward, backward,
          returned: active(), indirect: selection.indirect, pixels: [sunlit.lower, turned.lower, returned.lower]}));
      selection.terrainDraws = [draws, forward, backward];
      GPUCommandEncoder.prototype.clearBuffer = oldClear;
      const terrain = {...selection};
      if (!await hud.loadProps(ground)) throw Error('Objects cancelled');
      pages.clear();
      residentIds = null;
      contactRows = contactDraws = 0;
      landscape = await check(daytime, 1280, 720);
      if (objects && (!contactRows || contactRows > objects))
        throw Error('Static prop contacts ' + JSON.stringify({contactRows, contactDraws, objects}));
      objectSelection = {contactRows, contactDraws, indirect: selection.indirect - terrain.indirect,
                         coverBytes: selection.coverBytes,
                         moving: selection.moving - terrain.moving,
                         dispatches: selection.dispatches - terrain.dispatches,
                         bundles: selection.bundles - terrain.bundles};
      if (objects && (!objectSelection.indirect || objectSelection.dispatches < 2 || objectSelection.bundles < 2))
        throw Error('Missing object selection ' + JSON.stringify(objectSelection));
      if (!objectSelection.moving) throw Error('Missing cover selection');
      const firstPass = {...selection};
      const firstPages = new Set(pages);
      const upload = GPUQueue.prototype.writeBuffer;
      GPUQueue.prototype.writeBuffer = function(buffer) {
        if (firstPages.has(buffer)) throw Error('Stationary camera rewrote contact IDs');
        return upload.apply(this, arguments);
      };
      restore.push(() => { GPUQueue.prototype.writeBuffer = upload; });
      pages.clear();
      residentIds = null;
      contactRows = contactDraws = 0;
      await check(daytime, 1280, 720);
      if (contactRows !== objectSelection.contactRows || contactDraws !== objectSelection.contactDraws ||
          [...pages].some(buffer => !firstPages.has(buffer)))
        throw Error('Unstable resident contacts');
      if (selection.moving - firstPass.moving !== objectSelection.moving ||
          selection.indirect !== firstPass.indirect ||
          selection.dispatches - firstPass.dispatches !== objectSelection.dispatches ||
          selection.bundles - firstPass.bundles !== objectSelection.bundles)
        throw Error('Object bundle not reused');
    } finally {
      for (const reset of restore) reset();
    }
    if (objects && landscape.lower === sunlit.lower && landscape.patch === sunlit.patch)
      throw Error('No visible instances in validation view');
    if (window.captureGround) await window.captureGround('objects');
    // One run starts with village meshes only, then admits the campaign's
    // structures after both the surface and its shadow pass are already live.
    const defer = !window.captureGround;
    const initial = defer ? {...daytime, placed: {structures: [], plants: []}} : daytime;
    const placement = await hud.loadPlacement(ground, initial.placed);
    ground = null;
    if (!placement || !placement.count || !placement.pages) throw Error('No resident settlement');
    const village = await check(initial, 1280, 720);
    if (village.lower === landscape.lower) throw Error('No visible settlement');
    if (window.captureGround) await window.captureGround('village');
    hud.lightScene();
    const shadows = await check(initial, 1280, 720);
    if (shadows.lower === village.lower) throw Error('Sun pass did not change receiver pixels');
    if (window.captureGround) await window.captureGround('sun');
    async function show(state) {
      hud.publish(state, 1280, 720);
      await hud.settlePlacement();
      const pixels = await check(state, 1280, 720);
      return {...hud.placementStats(), lower: pixels.lower};
    }
    const before = await show(daytime);
    if (defer && (before.pages <= placement.pages || before.count <= placement.count ||
                  before.suns !== 2 || before.lower === shadows.lower))
      throw Error('New structures not admitted after first sun pass');
    // Placements use the same indirect bundles as fixed props. Their contact
    // IDs still occupy the second half of a separate light/camera buffer.
    const writes = new Set(), disks = new Set(), bundles = new Set();
    const pass = GPURenderPassEncoder.prototype, compute = GPUComputePassEncoder.prototype;
    const bind = pass.setVertexBuffer, write = GPUQueue.prototype.writeBuffer;
    const execute = pass.executeBundles, dispatch = compute.dispatchWorkgroups;
    let again, dispatches = 0, repeated = false, stable;
    try {
      pass.setVertexBuffer = function(slot, buffer, offset, size) {
        if (slot === 0 && offset && offset === size && buffer.size === 2 * size) disks.add(buffer);
        return bind.apply(this, arguments);
      };
      pass.executeBundles = function(list) {
        for (const bundle of list) {
          if (repeated && !stable.has(bundle)) throw Error('Rebuilt a stationary placement bundle');
          bundles.add(bundle);
        }
        return execute.apply(this, arguments);
      };
      compute.dispatchWorkgroups = function() {
        ++dispatches;
        return dispatch.apply(this, arguments);
      };
      GPUQueue.prototype.writeBuffer = function(buffer) {
        writes.add(buffer);
        return write.apply(this, arguments);
      };
      for (let frame = 0; frame < 2; ++frame) {
        again = await show(daytime);
        if (!disks.size || [...disks].some(buffer => writes.has(buffer)) ||
            // The baseline frame already executes the terrain bundle.
            bundles.size !== objectSelection.bundles + before.pages ||
            dispatches < objectSelection.dispatches + before.pages ||
            (repeated && bundles.size !== stable.size) ||
            again.uploads !== before.uploads || again.suns !== before.suns)
          throw Error('Unstable placement selection ' + JSON.stringify({
            disks: disks.size, bundles: bundles.size, dispatches, pages: before.pages, objectSelection
          }));
        objectSelection.placedBundles = bundles.size - objectSelection.bundles;
        objectSelection.placedDispatches = dispatches - objectSelection.dispatches;
        stable = new Set(bundles);
        repeated = true;
        disks.clear();
        bundles.clear();
        dispatches = 0;
      }
    } finally {
      pass.setVertexBuffer = bind;
      pass.executeBundles = execute;
      compute.dispatchWorkgroups = dispatch;
      GPUQueue.prototype.writeBuffer = write;
    }
    let animated = 0;
    if (nearWater) {
      const {x, z, distance} = nearWater;
      hud.view(x / distance, -.27, z / distance);
      const a = await check(daytime, 1280, 720);
      if (window.captureGround) await window.captureGround('water');
      const b = await check({...daytime, time: 123}, 1280, 720);
      if (window.captureGround) await window.captureGround('water3');
      animated = Number(a.lower !== b.lower);
      hud.view(-Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch));
    }
    const initialPixels = await check(start, 1280, 720);
    if (initialPixels.patch === landscape.patch) throw Error('Static ground lighting');
    if (window.captureGround) await window.captureGround('raid');
    // Compare the same camera and light with and without the confirmed actors.
    // These controls never submit state back to the worker.
    hud.startActors();
    async function subject(state, label) {
      hud.publish(state,1280,720);
      const loaded=await hud.settleActors();
      await hud.settlePlacement();
      hud.frameSubject(true);
      const daylight={...state,time:120};
      const empty = {...daylight, actors:[]};
      if (daylight.placed?.crates) empty.placed = {...daylight.placed, crates:[]};
      const off=await check(empty,1280,720);
      if(hud.actorDraws()!==0)throw Error('Retained actors after withdrawal');
      const on=await check(daylight,1280,720);
      const meshes=hud.actorDraws();
      if(!meshes || on.lower===off.lower)throw Error('Missing '+label+' on screen');
      if ((await hud.settleActors()).models !== loaded.models)
        throw Error('Reloaded '+label+' during one-frame withdrawal');
      if(window.captureGround)await window.captureGround(label);
      hud.frameSubject(false);
      return {...loaded,meshes,without:off.lower,with:on.lower};
    }
    const beast=await subject(start,'beast');
    const initialMotion = hud.motionStats();
    if (!initialMotion.sampled || !beast.motionBytes) throw Error('Missing native motion');
    // Only advance the monotonic model clock. Keep simulation time frozen.
    // The WGA must be requested again and the separate motion bank reused.
    hud.ageActors();
    for (let i=0; i<beast.models; ++i) await check({...start,actors:[]},1280,720);
    hud.publish(start,1280,720);
    const reloaded = await hud.settleActors();
    await check(start,1280,720);
    if (!beast.models || reloaded.models !== 2*beast.models || reloaded.motionBytes !== beast.motionBytes ||
        !hud.motionStats().sampled || hud.actorDraws() !== beast.meshes)
      throw Error('Animal retirement/reload ' + JSON.stringify({beast,reloaded}));
    // Exercise the display-only bridge on an already resident model, then
    // return to the unmodified raid. These rows never reach the worker.
    const subjectAnimal = start.actors.find(a => a.species && !a.magicImpact && !a.magicDown);
    if (!subjectAnimal) throw Error('Missing animal for the animation probe');
    const {id, species, x, z, heading} = subjectAnimal;
    const walking = {id, species, x, z, heading, status:'walking', motionPhase:.36};
    const attack = {...walking, status:'attacking', animation:'Weapon_Combo', attackId:'probe',
                    attackDuration:1, attackRemaining:1};
    const pose = async (delta, row) => {
      await check({...start, actors:[row], elapsed:start.elapsed+delta},1280,720);
      const stats = hud.motionStats();
      if (!stats.sampled) throw Error('Animation probe missing the sampled actor');
      return stats.linked;
    };
    await pose(.3, walking);
    if (!await pose(.34, attack) || await pose(.58,{...attack, attackRemaining:.76}))
      throw Error('Missing attack transition or retained it past contact');
    const withActors=await check(start,1280,720);
    if(window.captureGround){
      await window.captureGround('actors');
      hud.player(true,false,1);
      try {
        for(const [w,h,label] of [[1280,720,'hud-raid'],[1680,720,'hud-wide'],[390,844,'hud-portrait']]){
          await check(start,w,h);
          await window.captureGround(label);
        }
        // Same raid and camera under midday light for contrast checks.
        await check({...start,time:120},1280,720);
        await window.captureGround('hud-daylight');
      } finally {
        hud.player(false,false,1);
        await check(start,1280,720);
      }
    }
    const targetId = start.defense?.beasts?.find(v => v[3] > 0 && v[4])?.[0];
    if (!targetId || !start.defense.enabled[3]) throw Error('need active raid');
    let r = await send({action: 'attack', targetId}), seen = false, released = false;
    if (r.note) throw Error(r.note);
    // Only the verifier blocks for a comparison. The camera, lighting and
    // other actors stay fixed while we toggle the physical owner in the view.
    const impact = {};
    async function guardian(frame,binary) {
      const kind=frame.gesture?.kind;
      if(!kind)throw Error('Missing spell gesture');
      await check(frame,1280,720,false,binary);
      await hud.settleActors();
      hud.frameSubject(4);
      const off=await check({...frame,gesture:null},1280,720,false,binary);
      if(hud.beamVertices()||hud.guardianDraws())throw Error('Residual guardian');
      hud.vortex(false);
      const hands=await check(frame,1280,720,false,binary);
      hud.vortex(true);
      const on=await check(frame,1280,720,false,binary);
      const meshes=hud.guardianDraws(), beams=hud.beamVertices();
      if(!meshes||!beams||off.lower===hands.lower||hands.lower===on.lower)
        throw Error('Guardian '+JSON.stringify({kind,meshes,beams,age:frame.elapsed-frame.gesture.at,off,hands,on}));
      if(window.captureGround)await window.captureGround('guardian-'+kind);
      hud.frameSubject(5);
      hud.expression(false);
      const neutral=await check(frame,1280,720,false,binary);
      if(hud.facialTargets())throw Error('Residual face targets');
      if(window.captureGround)await window.captureGround('neutral-'+kind);
      hud.expression(true);
      const portrait=await check(frame,1280,720,false,binary);
      const targets=hud.facialTargets();
      if(window.captureGround)await window.captureGround('expression-'+kind);
      if(!targets || neutral.lower===portrait.lower)
        throw Error('Missing expression '+kind+' age='+(frame.elapsed-frame.gesture.at)+' targets='+targets);
      hud.frameSubject(false);
      const loaded = await hud.settleActors();
      hud.ageActors();
      // Withdrawn workers and animals may also be due on the first frame.
      // Give each installed slot one opportunity, without advancing gameplay.
      for (let i=0; i<loaded.models; ++i) {
        await check({...frame,gesture:null},1280,720,false,binary);
        if(hud.guardianDraws() || hud.facialTargets()) throw Error('Stale guardian after retirement');
      }
      await check(frame,1280,720,false,binary);
      const again = await hud.settleActors();
      await check(frame,1280,720,false,binary);
      if (again.models !== loaded.models+1 || !(again.faceBytes > loaded.faceBytes) ||
          hud.guardianDraws() !== meshes || hud.beamVertices() !== beams || hud.facialTargets() !== targets)
        throw Error('Guardian retirement/reload '+JSON.stringify({kind,loaded,again}));
      return {meshes,beams,vortex:true,targets};
    }
    async function compareSpell(label, frame, binary) {
      const empty = {...frame,gesture:null,village:undefined,defense:{...frame.defense,effects:[]}};
      await check(empty,1280,720,false,binary);
      if(hud.defenseVertices()) throw Error('Residual defense geometry');
      const kind=label==='pulse'?'attack':label;
      const effects=frame.defense.effects.filter(e=>e[0]!==kind);
      const off=await check({...frame,defense:{...frame.defense,effects}},1280,720,false,binary);
      const other=hud.defenseVertices();
      const on=await check(frame,1280,720,false,binary);
      const vertices=hud.defenseVertices()-other;
      if(vertices<=0 || on.lower===off.lower)throw Error('Missing effect '+label+' vertices='+vertices);
      if(window.captureGround)await window.captureGround(label);
      return vertices;
    }
    for (let i = 0; i < 100; i++) {
      r = await send({action: 'advance', requestId: ++requestId, seconds: .25});
      const owner = r.impactOwners.rows.find(a => a.id === targetId);
      if (owner) {
        seen = true;
        if (!['falling','rolling','recovering'].includes(owner.phase) || !lastBinary)
          throw Error('Unknown physical pose');
        if (impact[owner.phase]) continue;
        await hud.settleActors();
        if(!impact.guardianAttack)impact.guardianAttack=await guardian({...r,time:120},lastBinary);
        hud.frameSubject(2);
        const daylight = {...r,time:120};
        const ids = new Set(r.impactOwners.rows.map(a=>a.id));
        const none = {...daylight,actors:r.actors.filter(a=>!ids.has(Array.isArray(a)?a[0]:a.id)),
                      impactOwners:{...r.impactOwners,rows:[],exits:[]}};
        const off = await check(none,1280,720);
        if(hud.liveDraws())throw Error('Residual impact palette');
        const on = await check(daylight,1280,720,false,lastBinary);
        const live = hud.liveDraws();
        if (!live || on.lower===off.lower)throw Error('Invisible impact '+owner.phase);
        impact[owner.phase]={live,lower:on.lower,bytes:lastBinary.length};
        if(!impact.pulse && r.defense.effects.some(effect=>effect[0]==='attack'))
          impact.pulse=await compareSpell('pulse',daylight,lastBinary);
        if(window.captureGround)await window.captureGround(owner.phase);
        hud.frameSubject(false);
      } else if (seen) {
        // In the second raid, coalesce the one-shot exit with another
        // publication, as when RAF missed the recovery boundary.
        if (!window.captureGround && !r.impactOwners.rows.length && r.impactOwners.exits?.length)
          await check({...r, impactOwners:{...r.impactOwners, exits:[]}},1280,720);
        else
          await check(r,1280,720,false,lastBinary);
        if (!r.impactOwners.rows.length && hud.liveDraws())throw Error('Impact survived release');
        const returned = r.actors.some(a=>a.id===targetId);
        if (returned && !hud.actorDraws())throw Error('Missing actors after release');
        const motion = hud.motionStats();
        impact.released={returned,draws:hud.actorDraws(),motion};
        if (returned) {
          if (!motion.sampled || motion.starts<=initialMotion.starts || motion.blends<=initialMotion.blends || motion.failures)
            throw Error('Missing release blend '+JSON.stringify([motion,r.impactOwners]));
          // Centre the released subject without assuming its position in the herd.
          const focused={...r,time:120,actors:[r.actors.find(a=>a.id===targetId),
            ...r.actors.filter(a=>a.id!==targetId)]};
          await check(focused,1280,720,false,lastBinary);
          hud.frameSubject(true);
          await check(focused,1280,720,false,lastBinary);
          if(window.captureGround)await window.captureGround('blend');
          hud.frameSubject(false);
          for (const seconds of [.05,.26]) {
            r = await send({action:'advance',requestId:++requestId,seconds});
            await check(r,1280,720,false,lastBinary);
          }
          const end=hud.motionStats();
          if (end.failures || end.ends<=motion.ends || end.starts!==motion.starts)
            throw Error('Blend not completed '+JSON.stringify(end));
          impact.released.end=end;
        }
        released = true;
        break;
      }
    }
    if (!released || !bytes || !impact.falling || !impact.recovering) throw Error('impact incomplete '+JSON.stringify(impact));
    // Confirm the released animal can appear from the ordinary clip with
    // neither the physical palette nor the other actors masking a failure.
    if (impact.released.returned) {
      const current = r.actors.find(a=>a.id===targetId);
      const solo = {...r,time:120,actors:[current],impactOwners:{...r.impactOwners,rows:[],exits:[]}};
      hud.publish(solo,1280,720);
      await hud.settleActors();
      hud.frameSubject(true);
      const off = await check({...solo,actors:[]},1280,720);
      const on = await check(solo,1280,720);
      if(hud.liveDraws() || !hud.actorDraws() || off.lower===on.lower)throw Error('Missing released clip');
      impact.released.visible = true;
      if(window.captureGround)await window.captureGround('released');
      hud.frameSubject(false);
    }
    const saved = await send({action: 'save'});
    if (!saved.save || saved.elapsed !== r.elapsed) throw Error('invalid checkpoint');
    async function finish(r, keepOpen=false) {
      for (let i = 0; i < 1200 && !r.hiring; i++) {
        if (r.result || r.pauses.length) throw Error('unexpected end');
        const prev = r.elapsed;
        r = await send({action: 'advance', requestId: ++requestId, seconds: 1});
        if (r.elapsed <= prev) throw Error('clock stalled');
      }
      if (!r.hiring || r.raid || r.nights !== start.nights + 1 || r.day !== start.day + 1)
        throw Error('no dawn');
      if(!keepOpen)await send({action: 'close'});
      return r;
    }
    const original = await finish(r), commands = seq;
    await hud.settlePlacement();
    const dawn = hud.placementStats();
    const finalPixels = await check(original, 1280, 720);
    if (initialPixels.hash === finalPixels.hash) throw Error('HUD did not follow campaign');
    worker.terminate();
    worker = open();
    const previous = session;
    seq = requestId = 0;
    session = undefined;
    const restored = await send({action: 'start', snapshot: saved.save});
    const restoredPixels = await check(restored, 390, 844, true, lastBinary);
    if (previous === session) throw Error('reused session');
    for (const key of ['day', 'nights', 'time', 'elapsed', 'money', 'energy', 'raid'])
      if (JSON.stringify(restored[key]) !== JSON.stringify(saved[key])) throw Error('restore ' + key);
    const resumed = await finish(restored,true);
    await hud.settlePlacement();
    const replay = await check(resumed, 1280, 720);
    if (replay.hash !== finalPixels.hash) throw Error('Different HUD after resume');
    // View-only removal and restoration. Do not edit the worker or save.
    const base = await show(daytime);
    // Inspect the actual resident WorldInstance upload for a crop in the replay.
    // Preview takes one slot, so the final wave must disappear and return even
    // though the placement itself never changes. Keep this out of the worker.
    async function checkCropPulse() {
      const plant = daytime.placed.plants.find(p => p.alive);
      if (!plant) throw Error('Missing crop for pulse test');
      const {x, z} = plant;
      const effects = Array(127).fill(['blessing', x, z, .1, .2, 1]);
      effects.push(['growth', x, z, .2, .755, 2]);
      const capped = {...daytime, defense: {...daytime.defense, effects}};
      const tags = [];
      try {
        GPUQueue.prototype.writeBuffer = function(buffer, offset, data, start = 0, count) {
          if (buffer.usage & GPUBufferUsage.STORAGE) {
            const stride = data.BYTES_PER_ELEMENT || 1;
            const bytes = count === undefined ? data.byteLength - start * stride : count * stride;
            if (bytes === 32) {
              const row = new Float32Array(data.buffer || data, (data.byteOffset || 0) + start * stride, 8);
              if (row[0] === Math.fround(x) && row[2] === Math.fround(z) && row[5] === Math.fround(.52))
                tags.push(row[7]);
            }
          }
          return write.apply(this, arguments);
        };
        hud.player(true, true, 1);
        await show(capped);
        hud.panelInput(21);
        hud.panelInput(110);
        hud.aim(640, 360);
        await show(capped);
        if (!hud.targeting()) throw Error('Missing shield preview');
        hud.player(false, false, 1);
        await show(capped);
        const cleared = await show(daytime);
        if (cleared.uploads !== base.uploads || cleared.suns !== base.suns || tags.length !== 4 ||
            tags[0] > -.99 || tags[1] !== 0 || tags[2] !== tags[0] || tags[3] !== 0)
          throw Error('Unexpected crop tags at effect limit ' + JSON.stringify(tags));
      } finally {
        GPUQueue.prototype.writeBuffer = write;
        hud.player(false, false, 1);
      }
      return tags;
    }
    const tags = await checkCropPulse();
    const cropsOff = await show({...daytime, placed: {...start.placed, plants: []}});
    if (start.placed.plants.length && (base.count <= cropsOff.count || cropsOff.suns !== base.suns ||
        base.lower === cropsOff.lower || cropsOff.uploads <= base.uploads)) throw Error('Crop delta');
    // Each mutation must clear and repopulate only the affected D32 region.
    // Compare the visible receivers with an explicit full pass below.
    const windows = [];
    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    const scissor = GPURenderPassEncoder.prototype.setScissorRect;
    const depths = new WeakSet();
    let hidden, full;
    try {
      GPUCommandEncoder.prototype.beginRenderPass = function(desc) {
        const pass = begin.apply(this, arguments);
        if (!desc.colorAttachments.length && desc.depthStencilAttachment?.depthLoadOp === 'load')
          depths.add(pass);
        return pass;
      };
      GPURenderPassEncoder.prototype.setScissorRect = function(x, y, w, h) {
        if (depths.has(this)) windows.push([x, y, w, h]);
        return scissor.apply(this, arguments);
      };
      hidden = await show({...daytime, placed: {structures: [], plants: []}});
      full = await show(daytime);
    } finally {
      GPUCommandEncoder.prototype.beginRenderPass = begin;
      GPURenderPassEncoder.prototype.setScissorRect = scissor;
    }
    if (windows.length !== 2 || windows.some(([x, y, w, h]) =>
        !w || !h || w*h >= 2048*2048 || x+w > 2048 || y+h > 2048))
      throw Error('Missing partial solar update ' + JSON.stringify(windows));
    hud.lightScene();
    if ((await check(daytime, 1280, 720)).lower !== full.lower)
      throw Error('Partial solar update differs from complete redraw');
    selection.sunWindows = windows.map(rect => rect.join(','));
    if (hidden.count >= cropsOff.count || hidden.suns !== cropsOff.suns + 1 ||
        full.suns !== hidden.suns + 1 || full.pages !== base.pages || full.count !== base.count ||
        hidden.lower === full.lower || full.lower !== base.lower) throw Error('Structure delta');
    const crew=[0,0,0,1];
    let morning=await send({action:'hire',crew});
    if(morning.hiring||morning.note)throw Error('Hire: '+morning.note+' money='+morning.money);
    for(let i=0;i<60&&!morning.actors.length;++i)
      morning=await send({action:'advance',requestId:++requestId,seconds:.25});
    if(!morning.actors.length)throw Error('No worker after hiring');
    const workerView=await subject(morning,'worker');
    const moved=await send({action:'advance',requestId:++requestId,seconds:.25});
    if(moved.elapsed<=morning.elapsed)throw Error('Worker time stalled');
    if(!moved.actors.length)throw Error('Missing second worker pose');
    await subject(moved,'worker-next');
    // Keep the worker, camera and lighting fixed. These poses only reach the renderer.
    const farmer = moved.actors.find(a => Array.isArray(a) && a[0].startsWith('worker-'));
    if (!farmer) throw Error('Missing hired worker row');
    function preview(clip, time, label, placed = moved.placed) {
      const row = farmer.slice();
      row[2] = clip;
      row[6] = time;
      return subject({...moved, placed, actors:[row]}, label);
    }
    // Drive only the renderer from the resident worker. The second sample
    // changes neck pose alone. The third adds a confirmed-style contact.
    const idle = farmer.slice();
    idle[2] = 'idle';
    idle[6] = 0;
    const quiet = {...moved, actors:[idle], village:undefined, exchange:undefined, rests:undefined};
    const neutralRest = await subject(quiet, 'village-quiet');
    const beforeCue = hud.defenseVertices();
    const resting = await subject({...quiet, rests:{[idle[0]]:[.12,-.05]}}, 'village-rest');
    if (resting.meshes !== neutralRest.meshes || resting.with === neutralRest.with)
      throw Error('Published rest did not move the worker');
    const cue = [['repair', idle[3], idle[4], .22, .75]];
    await subject({...quiet, village:cue}, 'village-repair');
    if (hud.defenseVertices() <= beforeCue) throw Error('Village effect missing in the world pass');
    // A loose crate must request its own WGA even with no visible worker.
    // Keep an unrelated profile on the ground, then restore the hired worker.
    const box = {id:'crate-52', profile:farmer[1]==='youngMale'?'olderFemale':'youngMale',
                 x:farmer[3], z:farmer[4]};
    const loose = await subject({...quiet,actors:[],placed:{...quiet.placed,crates:[box]}}, 'loose-crate');
    if (loose.meshes !== 9) throw Error('Expected only the nine rigid pieces of the loose crate');
    // The village entrance can have a raised platform. Inspect a second
    // dismount on open soil using a harvested plot from the same world.
    const plot = daytime.placed.plants.find(p => p.alive);
    const fieldBox = {...box,x:plot.x,z:plot.z};
    const harvest = {...daytime.placed,plants:daytime.placed.plants.filter(p => p!==plot),crates:[fieldBox]};
    const dropped = await subject({...quiet,actors:[],placed:harvest}, 'field-crate');
    if (dropped.meshes!==9) throw Error('Missing ground crate after harvest');
    const ready = await preview('idle', 0, 'tool-ready');
    const dig = await preview('Dig', 0, 'tool-dig');
    const swing = await preview('Dig', 1.15, 'tool-swing');
    // The aligned sprout is local to this presentation probe. Ambiguous
    // targets must retain the ordinary pose even while the bank is resident.
    const sprout = {alive:true,species:'maiz',growth:0,
      x:farmer[3]+.94*Math.sin(farmer[5]), z:farmer[4]+.94*Math.cos(farmer[5])};
    const field = {...moved.placed, plants:[sprout]};
    const strike = await preview('plant', .30, 'tool-strike', field);
    const release = await preview('plant', .61, 'tool-release', field);
    const uncertain = await preview('plant', .30, 'tool-ambiguous', {...field, plants:[sprout,sprout]});
    if (strike.meshes !== ready.meshes+4 || release.meshes !== ready.meshes ||
        uncertain.meshes !== ready.meshes || strike.with === release.with)
      throw Error('Wrong hoe selection during planting '+JSON.stringify(
        [ready.meshes,strike.meshes,release.meshes,uncertain.meshes]));
    const planting = farmer.slice();
    planting[2] = 'plant';
    planting[6] = .30;
    const late = await window.presentation.latePlacement({...moved, time:120, placed:field, actors:[planting]});
    if (late.meshes !== uncertain.meshes || late.before !== uncertain.with ||
        late.updated !== strike.meshes || late.after !== strike.with)
      throw Error('Stale planting pose after placement ' + JSON.stringify({late, uncertain, strike}));
    const reach = await preview('plant', 3.8, 'tool-reach');
    const water = await preview('water', 0, 'tool-water');
    const pour = await preview('water', .96, 'tool-pour');
    const rest = await preview('idle', 0, 'tool-rest');
    if (reach.meshes !== ready.meshes || water.meshes !== ready.meshes+6 ||
        pour.meshes !== water.meshes || water.with === pour.with || rest.meshes !== ready.meshes)
      throw Error('A watering can must appear only while watering and move with the hand');
    if (dig.meshes !== ready.meshes+4 || swing.meshes !== dig.meshes ||
        dig.with === swing.with || rest.meshes !== ready.meshes)
      throw Error('Dig must animate with four extra draws and release the hoe at rest');
    await send({action:'close'});
    const reopenedCommands=seq;
    // A separate raid exercises the shield without changing the saved strike trajectory.
    if(start.defense.enabled[0]) {
      worker.terminate();
      worker=open();
      seq=requestId=0;
      session=undefined;
      const fresh=await send({action:'start',snapshot});
      const crop=fresh.defense.crops?.[0];
      const center=JSON.parse(snapshot).structures.find(s=>s.kind==='center');
      if(!crop&&!center)throw Error('Missing shield centre');
      const cast=await send({action:'shield',x:crop?crop[1]:center.x,z:crop?crop[2]:center.z+1});
      if(cast.note || !cast.defense.effects.some(e=>e[0]==='shield'))throw Error('Shield '+cast.note);
      await hud.settlePlacement();
      await hud.settleActors();
      // The original dome fades in from .35 to .90 simulation seconds.
      let active=cast;
      for(let step=0;step<12 && active.elapsed-cast.elapsed<.95;step++)
        active=await send({action:'advance',requestId:++requestId,seconds:.25});
      if(!active.defense.effects.some(e=>e[0]==='shield'&&e[4]>=.9))throw Error('Inactive shield');
      await check(active,1280,720,false,lastBinary);
      impact.guardianShield=await guardian({...active,time:120},lastBinary);
      hud.frameSubject(3);
      impact.shield=await compareSpell('shield',active,lastBinary);
      hud.frameSubject(false);
      if(!hud.defenseVertices())throw Error('Shield vanished');
      await send({action:'close'});
    }
    if(!impact.pulse)throw Error('No confirmed attack pulse');
    const draws = await window.presentation.finish();
    if (resumed.day !== original.day || resumed.nights !== original.nights ||
        resumed.result !== original.result)
      throw Error('different outcome');
    return {
      targetId,
      chunks,
      selection, objectSelection,
      terrainBytes,
      waterBytes,
      objects,
      placement,
      live: {before, dawn, cropsOff, hidden, full, tags, late},
      impact,
      actors: {beast, reloaded, workerView, crateDraws:loose.meshes, hoeDraws:dig.meshes-ready.meshes, plantingDraws:strike.meshes-ready.meshes, canDraws:water.meshes-ready.meshes, raidChanged: withActors.lower!==initialPixels.lower},
      sun: [village.lower, shadows.lower],
      animated,
      groundLight: [sunlit.light, initialPixels.light],
      draws,
      first: initialPixels.hash,
      last: finalPixels.hash,
      restored: restoredPixels.hash,
      day: original.day,
      nights: original.nights,
      elapsed: original.elapsed,
      bytes,
      commands,
      reopenedCommands
    };
  } finally {
    worker.terminate();
  }
}
async function run() {
  const media = process.env.WILD_MEDIA_DIR || path.join(simulation, 'media');
  if (process.env.WILD_MEDIA_DIR || fs.existsSync(media)) {
    const {parseTimeline} = await import('./campaign-cinematic.mjs');
    require('./stage-play.cjs').addChapterFiles((name, root, rel) => {
      const file = path.join(root, rel);
      if (!fs.lstatSync(file).isFile() || files.has('/' + name)) throw Error('Invalid chapter asset ' + name);
      files.set('/' + name, file);
    }, media, parseTimeline);
  }
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({channel, headless: true, timeout: 20000});
    console.log('browser', browser.version());
    const page = await browser.newPage(), errors = [];
    await page.addInitScript(require('./observe-effects.cjs'));
    page.on('console', m => {
      if (m.type() === 'warning' && m.text().includes('Gameplay score')) console.error(m.text());
      if (m.type() === 'error') {errors.push(m.text());console.error(m.text());}
    });
    page.on('pageerror', e => {
      errors.push(e.message);
      console.error(e);
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html' +
                    (process.env.WILD_TEST_RGBA === '1' ? '#rgba' : ''));
    const result = page.locator('output[data-status]');
    await result.waitFor();
    console.log('graphics', await result.textContent());
    if (await result.getAttribute('data-status') !== 'pass')
      throw Error('graphics: ' + await result.textContent());
    if (nativeSaves) {
      await require('./native-session-test.cjs')(page, nativeSaves);
      if (errors.length) throw Error(errors.join('\n'));
      return;
    }
    if (process.env.WILD_HUD_PNG) {
      const file = process.env.WILD_HUD_PNG;
      await page.exposeFunction('captureGround', async label => {
        if (!/^(intro|keyboard|center|narrow|wide|continued|build|moved|site|plant|player|powers|portrait|hire|hire-narrow|work|growth|wall|saved|slots|slots-narrow|delete|empty|biomes|cultures|biosmall|cultsmall|zoom|portraitzoom|random|randomworld)-(es|en)$/.test(label) && !['hud-raid','hud-wide','hud-portrait','hud-daylight','daily-hire','daily-exit','daily-work','bless-ready', 'bless-narrow', 'bless-wide', 'bless-confirm', 'bless-spent', 'aim-attack', 'aim-shield', 'day', 'raid', 'actors', 'beast', 'falling', 'rolling', 'recovering', 'blend', 'released', 'guardian-attack','guardian-shield','neutral-attack','neutral-shield','expression-attack','expression-shield','shield', 'pulse', 'worker', 'worker-next', 'loose-crate', 'field-crate', 'tool-ready', 'tool-dig', 'tool-swing', 'tool-strike', 'tool-release', 'tool-ambiguous', 'tool-reach', 'tool-water', 'tool-pour', 'tool-rest', 'water', 'water3', 'objects', 'village', 'village-quiet', 'village-rest', 'village-repair', 'sun'].includes(label)) throw Error('Invalid capture label');
        await page.locator('#wild').screenshot({path: file + '.ground-' + label + '.png'});
      });
      await page.locator('#wild').screenshot({path: file});
      // Match the native world-render-test checkSky cameras for visual comparison.
      for (const [label, yaw, time] of [['day', .5, 0], ['night', .5, 420], ['yaw', .85, 0]]) {
        await page.evaluate(async ([angle, t]) => {
          const {hud, check} = window.presentation;
          const pitch = .12;
          hud.view(-Math.sin(angle) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch));
          await check({day: 1, time: t, money: 1250}, 640, 360);
        }, [yaw, time]);
        await page.locator('#wild').screenshot({path: file + '.' + label + '.png'});
      }
      await page.evaluate(() => window.presentation.hud.view(-.47, .20, -.86));
    }
    if (process.env.WILD_TUTORIAL_SITES) {
      // Only extract the first generated site, never a player's profile.
      const source=fs.readFileSync(process.env.WILD_TUTORIAL_SITES,'utf8');
      const first=source.indexOf(')WG",');
      if(first<0) throw Error('Invalid generated site list');
      const snapshot=Array.from(source.slice(0,first+4).matchAll(/R"WG\((.*?)\)WG"/g),m=>m[1]).join('');
      if(JSON.parse(snapshot).elapsed!==0) throw Error('Expected a new village');
      await page.exposeFunction('advanceGuide', en => en ?
        page.locator('#wild').click({position:{x:650,y:650}}) : page.keyboard.press('Enter'));
      await page.exposeFunction('cameraGesture', async kind => {
        if (kind==='reset') return page.keyboard.press('r');
        const box=await page.locator('#wild').boundingBox();
        const x=box.x+650, y=box.y+320;
        await page.mouse.move(x,y);
        if (kind==='zoom') return page.mouse.wheel(0,-100);
        if (kind==='wide') return page.mouse.wheel(0,350);
        const button=kind==='pan'?'left':'right';
        await page.mouse.down({button});
        await page.mouse.move(x+(button==='left'?-222:60), y+(button==='left'?115:-30), {steps:5});
        await page.mouse.up({button});
      });
      await page.exposeFunction('importSlot', async text=>{
        const [picker]=await Promise.all([
          page.waitForEvent('filechooser',{timeout:5000}),
          page.locator('#wild').click({position:{x:766,y:569}})
        ]);
        await picker.setFiles({name:'campaign.json',mimeType:'application/json',buffer:Buffer.from(text)});
      });
      await page.exposeFunction('aimAt', async point=>page.locator('#wild').hover({position:point}));
      await page.exposeFunction('tutorialKeys', async keys=>{
        if (!Array.isArray(keys)) return page.locator('#wild').click({position:keys});
        for(const key of keys) await page.keyboard.press(key);
      });
      await page.exposeFunction('waitArt',async name=>{
        await page.waitForFunction(asset=>performance.getEntriesByType('resource').some(
          r=>r.name.endsWith('/'+asset+'.rgba')&&r.responseEnd>0),name,{timeout:5000});
      });
      if(process.env.WILD_AWAKENING_SAVE){
        const earned=JSON.parse(fs.readFileSync(process.env.WILD_AWAKENING_SAVE,'utf8'));
        const reload=async()=>{
          await page.reload();
          const ready=await page.waitForSelector('output[data-status]');
          if(await ready.getAttribute('data-status')!=='pass') throw Error(await ready.textContent());
        };
        const copy=await page.evaluate(nightControls,earned);
        console.log('awakening',copy);
        await reload();
        console.log('restored blessing',await page.evaluate(resumeAwakening,copy));
        await reload();
      }
      if ([...files.keys()].some(name => name.startsWith('/music/'))) {
        await page.evaluate(()=>document.querySelector('#wild').addEventListener('click',()=>{
          window.unlocked=window.presentation.hud.enableGuide();
        },{once:true}));
        await page.locator('#wild').click({position:{x:150,y:120}});
        if (!await page.evaluate(()=>window.unlocked)) throw Error('Music audio not enabled');
      }
      console.log('nightControls',await page.evaluate(nightControls));
      await page.reload();
      const afterNight=await page.waitForSelector('output[data-status]');
      if(await afterNight.getAttribute('data-status')!=='pass') throw Error(await afterNight.textContent());
      const random=await page.evaluate(selectSite,{en:true,random:true});
      await page.evaluate(startRandom,random);
      console.log('Random desert campaign started');
      await page.reload();
      const landed=await page.waitForSelector('output[data-status]');
      if(await landed.getAttribute('data-status')!=='pass') throw Error(await landed.textContent());
      let other,previous;
      for(const en of [true,false]) {
        await page.evaluate(()=>{
          document.querySelector('#wild').addEventListener('click',()=>{
            window.unlocked=window.presentation.hud.enableGuide();
          },{once:true});
        });
        await page.locator('#wild').click({position:{x:150,y:120}});
        const chosen=await page.evaluate(selectSite,{en,random:false});
        const expected=JSON.parse(snapshot), selected=JSON.parse(chosen.snapshot);
        if(previous===selected.slotId || expected.slotId===selected.slotId)throw Error('Campaign identity reused');
        previous=selected.slotId;
        expected.slotId=selected.slotId;
        expected.savedAt=selected.savedAt;
        require('node:assert/strict').deepEqual(selected,expected);
        const {copy,...sample}=await page.evaluate(tutorial,{snapshot:chosen.snapshot,en});
        console.log('tutorial',sample);
        if(sample.first===other) throw Error('Tutorial translation missing');
        other=sample.first;
        await page.reload();
        if(copy){
          const ready=await page.waitForSelector('output[data-status]');
          if(await ready.getAttribute('data-status')!=='pass') throw Error(await ready.textContent());
          console.log('resume',await page.evaluate(resumeSaved,copy));
          await page.reload();
          const restored=await page.waitForSelector('output[data-status]');
          if(await restored.getAttribute('data-status')!=='pass') throw Error(await restored.textContent());
          await page.evaluate(eraseSaved,copy);
          await page.reload();
        }
        const ready=await page.waitForSelector('output[data-status]');
        if(await ready.getAttribute('data-status')!=='pass') throw Error(await ready.textContent());
      }
    }
    const report = await page.evaluate(night);
    console.log('release', JSON.stringify(report.impact.released));
    console.log('campaign', report);
    if (await result.getAttribute('data-status') !== 'pass' || errors.length)
      throw Error('graphics validation: ' + errors.join(';'));
  } finally {
    server.close();
    await browser?.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
