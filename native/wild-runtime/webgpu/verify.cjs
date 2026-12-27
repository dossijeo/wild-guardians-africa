'use strict';
// Developer-only integration test. Serve only whitelisted build files on loopback.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const [graphics, simulation, snapshot, lib, channel = 'msedge'] = process.argv.slice(2);
if (!snapshot)
  throw Error(
      'usage: verify.cjs <webgpu-build> <web-campaign> <raid-motion.json> [playwright-core path] [channel]');
const {chromium} = require(lib || 'playwright-core');
const files = new Map([['/raid-motion.json', snapshot]]);
const actors = process.env.WILD_ACTOR_DIR || path.join(graphics, 'actors');
files.set('/actors/guardian.wgf',path.join(actors,'guardian.wgf'));
for (const id of ['youngMale','youngFemale','olderMale','olderFemale','buffalo','hyena','lion','rhino','warthog','guardian'])
  files.set('/actors/'+id+'.wga',path.join(actors,id+'.wga'));
for (const name of fs.readdirSync(graphics))
  if (/^placed\d+\.wgl$/.test(name)) files.set('/' + name, path.join(graphics, name));
for (const f
         of [...Array.from({length: 6}, (_, i) => 'props' + i + '.wgl'), ...Array.from({length: 6}, (_, i) => 'ground' + i + '.rgba'), 'index.html', 'hud.mjs', 'campaign-playback.mjs', 'tutorial-input.mjs', 'tutorial-voice.mjs', 'guide-audio.mjs', 'tutorial-session.mjs', 'actor-stream.mjs', 'placement-stream.mjs', 'hud.wgu',
             'sky-day.rgba', 'sky-night.rgba', 'water-slope.rgba', 'environment-day.rgba',
             'environment-night.rgba', 'wild-webgpu.js', 'wild-webgpu.wasm'])
  files.set('/' + f, path.join(graphics, f));
for (const f
         of ['campaign-worker.mjs', 'spatial-savanna.wasm', 'wild-campaign-physics.mjs',
             'wild-campaign-physics.wasm', 'content/destruction.json', 'content/worker-center-templates.json',
             ...require('../campaign-physics/web-resources.cjs').resources.map(n => 'motion-packs/' + n)])
  files.set('/engine/' + f, path.join(simulation, f));
