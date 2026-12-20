import test from 'node:test';
import assert from 'node:assert/strict';
import {WildCinema} from '../src/ui/wild-ui/cinema.js';

const turn=()=>new Promise(resolve=>setTimeout(resolve,5));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function environment(){
 const names=['document','window','Audio','fetch','Image','requestAnimationFrame'],saved=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 globalThis.document={baseURI:'http://localhost/',hidden:false};globalThis.window={WildGuardiansLanguage:{getLanguage:()=> 'es'}};
 globalThis.Audio=class{pause(){}removeAttribute(){}load(){}};
 return ()=>{for(const [k,v] of Object.entries(saved))if(v===undefined)delete globalThis[k];else globalThis[k]=v};
}
function actor(options={}){
 const owner=new WildCinema({...options,reduced:true});owner.delay=0;owner.active=true;owner.token=1;
 owner.surface={refresh(){},render(){},dispose(){}};let unmounted=0;
 owner.unmount=()=>{unmounted++};return {owner,unmounted:()=>unmounted};
}
test('cinematic retains cover until completion and retries one failed transition',async()=>{
 const restore=environment();try{
  const first=deferred(),second=deferred(),errors=[];let calls=0,closed=0;const f=actor({onComplete:()=>++calls===1?first.promise:second.promise,onClosed:()=>closed++,onError:e=>errors.push(e.message)}),o=f.owner;
  const finish=o.finish(1);await turn();assert.equal(calls,1);assert.equal(o.active,true);assert.equal(f.unmounted(),0);await o.finish();assert.equal(calls,1);
  first.reject(Error('temporary'));await finish;assert.deepEqual(errors,['temporary']);assert.equal(o.exit,'Reintentar');assert.equal(o.active,true);assert.equal(f.unmounted(),0);
  const retry=o.action;retry();retry();await Promise.resolve();assert.equal(calls,2);assert.equal(f.unmounted(),0);second.resolve();await turn();assert.equal(o.active,false);assert.equal(f.unmounted(),1);assert.equal(closed,1);
 }finally{restore()}
});
test('disposal during completion cannot close a later surface',async()=>{
 const restore=environment();try{
  const pending=deferred(),f=actor({onComplete:()=>pending.promise}),o=f.owner;const finishing=o.finish(1);await turn();o.dispose();assert.equal(o.active,false);assert.equal(f.unmounted(),1);pending.resolve();await finishing;await turn();assert.equal(f.unmounted(),1);
 }finally{restore()}
});
test('late manifest after disposal cannot start a pencil or mutate a later surface',async()=>{
 const restore=environment();try{
  const pending=deferred();let pencils=0,mounts=0,unmounts=0;globalThis.fetch=async()=>({ok:true,json:()=>pending.promise});
  const o=new WildCinema({reduced:false});o.mount=()=>{mounts++};o.createPencil=()=>{pencils++;return {dispose(){}}};o.unmount=()=>{unmounts++};
  const first=o.play(1);await Promise.resolve();o.dispose();const second=o.play(1);await Promise.resolve();o.dispose();
  pending.resolve({acts:[{number:1,scenes:Array.from({length:5},()=>({id:'01',layers:[]}))}]});await Promise.all([first,second]);assert.equal(mounts,2);assert.equal(unmounts,2);assert.equal(pencils,0);assert.equal(o.active,false);
 }finally{restore()}
});
test('skipping scene preparation aborts the image and confirms completion once',async()=>{
 const restore=environment();try{
  const images=[],errors=[];let completed=0;globalThis.Image=class{constructor(){this.naturalWidth=1280;images.push(this)}decode(){return new Promise(()=>{})}removeAttribute(name){this.removed=name}};
  const o=new WildCinema({reduced:true,onComplete:()=>{completed++},onError:e=>errors.push(e)});o.delay=0;o.mount=()=>{};o.cover=()=>{};o.fade=()=>{};o.unmount=()=>{};
  const manifest={acts:[{number:1,scenes:Array.from({length:5},()=>({id:'01',layers:[{image:'scene.webp'}]}))}]};const playing=o.play(1,{manifest});await turn();assert.equal(images.length,1);
  const finishing=o.finish();assert.equal(images[0].removed,'src');await Promise.all([playing,finishing]);assert.equal(completed,1);assert.deepEqual(errors,[]);assert.equal(o.active,false);
 }finally{restore()}
});
