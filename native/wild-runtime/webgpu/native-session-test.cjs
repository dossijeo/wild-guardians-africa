'use strict';
const fs = require('node:fs'), path = require('node:path');

// Import the exact saves exported by wild-native-session-test. No JS authority
// or fallback spatial module is available on this server during this run.
module.exports = async function verifyNative(page, dir) {
  const read = name => fs.readFileSync(path.join(dir, name + '.json'), 'utf8');
  if (process.env.WILD_HUD_PNG)
    await page.exposeFunction('captureNativeFarm', () =>
      page.locator('#wild').screenshot({path:process.env.WILD_HUD_PNG}).then(() => true));
  const stats = await page.evaluate(async ({farm, attack}) => {
    const {campaignChannel} = await import('./campaign-channel.mjs');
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
    let night = await start(attack);
    if (!night.raid || night.money!==489 || !night.placed.structures.some(s=>s.gate))
      throw Error('Missing gate or raid');
    night = await advance(1);
    saved = (await channel.send({action:'save'})).state.save;
    if (!saved) throw Error('Missing native campaign save');
    await close();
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
      return {saved,raid:night.time,day:state.day,money:state.money,workers:latest.actors.length,
              elapsed:latest.elapsed, commands:session.count};
    } finally {session.close();}
  }, {farm:read('gate-farm'),attack:read('night-gate')});
  const draws=await page.evaluate(()=>window.presentation.finish());
  if (!draws) throw Error('No farm draws');
  const {saved, ...summary}=stats;
  console.log('Native worker',summary,'draws',draws);
  await page.reload();
  await page.locator('output[data-status="pass"]').waitFor();
  const dawn=await page.evaluate(async snapshot=>{
    let latest, failure;
    const session=window.openCampaign({
      snapshot,tutorial:false,width:1280,height:720,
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
    } finally {session.close();}
  },saved);
  if (dawn.day!==summary.day || dawn.money!==summary.money) throw Error('Different outcome at 5x');
  const nightDraws=await page.evaluate(()=>window.presentation.finish());
  if (nightDraws<30) throw Error('No raid draws');
  console.log('Native night',dawn,'draws',nightDraws);
};