if (process.env.WILD_TUTORIAL_SITES) {
  const base = process.env.WILD_TUTORIAL_DIR || path.join(graphics,'tutorial');
  const index = JSON.parse(fs.readFileSync(path.join(base,'index.json'),'utf8'));
  const names = ['index.json','guardian-tracks.json','gestures.json'];
  for (const row of index.records) {
    if (!/^[a-zA-Z0-9._-]+\.wav$/.test(row.path)) throw Error('Invalid tutorial asset');
    names.push(row.path);
  }
  for(const name of names) files.set('/tutorial/'+name,path.join(base,name));
}
for (const f of files.values()) fs.accessSync(f);
const types = {
  '.wav': 'audio/wav',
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
  res.writeHead(
      200,
      {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length':fs.statSync(file).size, 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
// Advance the campaign only after a gesture on each reading.
async function tutorial({snapshot, en}) {
  const {tutorialSession} = await import('./tutorial-session.mjs');
  const {hud, check} = window.presentation;
  const worker = new Worker('./engine/campaign-worker.mjs', {type: 'module'});
  let seq = 0, ground;
  async function send(command) {
    const id = ++seq;
    let timer;
    const data = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Tutorial timeout ' + command.action)), 30000);
      worker.onerror = e => reject(Error(e.message));
      worker.onmessage = e => resolve(e.data);
      worker.postMessage({id, command, initialTerrain: id === 1});
    }).finally(() => clearTimeout(timer));
    if (data.id !== id || data.error) throw Error(command.action + ' ' + (data.error || 'invalid id'));
    if (id === 1) ground = data.ground;
    const v = new DataView(data.frame), n = v.getUint32(4,true);
    if (v.getUint32(0,false) !== 0x57475031 || v.byteLength !== 12+n || v.getUint32(8,true))
      throw Error('Expected WGP1 without physical poses at tutorial start');
    return JSON.parse(new TextDecoder().decode(new Uint8Array(data.frame,12,n)));
  }
  if(!await window.unlocked) throw Error('Guide audio not enabled');
  const {tutorialInput}=await import('./tutorial-input.mjs');
  let controls, playback, saved, returned = false;
  try {
  const {first,advance}=await tutorialSession(send,snapshot,en);
  if (!ground || !await hud.loadTerrain(ground) || !await hud.loadProps(ground) ||
      !await hud.loadPlacement(ground, first.placed)) throw Error('Tutorial scene unavailable');
  hud.lightScene();
  hud.startActors();
  const lang = en?'en':'es';
  hud.publish(first,1280,720,en);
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
  let onCommand;
  let latest, clockError, advances=0;
  playback=window.createPlayback(send, state=>{
    latest=state;
    advances++;
    controls.publish(state);
    hud.publish(state,1280,720,en);
  }, error=>{clockError=error;}, hud.player);
  controls=tutorialInput(document.querySelector('#wild'),hud,command=>onCommand(command),playback,
      {save: text => { saved=JSON.parse(text); }, back: () => { returned=true; }});
  playback.update(first);
  controls.publish(first);
  async function interact(expected, automatic=false, keys=null) {
    let timer;
    const completion=new Promise((resolve,reject)=>{
      onCommand=async command=>{
        try {
          if(hud.guideVoice() || (keys ? command.action!==expected : command.automatic!==automatic))
            throw Error('Unexpected tutorial input '+JSON.stringify(command));
          const reply=keys ? await send(command) : await advance(command,expected);
          if(reply.note) throw Error(command.action+' rejected: '+reply.note);
          controls.publish(reply);
          const view=await check(reply,1280,720,en);
          resolve({reply,view});
        } catch(error){reject(error);}
      };
      timer=setTimeout(()=>reject(Error('Guide control timeout '+JSON.stringify({
        lang,seq,expected,keys,automatic,hit:keys?.x && hud.guideHit(keys.x,keys.y),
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
      if (keys?.x && !hud.guideHit(keys.x,keys.y)) throw Error('Missing button at '+JSON.stringify({keys,expected,seq}));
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
  const {reply:goal}=await interact('tutorialGuide',false,en?{x:1200,y:328}:['b']);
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
    if(hud.groundPick(1200,454,1280,720)) throw Error('Powers button leaked a ground pick');
    const pick=()=>hud.groundPick(810,425,1280,720);
    const original=pick();
    if (!original) throw Error('Missing ground before camera input');
    let prior=original;
    for (const gesture of ['orbit','zoom','reset','pan','zoom']) {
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
    const {reply:plant}=await interact('tutorialGuide',false,en?{x:1200,y:391}:['c']);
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
    await window.firstHire();
    await check(staff,390,844,en);
    if(window.captureGround) await window.captureGround('hire-narrow-'+lang);
    await check(staff,1280,720,en);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(window.captureGround) await window.captureGround('hire-'+lang);
    const {reply:team}=await interact('hire',false,['Enter']);
    if(team.hiring || team.workers!==4 || team.tutorial.presentation?.id!=='basic.work')
      throw Error('Missing team or work lesson');
    hired=team.workers;
    await hud.settleActors();
    if(window.captureGround) await window.captureGround('work-'+lang);
    const {reply:working}=await interact(undefined,false);
    const started=performance.now();
    playback.update(working);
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
    await window.tutorialKeys({x:1150,y:685});
    await waitFor(()=>playback.paused && !playback.busy,'pause');
    const before=latest.elapsed, count=advances;
    if(before-working.elapsed>(performance.now()-started)/1000+.01)
      throw Error('Tutorial time counted toward simulation');
    await window.tutorialKeys(['x']);
    if(playback.speed!==2) throw Error('Expected double speed');
    await window.tutorialKeys({x:1225,y:685});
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
    const expectPanel=(open,name)=>{
      if(hud.panelOpen()!==open) throw Error('Wrong panel state: '+name);
    };
    for(const [y,id,label] of [[265,17,'back'],[328,13,'build'],[391,14,'grow'],[454,21,'powers']]) {
      if(hud.guideHit(1200,y)!==id) throw Error('Missing '+label);
      await click(1200,y);
      expectPanel(true,label);
      if(window.captureGround && !en && id===21) await window.captureGround('powers-'+lang);
      await window.tutorialKeys(['Escape']);
      await repaint();
      expectPanel(false,label+' cancel');
    }
    if(returned) throw Error('Cancellation left the session');
    if(hud.guideHit(525,61)!==23 || latest.energy!==0 || latest.defense.canBless)
      throw Error('Expected the locked awakening meter');
    await click(525,61);
    expectPanel(false,'locked awakening');
    await check(latest,390,844,en);
    if(window.captureGround && !en) await window.captureGround('portrait-'+lang);
    if(hud.guideHit(340,365)!==13 || hud.guideHit(340,475)!==14)
      throw Error('Misplaced portrait actions');
    await check(latest,1280,720,en);
    await click(1248,30);
    expectPanel(true,'menu');
    await click(640,290);
    expectPanel(true,'information');
    await click(640,425);
    expectPanel(false,'information closed');
    await click(1248,30);
    await click(640,342);
    await waitFor(()=>!!saved,'menu save '+latest.note);
    if(!saved.workerNativeAuthorityCheckpoint || saved.day!==latest.day) throw Error('Invalid menu save');
    await waitFor(()=>!playback.busy,'saved');
    await click(1200,265);
    await click(720,413);
    if(!returned || playback.active) throw Error('Exit confirmation missing');
  }
  playback.close();
  const draws=await window.presentation.finish();
  return {lang,draws,seq,advances,elapsed:latest.elapsed,loaded,voice,centerVoice,progress,hired,first:first.tutorial.presentation.text,second:second.tutorial.presentation.id};
  } finally {
    playback?.close();
    controls?.close();
    worker.terminate();
  }
}
async function night() {
  const {hud, check} = window.presentation;
  const snapshot = await (await fetch('/raid-motion.json')).text();
  const open = () => new Worker('./engine/campaign-worker.mjs', {type: 'module'});
  let worker = open(), ground, requested = false;
  let seq = 0, requestId = 0, bytes = 0, session;
  let lastBinary;
  async function send(command) {
    const id = ++seq;
    const initialTerrain = !requested;
    requested = true;
    let timer;
    const data = await new Promise((resolve, reject) => {
                   timer = setTimeout(() => reject(Error('Timeout: ' + command.action)), 30000);
                   worker.onerror = e => reject(Error(e.message + ' at ' + e.filename + ':' + e.lineno));
                   worker.onmessage = e => resolve(e.data);
                   worker.postMessage({id, command, initialTerrain});
                 }).finally(() => clearTimeout(timer));
    if (data.id !== id || data.error) throw Error(command.action + ' ' + (data.error || 'invalid id'));
    if (command.action === 'close') {
      if (!data.closed) throw Error('close');
      return;
    }
    if (initialTerrain) {
      if (!data.ground?.tiles.length) throw Error(data.terrainError || 'Missing initial terrain');
      ground = data.ground;
    } else if (data.ground)
      throw Error('Repeated terrain transfer');
    const buf = data.frame, v = new DataView(buf), n = v.getUint32(4, true), b = v.getUint32(8, true);
    if (v.getUint32(0, false) !== 0x57475031 || 12 + n + b !== buf.byteLength) throw Error('Invalid WGP1');
    bytes += b;
    const r = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, n)));
    if (r.error) throw Error(r.error);
    session ??= r.impactOwners.session;
    if (!session || session !== r.impactOwners.session || r.impactOwners.seq !== id)
      throw Error('session mismatch');
    if (command.action === 'advance' &&
        (r.advanceUnconfirmed || r.advanceAck?.requestId !== requestId ||
         !(r.advanceAck.inputSecondsConsumed > 0 && r.advanceAck.inputSecondsConsumed <= command.seconds)))
      throw Error('advance receipt');
    // The test caller drives commands independently, even during recovery.
    lastBinary = b ? new Uint8Array(buf, 12+n, b) : undefined;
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
    if (!await hud.loadTerrain(ground)) throw Error('Terrain cancelled');
    const sunlit = await check(daytime, 1280, 720);
    if (skyOnly.patch === sunlit.patch) throw Error('Terrain missing below horizon');
    if (window.captureGround) await window.captureGround('day');
    const objects = ground.props.length / 7;
    if (!await hud.loadProps(ground)) throw Error('Objects cancelled');
    const landscape = await check(daytime, 1280, 720);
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
    const again = await show(daytime);
    if (again.uploads !== before.uploads || again.suns !== before.suns)
      throw Error('Repeated placement writes');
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
      const off=await check({...daylight,actors:[]},1280,720);
      if(hud.actorDraws()!==0)throw Error('Retained actors after withdrawal');
      const on=await check(daylight,1280,720);
      const meshes=hud.actorDraws();
      if(!meshes || on.lower===off.lower)throw Error('Missing '+label+' on screen');
      if(window.captureGround)await window.captureGround(label);
      hud.frameSubject(false);
      return {...loaded,meshes,without:off.lower,with:on.lower};
    }
    const beast=await subject(start,'beast');
    const initialMotion = hud.motionStats();
    if (!initialMotion.sampled || !beast.motionBytes) throw Error('Missing native motion');
    const withActors=await check(start,1280,720);
    if(window.captureGround)await window.captureGround('actors');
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
      return {meshes,beams,vortex:true,targets};
    }
    async function compareSpell(label, frame, binary) {
      const empty = {...frame,gesture:null,defense:{...frame.defense,effects:[]}};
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
    const cropsOff = await show({...daytime, placed: {...start.placed, plants: []}});
    if (start.placed.plants.length && (base.count <= cropsOff.count || cropsOff.suns !== base.suns ||
        base.lower === cropsOff.lower || cropsOff.uploads <= base.uploads)) throw Error('Crop delta');
    const hidden = await show({...daytime, placed: {structures: [], plants: []}});
    const full = await show(daytime);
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
      terrainBytes,
      waterBytes,
      objects,
      placement,
      live: {before, dawn, cropsOff, hidden, full},
      impact,
      actors: {beast, workerView, raidChanged: withActors.lower!==initialPixels.lower},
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
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({channel, headless: true, timeout: 20000});
    console.log('browser', browser.version());
    const page = await browser.newPage(), errors = [];
    page.on('console', m => {
      if (m.type() === 'error') {errors.push(m.text());console.error(m.text());}
    });
    page.on('pageerror', e => {
      errors.push(e.message);
      console.error(e);
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    const result = page.locator('output[data-status]');
    await result.waitFor();
    console.log('graphics', await result.textContent());
    if (await result.getAttribute('data-status') !== 'pass')
      throw Error('graphics: ' + await result.textContent());
    if (process.env.WILD_HUD_PNG) {
      const file = process.env.WILD_HUD_PNG;
      await page.exposeFunction('captureGround', async label => {
        if (!/^(intro|center|narrow|wide|continued|build|moved|site|plant|player|powers|portrait|hire|hire-narrow|work)-(es|en)$/.test(label) && !['day', 'raid', 'actors', 'beast', 'falling', 'rolling', 'recovering', 'blend', 'released', 'guardian-attack','guardian-shield','neutral-attack','neutral-shield','expression-attack','expression-shield','shield', 'pulse', 'worker', 'worker-next', 'water', 'water3', 'objects', 'village', 'sun'].includes(label)) throw Error('Invalid capture label');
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
        const button=kind==='pan'?'left':'right';
        await page.mouse.down({button});
        await page.mouse.move(x+(button==='left'?-222:60), y+(button==='left'?115:-30), {steps:5});
        await page.mouse.up({button});
      });
      await page.exposeFunction('firstHire', () =>
        page.locator('#wild').click({position:{x:420,y:374}}));
      await page.exposeFunction('tutorialKeys', async keys=>{
        if (!Array.isArray(keys)) return page.locator('#wild').click({position:keys});
        for(const key of keys) await page.keyboard.press(key);
      });
      let other;
      for(const en of [true,false]) {
        await page.evaluate(()=>{
          document.querySelector('#wild').addEventListener('click',()=>{
            window.unlocked=window.presentation.hud.enableGuide();
          },{once:true});
        });
        await page.locator('#wild').click({position:{x:150,y:120}});
        const sample=await page.evaluate(tutorial,{snapshot,en});
        console.log('tutorial',sample);
        if(sample.first===other) throw Error('Tutorial translation missing');
        other=sample.first;
        await page.reload();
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
