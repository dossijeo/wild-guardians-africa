import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {failedAuthorityRuntime} from '../src/app/authority-failure-presentation.js';
import {createWorkerHostedRuntime} from '../src/simulation/worker-hosted-runtime.js';

// Exercise the actual main error routing and Wild UI alert layout without a
// renderer, DOM markup or a device. Sources are resolved after copying to tests/.
const main=readFileSync(new URL('../src/app/main.js',import.meta.url),'utf8');
const index=readFileSync(new URL('../src/ui/wild-ui/index.js',import.meta.url),'utf8');
function between(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);if(a<0||b<0)throw Error('Wild UI test anchor missing: '+start);return source.slice(a,b)}

test('a concurrent garden failure preserves the first runtime error only for its own load',async()=>{
 for(const voluntary of [false,true]){
  const worker={postMessage(){},terminate(){}},shown=[],state={};
  const ctx=vm.createContext({
   failedAuthorityRuntime,queueMicrotask,state,screen:'loading',starting:true,loadingGeneration:1,
   loadingProgress:{fail(){}},clearWorld(){ctx.world=null;},releasePreparedLoading(){},
   menu(){ctx.screen='menu';},error(message){shown.push(message);}
  });
  vm.runInContext(between(main,'const loadingAuthorityFailures=',"window.addEventListener('keydown'")+
    '\n'+between(main,'function reportAuthorityFailure(','function showAuthorityFailureDialog('),ctx);
  const runtime=createWorkerHostedRuntime({
   session:'loading-failure-test',workerFactory:()=>worker,clientOptions:{},
   confirmedReceiver:{accept(){return {accepted:true};},acceptUnchanged(){return {accepted:true};},status(){return {sequence:0,lastElapsed:0};}},
   onError:failure=>ctx.reportAuthorityFailure(ctx.world,state,failure)
  });
  try{
   ctx.world={earlyNativeRuntime:{runtime}};
   const rejected=assert.rejects(runtime.prepare(),/first worker failure/);
   worker.onerror({message:'first worker failure'});
   ctx.cancelLoading(voluntary?null:Error('garden'));
   await rejected;
   assert.deepEqual(shown,voluntary?[]:['first worker failure']);
   ctx.world={};ctx.starting=true;ctx.screen='loading';
   ctx.cancelLoading(Error('next garden'));
   assert.deepEqual(shown,voluntary?['next garden']:['first worker failure','next garden']);
  }finally{runtime.dispose();}
 }
});
function fixture(locale='es-ES'){
 const calls=[];const ctx=vm.createContext({RESERVE_MESSAGE:'RESERVE',reserveWarningShown:false,budgetWarningUntil:0,performance:{now:()=>1},uiAudio:{error(){}},wildHud:null,state:null,screen:'menu',commandFeedback:'',refreshCommandFeedback(){},moneyLocale:()=>locale,menuError:'',wildView:{alert:value=>calls.push(value)}});
 vm.runInContext(between(main,'function error(message,','function safe(action)'),ctx);return {ctx,calls};
}
function alertView(){
 const refresh=between(index,' function refresh(focus,transition=false){',' function resize(){');
 const calls=[];const ctx=vm.createContext({alert:'',view:{width:800,height:600},stopped:()=>false,suspended:false,window:{devicePixelRatio:1},menu:{layout:()=>[{id:'home'}],style:{quality:'low',reduced:true},section:'home'},renderer:{getPixelRatio:()=>1},input:{set:items=>calls.push(items)},picture(){},performance:{now:()=>0},journey:{go(){}},audio(){},language:{translate:s=>s},items:[],needsLayout:false,dirty:false});
 vm.runInContext('function dismiss(){alert="";refresh();}\n'+refresh+'\nfunction showAlert(message){alert=message;refresh("dismiss-error");}',ctx);return {ctx,calls};
}
test('loading failure is forwarded as literal localized text and the alert is dismissible',()=>{
 for(const locale of ['es-ES','en-US']){
  const {ctx,calls}=fixture(locale),raw='<img src=x onerror=attack()>';ctx.error(raw,{loadingFailure:true});
  assert.equal(calls[0],(locale.startsWith('es')?'No se ha podido preparar tu mundo. ':'Your world could not be prepared. ')+raw);
  const view=alertView();view.ctx.showAlert(calls[0]);const items=view.calls.at(-1),message=items.find(i=>i.id==='error-message'),dismiss=items.find(i=>i.id==='dismiss-error');assert.equal(message.label,calls[0]);assert.equal(typeof message.paint,'function');dismiss.action();assert.equal(view.calls.at(-1)[0].id,'home');
 }
});
test('replacement displays the latest failure and dismissal restores the menu',()=>{
 const view=alertView();view.ctx.showAlert('first');view.ctx.showAlert('second');assert.equal(view.calls.at(-1).find(i=>i.id==='error-message').label,'second');view.calls.at(-1).find(i=>i.id==='dismiss-error').action();assert.equal(view.calls.at(-1)[0].id,'home');
});
test('asset path and unrelated diagnostics remain intact in the forwarded failure',()=>{
 const {ctx,calls}=fixture('en-US');ctx.error('No se pudo cargar /content/biome-savanna.json',{loadingFailure:true});ctx.error('Graphics context lost during loading.',{loadingFailure:true});assert(calls[0].includes('/content/biome-savanna.json'));assert(calls[1].endsWith('Graphics context lost during loading.'));
});
