'use strict';
// A single local coordinator starts batches. Agents only finish their own work.
// No Git, model, message or network access. The caller sends a wake only on WAKE.
const fs=require('node:fs'),path=require('node:path');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function put(file,data){
 // A claim must be complete before a concurrent reader can see it.
 const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(data)+'\n',{flag:'wx'});
 try{fs.linkSync(tmp,file);}finally{fs.unlinkSync(tmp);}
}
function run(dir,[cmd='status',id,who,...more],now=Date.now(),allowWake=true){
 const base=path.join(dir,'current.json');
 const previous=fs.existsSync(base)?read(base):null;
 const project=path.resolve(dir,'..'), team=read(path.join(project,'beta3','TEAM.json'));
 const roles=team.team.map(t=>t.role);
 const save=obj=>{const f=base+'.'+process.pid+'.tmp';put(f,obj);fs.renameSync(f,base);};
 if(cmd==='start'){
   if(!/^[a-z0-9-]{3,48}$/.test(id||''))throw Error('batch id');
   const assigned=[who,...more];if(!assigned.every(r=>roles.includes(r))||new Set(assigned).size!==assigned.length)throw Error('roles');
   if(previous&&!['integrating','closed'].includes(previous.state))throw Error('previous batch not acknowledged');
   fs.mkdirSync(path.join(dir,id));save({id,roles:assigned,state:'working',since:now});return 'STARTED '+id;
 }
 if(!previous)return 'INACTIVE';
 if(!/^[a-z0-9-]{3,48}$/.test(previous.id)||!previous.roles.every(r=>roles.includes(r)))throw Error('invalid batch');
 const b=previous;
 if(cmd==='watch' && id && id!==b.id)return 'WAIT';
 if(!['status','watch'].includes(cmd)&&id!==b.id)throw Error('stale batch');
 const root=path.join(dir,b.id),flag=r=>path.join(root,r+'.done');
 if(cmd==='ack'||cmd==='pause'||cmd==='close'||cmd==='resume'){
   if(cmd==='resume'&&b.state!=='paused')throw Error('not paused');
   if(['closed','paused'].includes(b.state)&&cmd!=='resume')throw Error('inactive');
   b.state={ack:'integrating',pause:'paused',close:'closed',resume:'working'}[cmd];
   b.since=now;save(b);return b.state;
 }
 if(b.state==='paused'||b.state==='closed')return b.state.toUpperCase();
 if(cmd==='finish'){
   if(!b.roles.includes(who))throw Error('unassigned role');
   const f=path.join(project,'work',who,'beta3',b.id,'REPORT.md');
   if(!fs.existsSync(f)||!fs.readFileSync(f,'utf8').trim())throw Error('missing report');
   try{put(flag(who),{time:now});}catch(e){if(e.code!=='EEXIST')throw e;}
 }
 const missing=b.roles.filter(r=>!fs.existsSync(flag(r)));
 const locks=['astra',...roles].filter(r=>fs.existsSync(path.join(project,'work',r,'busy.json')));
 if(fs.existsSync(path.join(project,'GPU-LOCK.json')))locks.push('gpu');
 const info={batch:b.id,state:b.state,missing,locks,astra:team.astra,agents:team.team.filter(r=>b.roles.includes(r.role)).map(t=>[t.role,t.threadId])};
 const claims=fs.readdirSync(root).filter(n=>/^wake-\d+\.json$/.test(n)).sort();
 const last=claims.length?read(path.join(root,claims.at(-1))):null;
 // A Terra's message can land in a different active task. Only ack proves
 // that Astra took this batch. Allow one early recovery, not a retry loop.
 const unacknowledged=b.state==='working'&&!missing.length&&last&&b.roles.includes(last.who);
 const cooldown=last&&now-last.time<(unacknowledged?2:90)*60000;
 if(cmd==='status')return JSON.stringify({...info,cooldown:!!cooldown});
 // Luna must base the decision solely on thread activity and reservations.
 // Completion markers are for Astra's review and never gate an idle wake.
 if(cmd==='watch'){
   const threads=[team.astra,...info.agents.map(([,thread])=>thread)];
   if(!['working','integrating'].includes(b.state)||locks.length||threads.some(t=>!t)||
      new Set(threads).size!==b.roles.length+1||threads.length!==b.roles.length+1||
      (last&&now-last.time<120000))return 'WAIT';
   const revision=b.state+'-'+b.since+'-'+claims.length;
   if(!id)return JSON.stringify({action:'CHECK',batch:b.id,revision,threads});
   if(who!==revision||more.length!==threads.length)return 'WAIT';
   const inactive=['idle','notLoaded','completed','stopped','interrupted','terminated'];
   if(!threads.every((thread,i)=>inactive.some(s=>more[i]===thread+'='+s)))return 'WAIT';
   who='luna';
 }
 if(!['finish','claim','watch'].includes(cmd))throw Error('unknown action');
 if(cmd==='finish'&&(!allowWake||missing.length||b.state!=='working'))return 'RECORDED';
 if(cmd==='claim'&&who!=='luna')throw Error('monitor only');
 if(locks.length||(cmd!=='watch'&&cooldown))return 'WAIT';
 // Numbered exclusive files protect simultaneous completions. A lost message
 // can be retried only by the independent monitor after the cooldown.
 if(claims.length&&cmd==='finish')return 'RECORDED';
 try{put(path.join(root,'wake-'+String(claims.length+1).padStart(6,'0')+'.json'),{who,time:now});}
 catch(e){if(e.code==='EEXIST')return 'WAIT';throw e;}
 return 'WAKE '+b.id+' '+team.astra;
}
if(require.main===module)console.log(run(path.resolve('.coordination','native'),process.argv.slice(2)));
module.exports=run;
