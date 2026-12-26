const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src-tauri/exit-qa.js'),'utf8');

async function run({stage='create',wrongSlot=false}={}){
 const events=[],reports=[],fixture={slotId:'qa-desktop-exit-1',snapshot:'{}'};
 const snapshot={slotId:wrongSlot?'other':fixture.slotId,ledger:{balance:1},structures:[],villages:[],plants:[]};
 const text=JSON.stringify(snapshot);
 const context={performance,setTimeout,console,addEventListener(){},
  document:{querySelector:s=>s==='#stage'?{getAttribute:()=> 'false'}:null},
  localStorage:{setItem:(k,v)=>events.push(['fixture',k,v])},
  indexedDB:{open(){
   const request={};queueMicrotask(()=>{
    const db={close(){},transaction(){
     const tx={objectStore(){return {get(){const req={};queueMicrotask(()=>{req.result={primary:text};req.onsuccess();queueMicrotask(()=>tx.oncomplete());});return req;}};}};return tx;
    }};request.result=db;request.onsuccess();
   });return request;
  }},
  window:{__TAURI_INTERNALS__:{async invoke(command,args){
   if(command==='desktop_exit_qa_config')return {stage,fixture};
   if(command==='desktop_exit_qa_report'){reports.push(args.report);return;}
   throw Error('unexpected invoke '+command);
  }},desktopMenuQa:async()=>({async start(value){events.push(['start',value.slotId]);},async prepareExit(){events.push(['prepareExit']);return ()=>events.push(['nativeMenuExit']);}}),
  desktopHudQa:()=>({async pause(){events.push(['pause']);},async activate(screen,id){events.push(['activate',screen,id]);}})}
 };
 await vm.runInNewContext(source,context);return {events,reports};
}
for(const stage of ['create','restore'])test('exit QA uses actual HUD adapter and preserves slot checks: '+stage,async()=>{
 const {events,reports}=await run({stage});
 assert.equal(reports.length,1);assert.equal(reports[0].ok,true);
 assert.equal(reports[0].checks.committed.slotId,'qa-desktop-exit-1');
 if(stage==='restore')assert.equal(reports[0].checks.restartRestored,true);
 assert.deepEqual(events.filter(e=>e[0]!=='fixture'),[['start','qa-desktop-exit-1'],['pause'],['activate','pause','exit'],['prepareExit'],['nativeMenuExit']]);
});
test('exit QA rejects a wrong committed slot and never exits',async()=>{
 const {events,reports}=await run({wrongSlot:true});
 assert.equal(reports[0].ok,false);assert.match(reports[0].errors[0],/Wrong committed slot/);
 assert.equal(events.some(e=>e[0]==='nativeMenuExit'),false);
});
