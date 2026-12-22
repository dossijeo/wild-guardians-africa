'use strict';
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const run=require('./relay.cjs');

// Query the signed-in Codex CLI. No model turn, session logs or credentials.
function readLimits(){
  return new Promise(resolve=>{
    const child=spawn(process.platform==='win32'?'codex.exe':'codex',
      ['app-server','--listen','stdio://'],{stdio:['pipe','pipe','ignore'],windowsHide:true});
    const lines=createInterface({input:child.stdout});
    const timer=setTimeout(()=>end(null),12000);
    let done=false;
    function end(data){
      if(done)return;
      done=true;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      if(child.exitCode===null&&!child.killed)child.kill();
      resolve(data);
    }
    const send=request=>child.stdin.write(JSON.stringify(request)+'\n');
    child.once('error',()=>end(null));
    child.once('exit',()=>end(null));
    child.stdin.on('error',()=>end(null));
    lines.on('line',line=>{
      if(done)return;
      try{
        const reply=JSON.parse(line);
        if(reply.id===1&&reply.result){
          send({method:'initialized'});
          send({id:2,method:'account/rateLimits/read',params:{}});
        }else if(reply.id===2||reply.error)end(reply.result??null);
      }catch{end(null);}
    });
    send({id:1,method:'initialize',params:{clientInfo:{name:'wild_relay',title:'Wild Relay',version:'1.0.0'}}});
  });
}

function remaining(data,now){
  const bucket=data?.rateLimitsByLimitId?.codex??data?.rateLimits;
  if(!bucket||bucket.limitId!=='codex')return null;
  const windows=[bucket.primary,bucket.secondary].filter(w=>w?.windowDurationMins===10080);
  if(!windows.length||windows.some(w=>!Number.isFinite(w.usedPercent)||w.usedPercent<0||
    w.usedPercent>100||!Number.isFinite(w.resetsAt)||w.resetsAt*1000<=now))return null;
  return 100-Math.max(...windows.map(w=>w.usedPercent));
}

// Astra waits in the requesting turn. Never treat a file as a delivered message.
// Check local state only while waiting, then recheck the weekly limit on return.
async function join(dir,id,timeoutMs){
  if(!id||!Number.isSafeInteger(timeoutMs)||timeoutMs<0||timeoutMs>120000)throw Error('Invalid join');
  const end=performance.now()+timeoutMs;
  for(;;){
    const value=run(dir,['status']);
    if(!value.startsWith('{'))return value;
    const b=JSON.parse(value);
    if(b.batch!==id)throw Error('stale batch');
    if(b.state!=='working')return b.state;
    const remaining=end-performance.now();
    const ready=!b.missing.length&&!b.locks.length;
    if(ready||remaining<=0)return JSON.stringify({...b,action:ready?'READY':'CHECK'});
    await new Promise(resolve=>setTimeout(resolve,Math.min(1000,remaining)));
  }
}

// Opt in at the local entry point. Keep the synchronous relay usable in tests.
async function guarded(dir,args,query=readLimits){
  const [cmd='status']=args;
  if(cmd==='pause'||cmd==='close')return run(dir,args);
  const state=run(dir,['status']);
  if(state==='CLOSED'&&cmd!=='start'||state==='PAUSED'&&cmd!=='resume')return state;
  const left=remaining(await query(),Date.now());
  if(left===null||left<=2){
    // Leave the report and completion marker intact without issuing a wake.
    if(cmd==='finish')run(dir,args,Date.now(),false);
    return left===null?'QUOTA_UNKNOWN':'QUOTA_STOP';
  }
  if(cmd==='budget')return JSON.stringify({weeklyRemaining:left,reserve:2});
  if(cmd==='join'){
    const result=await join(dir,args[1],Number(args[2]??90000));
    const budget=await guarded(dir,['budget'],query);
    return budget.startsWith('{')?result:budget;
  }
  return run(dir,args,Date.now(),cmd!=='finish');
}

module.exports={guarded,remaining,readLimits};
