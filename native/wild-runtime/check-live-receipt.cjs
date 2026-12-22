'use strict';
// Build-time check of the selected engine. Never starts the user's campaign.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),cp=require('node:child_process'),readline=require('node:readline');
const fail=s=>{throw Error(s)};
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const close=(a,b)=>Math.abs(a-b)<=1e-6;
function verifyViews(start,end,seconds,id) {
 for(const [name,v] of [['start',start],['advance',end]]){
  if(!v||typeof v!=='object'||v.error)fail(name+' error: '+String(v?.error));
  if(!Number.isFinite(v.elapsed)||!Number.isFinite(v.time)||!Number.isInteger(v.day))fail(name+' clock absent');
  if(!Array.isArray(v.pauses)||v.pauses.length||v.result!=null)fail(name+' paused or finished');
 }
 const ack=end.advanceAck;
 if(!ack||end.advanceUnconfirmed||ack.requestId!==id||!Number.isFinite(ack.inputSecondsConsumed)||ack.inputSecondsConsumed<=0||ack.inputSecondsConsumed>seconds)fail('missing, zero or invalid advance receipt');
 if(!close(end.elapsed-start.elapsed,ack.inputSecondsConsumed))fail('elapsed differs from receipt');
 // The chosen fixture must not cross a day boundary; there is no assumption about day length.
 if(start.day!==end.day||!close(end.time-start.time,ack.inputSecondsConsumed))fail('day/time differs from receipt');
 return ack.inputSecondsConsumed;
}
function inputs(engine,source) {
 const real=p=>fs.realpathSync(p), e=real(engine),s=real(source);
 const m=JSON.parse(fs.readFileSync(path.join(e,'campaign.provenance.json'),'utf8'));
 if(real(m.sourceRoot)!==s)fail('manifest sourceRoot differs from requested source');
 const files=[['bundleSha256',path.join(e,'campaign.cjs')],['wasmSha256',path.join(e,'spatial-savanna.wasm')],
  ['wasmSha256',path.join(s,'src/world/wild-engine/spatial-savanna.wasm')],['gameSha256',path.join(s,'src/simulation/game.js')],
  ['authoritySha256',path.join(s,'src/simulation/simulation-authority.js')],['lockSha256',path.join(s,'package-lock.json')],
  ['lockSha256',path.join(real(m.toolRoot),'package-lock.json')]];
 for(const [field,p] of files)if(!/^[a-f0-9]{64}$/.test(m[field]||'')||sha(p)!==m[field])fail('hash mismatch: '+field+' '+p);
 // Content copied to engine must come from the same source revision as its WASM.
 const content=['destruction.json','worker-center-templates.json','guardian/recovery/recovery.bin','guardian/recovery/recovery.json',
  'guardian/ragdoll-fallback/falls.bin','guardian/ragdoll-fallback/falls.json',
  ...['warthog','lion','buffalo','rhino','hyena'].map(x=>'character-preview/'+x+'/preview.glb')];
 for(const f of content)if(sha(path.join(e,'content',f))!==sha(path.join(s,'public/content',f)))fail('content mismatch: '+f);
 return {engine:e,source:s,manifest:m,nodeSha256:sha(path.join(e,'node.exe'))};
}
async function trial(engine,snapshot,fixtureState) {
 const env={...process.env};for(const k of ['NODE_OPTIONS','NODE_PATH','NODE_V8_COVERAGE','NODE_REDIRECT_WARNINGS'])delete env[k];
 const child=cp.spawn(path.join(engine,'node.exe'),['--no-warnings',path.join(engine,'campaign.cjs')],{cwd:engine,env,stdio:['pipe','pipe','pipe'],windowsHide:true});
 let processError=null;child.on('error',e=>{processError=e});child.stdin.on('error',e=>{processError=e});
 const exited=new Promise(resolve=>child.once('close',(code,signal)=>resolve({code,signal})));
 let stderr='',bytes=0;child.stderr.on('data',b=>{if(stderr.length<4096)stderr+=b.toString().slice(0,4096-stderr.length)});
 const lines=readline.createInterface({input:child.stdout,crlfDelay:Infinity});
 const responses=lines[Symbol.asyncIterator]();
 const timeout=setTimeout(()=>child.kill(),45000);timeout.unref();
 async function request(obj){
  if(!child.stdin.write(JSON.stringify(obj)+'\n'))await new Promise((resolve,reject)=>{child.stdin.once('drain',resolve);child.stdin.once('error',reject)});
  const {value,done}=await responses.next();if(done)fail('host closed before response: '+(processError?.message||stderr));
  bytes+=Buffer.byteLength(value);if(bytes>8*1024*1024)fail('host response too large');
  return JSON.parse(value);
 }
 try{
  const start=await request({action:'start',snapshot});
  if(start?.error||!Array.isArray(start?.pauses)||start.pauses.length||start.result!=null||
     start.day!==fixtureState.day||!Number.isFinite(start.time)||!Number.isFinite(start.elapsed)||
     !close(start.time,fixtureState.time)||!close(start.elapsed,fixtureState.elapsed))fail('start rejected or differs from fixture');
  const advance=await request({action:'advance',seconds:0.1,requestId:1729});
  const consumed=verifyViews(start,advance,0.1,1729);
  child.stdin.end();
  const exit=await exited;
  if(exit.code!==0)fail('host exit: '+JSON.stringify(exit)+' '+stderr);
  return {start:{day:start.day,time:start.time,elapsed:start.elapsed},end:{day:advance.day,time:advance.time,elapsed:advance.elapsed},consumed,requestId:1729};
 }finally{clearTimeout(timeout);lines.close();if(child.exitCode===null&&!child.killed)child.kill()}
}
async function main(){
 const [engineArg,sourceArg,fixture]=process.argv.slice(2);if(!engineArg||!sourceArg||!fixture||process.argv.length!==5)fail('Usage: node check-live-receipt.cjs <engine> <source-root> <fixture.json.gz>');
 const before=inputs(engineArg,sourceArg), raw=zlib.gunzipSync(fs.readFileSync(fixture));if(raw.length>96*1024*1024)fail('fixture too large');
 const s=JSON.parse(raw);if(s.result!=null||!Array.isArray(s.pauses)||s.pauses.length||!s.workerNativeAuthorityCheckpoint||s.workerPhysicsCheckpoint||!Number.isInteger(s.day)||!Number.isFinite(s.time)||!Number.isFinite(s.elapsed))fail('fixture is not a resumable unpaused checkpoint');
 const result=await trial(before.engine,raw.toString('utf8'),s);
 if(result.start.day!==s.day||!close(result.start.time,s.time)||!close(result.start.elapsed,s.elapsed))fail('start differs from fixture clock');
 const after=inputs(engineArg,sourceArg);if(JSON.stringify(before)!==JSON.stringify(after))fail('engine inputs changed during trial');
 console.log(JSON.stringify({ok:true,sourceRoot:before.source,bundleSha256:before.manifest.bundleSha256,wasmSha256:before.manifest.wasmSha256,nodeSha256:before.nodeSha256,fixtureSha256:sha(fixture),...result}));
}
if(require.main===module)main().catch(e=>{console.error('RECEIPT_CHECK_FAILED:',e.stack||e);process.exitCode=1});
module.exports={verifyViews,inputs};
