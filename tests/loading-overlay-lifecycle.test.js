import test from 'node:test';
import assert from 'node:assert/strict';
import {loadingStrip} from '../src/ui/wild-ui/loading.js';

function target(){const listeners=new Map();return {addEventListener(type,fn,options={}){if(!listeners.has(type))listeners.set(type,[]);const entry={fn,signal:options.signal};listeners.get(type).push(entry)},emit(type,event){for(const e of listeners.get(type)??[])if(!e.signal?.aborted)e.fn({...event,type})}}}
test('loading strip cancels from its real control and releases owned input without freeing borrowed art',async()=>{
 const saved={window:globalThis.window,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame};let pending,disposed=0,cancels=0,layout,aria;
 const win=target(),canvas=Object.assign(target(),{dataset:{},style:{},clientWidth:800,clientHeight:600,width:800,height:600,setAttribute(k,v){if(k==='aria-label')aria=v},matches:()=>false,getBoundingClientRect:()=>({left:0,top:0,width:800,height:600}),focus(){}});
 const renderer={setClearColor(){},getPixelRatio:()=>1,setSize(){}},ui={layout(items){layout=items},draw(){}};let resolveArt;const frameImages=new Promise(r=>resolveArt=r),art={loading_ornament:{},close(){throw Error('borrowed art disposed')}};
 globalThis.window=win;globalThis.requestAnimationFrame=fn=>(pending=fn,1);globalThis.cancelAnimationFrame=()=>{pending=null};
 try{
  const overlay=loadingStrip({canvas,renderer,ui,dispose:()=>disposed++},{locale:'en-US',pointer:'mouse',onCancel:()=>cancels++,frameImages});
  overlay.render({pending:['crops'],progress:.6,ready:false,unchangedFor:0},.6);pending();assert(aria.includes('60 %'));assert.equal(layout.find(i=>i.id==='cancel').label,'Cancel');
  const button=layout.find(i=>i.id==='cancel'),event={isPrimary:true,button:0,pointerId:1,clientX:button.x+2,clientY:button.y+2,preventDefault(){},stopImmediatePropagation(){}};
  win.emit('pointerdown',event);win.emit('pointerup',event);assert.equal(cancels,1);
  overlay.dispose();win.emit('pointerdown',event);win.emit('pointerup',event);assert.equal(cancels,1);assert.equal(disposed,1);
  resolveArt(art);await Promise.resolve();assert.equal(pending,null);
 }finally{for(const [k,v] of Object.entries(saved))if(v===undefined)delete globalThis[k];else globalThis[k]=v}
});
