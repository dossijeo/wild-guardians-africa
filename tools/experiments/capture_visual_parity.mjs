import {observeRegionalCamera,captureRegionalCameraTrack} from './visual-parity-regional-camera.mjs';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';

const [mode,savePath,destination,phase='saved',referencePath]=process.argv.slice(2);
const times={day:100,twilight:300.3,night:400};
if(!['gl','gpu'].includes(mode)||!savePath||!destination||(!Object.hasOwn(times,phase)&&phase!=='saved')||(mode==='gpu'&&!referencePath))
 throw Error('Usage: node tools/experiments/capture_visual_parity.mjs gl|gpu SAVE.json.gz OUTPUT_PREFIX saved|day|twilight|night [GL_RECEIPT.json]');
const base=process.env.QA_BASE_URL??'http://127.0.0.1:5173';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const source=await readFile(savePath);
const raw=(savePath.endsWith('.gz')?gunzipSync(source):source).toString('utf8');
const sha256=createHash('sha256').update(raw).digest('hex');
const reference=referencePath?JSON.parse(await readFile(referencePath,'utf8')):null;
if(reference&&reference.sha256!==sha256)throw Error('Different source save');
const browser=await chromium.launch({channel:process.env.QA_BROWSER??'msedge',args:['--enable-unsafe-webgpu']});
try {
 const page=await browser.newPage({viewport:{width:832,height:512},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',err=>errors.push(String(err)));
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
 await page.route(base+'/seed-visual',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
 const travel=process.env.QA_REGIONAL_CAMERA_TRACK==='true';
 if(travel)await observeRegionalCamera(page,mode);
 const treeIds=process.env.QA_FAR_TREE_IDS==='true';
 let treeShaderLoads=0;
 if(treeIds){
  const gl=mode==='gl';
  const file=gl?'tools/experiments/far-impostor-prototype.js':'src/rendering/webgpu-far-impostor.js';
  const anchor=gl?'#include <fog_fragment>':'colorNode:graph.color';
  const marked=gl?anchor+'\n gl_FragColor.rgb=vec3(1.,0.,1.);':'colorNode:vec4(1,0,1,graph.color.a)';
  await page.context().route('**/'+file+'*',async route=>{
   const response=await route.fetch(),source=await response.text();
   if(source.split(anchor).length!==2)throw Error('Missing far tree output in '+file);
   treeShaderLoads++;
   await route.fulfill({response,body:source.replace(anchor,marked)});
  });
 }
 if(mode==='gpu'&&process.env.QA_FAR_WATER_IDS==='true'){
  await page.route('**/src/rendering/webgpu-regional-ground.js*',async route=>{
   const response=await route.fetch(),source=await response.text();
   const anchor='entry.estuary.maskNode=';
   if(!source.includes(anchor))throw Error('Missing estuary material');
   await route.fulfill({response,body:source.replace(anchor,'entry.estuary.colorNode=vec3(0,1,0);'+anchor)});
  });
 }
 await page.goto(base+'/seed-visual');
 const slot=await page.evaluate(async({raw,hour})=>{
  const {deserialize}=await import('/src/persistence/snapshots.js');
  const {BrowserSaveRepository}=await import('/src/persistence/browser-saves.js');
  const state=deserialize(raw);
  if(hour!==null)state.time=hour;
  state.pauses.push('visual-comparison');
  await new BrowserSaveRepository(localStorage).save(state);
  localStorage.setItem('wild-guardians:settings',JSON.stringify({quality:'media'}));
  return state.slotId;
 },{raw,hour:times[phase]??null});
 await page.route('**/src/app/main.js*',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:await response.text()+'\nglobalThis.visualWorld=()=>({world,state,screen,starting});'});
 });
 await page.goto(base+'/?wildEngineThreads=0',{waitUntil:'domcontentloaded'});
 const menu=page.frameLocator('#native-menu');
 await menu.locator('#hot-continue').click({timeout:60000});
 await menu.locator('[data-production-save="'+slot+'"]').click();
 await page.waitForFunction(()=>{const v=globalThis.visualWorld?.();return v?.screen==='game'&&!v.starting&&v.world;},null,{timeout:150000});
 const pose=await page.evaluate(reference=>{
  const {world:w,state}=visualWorld(),v=state.villages[0],y=v.y??w.nav?.field?.surface?.(v.x,v.z)??0;
  if(w.raidCamera)w.raidCamera.update=()=>{};
  w.controls.enableDamping=false;
  w.setCameraExclusion?.(false);
  const position=reference?.position??[v.x+16,y+22,v.z+37],target=reference?.target??[v.x,y+3,v.z];
  const pin=()=>{
   w.controls.target.fromArray(target);
   w.camera.position.fromArray(position);
   w.camera.position.x+=globalThis.regionalStep??0;
   w.controls.target.x+=globalThis.regionalStep??0;
   w.camera.fov=42;
   w.camera.updateProjectionMatrix();
   w.camera.lookAt(w.controls.target);
   w.camera.updateMatrixWorld();
  };
  w.updateCamera=()=>{
   pin();
   w.syncNavigationView?.();
  };
  w.updateCamera();w.webGpuWorld?.sync();
  const canvas=w.webGpuWorld?.canvas??w.canvas;
  canvas.dataset.comparison='active';
  for(const el of document.querySelectorAll('#stage > *'))if(el!==canvas&&!el.contains(canvas))el.style.visibility='hidden';
  return {position,target,biome:state.biome,quality:w.quality,clock:state.time,elapsed:state.elapsed,pauses:state.pauses,backend:w.webGpuWorld?'gpu':'gl'};
 },reference?.pose);
 if(pose.backend!==mode)throw Error('Unexpected presentation backend');
 // Tutorial portals can mount above the stage while remote resources finish loading.
 // Visibility leaves the layout, camera, simulation and presentation clocks intact.
 await page.addStyleTag({content:'body * {visibility:hidden !important} canvas[data-comparison="active"] {visibility:visible !important}'});
 await page.waitForTimeout(3000);
 const horizonCapture=mode==='gpu'&&process.env.QA_REQUIRE_HORIZON==='true';
 const treeCapture=mode==='gpu'&&process.env.QA_REQUIRE_TREE_COVERAGE==='true';
 const matchRegion=mode==='gpu'&&process.env.QA_REQUIRE_MATCHED_REGION==='true';
 const referenceBounds=reference?.state.nearBounds??reference?.state.farGround?.nearBounds;
 if(matchRegion&&(!Array.isArray(referenceBounds)||referenceBounds.length!==4||!referenceBounds.every(Number.isFinite)))throw Error('Missing WebGL near terrain bounds');
 const expected=Number(process.env.QA_HORIZON_CHUNKS??0);
 const inspect=()=>page.evaluate(async trees=>{
  const {world:w,state:s}=visualWorld(),d=await w.webGpuWorld?.client.inspect();
  return {position:w.camera.position.toArray(),target:w.controls.target.toArray(),time:s.time,elapsed:s.elapsed,nearBounds:w.webGpuWorld?(d?.ground?.horizon?.region?.bounds??null):(w.nearBounds??null),backend:d?.backend,sky:d?.sky,resident:d?.resident,ground:d?.ground,...(trees?{farCoverage:d?.farCoverage}:{}),draw:d?.drawExecution?.consumer?.lastDraw?.sequence??d?.drawExecution?.consumer?.activeSequence,lighting:d?.lighting,quality:w.quality};
 },treeCapture);
 let state=await inspect();
 if(mode==='gpu'&&(state.backend!=='WebGPU'||!state.sky?.ready||!state.resident||state.ground?.error))throw Error('Incomplete WebGPU world: '+JSON.stringify(state));
 await mkdir(join(destination,'..'),{recursive:true});
 const canvas=page.locator('[data-comparison=active]');
 if(horizonCapture||treeCapture||matchRegion){
  const key=s=>{
   const h=s.ground?.horizon,b=h?.region?.bounds;
   if(horizonCapture&&(!b||h.failed||h.pending||(expected&&(b[2]-b[0])*(b[3]-b[1])!==expected*48*48)))return null;
   if(matchRegion&&(!b||h.failed||h.pending||b.some((v,i)=>v!==referenceBounds[i])))return null;
   const trees=s.farCoverage;
   if(treeCapture&&(!trees?.wanted||trees.closed||trees.offered!==trees.wanted||trees.pending||trees.deferred))return null;
   return JSON.stringify([(horizonCapture||matchRegion)&&[b,h.revision],treeCapture&&[trees.wanted,trees.revision]]);
  };
  let pixels,previous=null;
  const deadline=Date.now()+(treeCapture?150000:60000);
  while(Date.now()<deadline){
   const before=await inspect();state=before;
   if(before.ground?.horizon?.failed)throw Error('Regional terrain preparation failed: '+before.ground.horizon.failed);
   if(key(before)&&previous&&key(before)===key(previous)&&before.draw>previous.draw){
    const candidate=await canvas.screenshot(),after=await inspect();
    if(key(after)===key(before)&&after.draw>=before.draw){
     state=after;state.firstCaptureDraw=before.draw;pixels=candidate;break;
    }
   }
   previous=before;
   await page.waitForTimeout(300);
  }
  if(!pixels)throw Error('Requested visual coverage never reached two stable submissions: '+JSON.stringify({draw:state.draw,horizon:state.ground?.horizon,referenceBounds:matchRegion?referenceBounds:undefined,trees:state.farCoverage,resident:state.resident}));
  await writeFile(destination+'.png',pixels);
 }else await canvas.screenshot({path:destination+'.png'});
 if(mode==='gl'&&(process.env.QA_FAR_GROUND_IDS==='true'||process.env.QA_FAR_WATER_IDS==='true')){
 const waterOnly=process.env.QA_FAR_WATER_IDS==='true';
 const probe=await page.evaluate(waterOnly=>{
  const {world:w}=visualWorld();
  const objects=[];
  w.scene.traverse(mesh=>{
   if(!mesh.isMesh||!(waterOnly?mesh.userData.regionalWaterSurface:mesh.userData.farGround))return;
   const seam=mesh.userData.farGroundSeam===true;
   const color=waterOnly?'vec3(0.,1.,0.)':seam?'vec3(0.,1.,1.)':'vec3(1.,0.,1.)';
   const old=mesh.material;
   // Reuse the compiled material and all ordinary depth/clipping tests. Seam and
   // terrain have separate materials on the approved path.
   const compile=old.onBeforeCompile,key=old.customProgramCacheKey.bind(old);
   const program=key();
   old.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    const end=shader.fragmentShader.lastIndexOf('}');
    if(end<0)throw Error('fragment shader');
    shader.fragmentShader=shader.fragmentShader.slice(0,end)+'gl_FragColor.rgb='+color+';\n'+shader.fragmentShader.slice(end);
   };
   old.customProgramCacheKey=()=>program+':qa-far-ground-id:'+seam;old.needsUpdate=true;
   const row={seam,regionalWater:waterOnly,visible:mesh.visible,triangles:(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3,draws:0};
   const previous=mesh.onBeforeRender;
   mesh.onBeforeRender=function(...args){row.draws++;previous.apply(this,args);};
   objects.push(row);
  });
  const result={nearBounds:w.nearBounds,farOwner:!!w.farVegetation,spatialFar:new URLSearchParams(w.visualSearch).get('spatialFar'),objects};
  globalThis.qaFarGroundObservation=result;
  return result;
 },waterOnly);
 if(waterOnly&&!probe.objects.length)throw Error('Missing reference estuary surface');
 if(probe.objects.length)await page.waitForFunction(()=>qaFarGroundObservation.objects.some(o=>o.draws>=2),null,{timeout:15000});
 await page.locator('[data-comparison=active]').screenshot({path:destination+'-ids.png'});
 state.farGround=await page.evaluate(()=>qaFarGroundObservation);
 if(errors.length)throw Error(errors.join('\n'));
 }
 if(treeIds){
  if(!treeShaderLoads)throw Error('Far tree marker was never loaded');
  state.treeShaderLoads=treeShaderLoads;
 }
 if(reference&&['position','target','time','elapsed','quality'].some(k=>JSON.stringify(reference.state[k])!==JSON.stringify(state[k])))throw Error('Camera, clock or quality mismatch');
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile(destination+'.json',JSON.stringify({save:savePath,sha256,pose,state,errors},null,2));
 if(travel)await captureRegionalCameraTrack(page,mode,canvas,destination);
}finally{await browser.close();}
