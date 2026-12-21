'use strict';
const fs=require('node:fs');
const HEADER='end_ns,frame_ns,input_ns,load_ns,session_ns,acquire_ns,prepare_ns,submit_ns,scene,width,height,pending';
const columns=HEADER.split(','), stages=['input','load','session','acquire','prepare','submit'];
const sceneNames=['menu','loading','world','viewer'];
function summarize(csv){
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/);
 if(lines.at(-1)==='')lines.pop();
 if(lines.shift()!==HEADER)throw Error('Cabecera FrameTrace incorrecta');
 const groups=new Map(),invalid=[],transitions={count:0,max_ms:0,max_stage_ms:Object.fromEntries(stages.map(x=>[x,0]))};
 let previous=null,valid=0,discontinuities=0;
 for(let index=0;index<lines.length;index++){
  const cells=lines[index].split(',');
  if(cells.length!==columns.length||cells.some(x=>!/^\d+$/.test(x))){invalid.push(index+2);if(previous&&groups.has(previous.key))groups.get(previous.key).run=0;previous=null;continue;}
  const numbers=cells.map(Number);
  if(numbers.some(x=>!Number.isSafeInteger(x))||numbers[8]>3||numbers[9]<1||numbers[10]<1||numbers[0]===0||previous&&numbers[0]<=previous.end_ns){invalid.push(index+2);if(previous&&groups.has(previous.key))groups.get(previous.key).run=0;previous=null;continue;}
  const row=Object.fromEntries(columns.map((key,i)=>[key,numbers[i]]));
  const key=`${row.scene}:${row.width}x${row.height}`;
  const transition=previous!==null&&key!==previous.key;
  if(row.frame_ns===0)discontinuities++;
  if(transition){
   transitions.count++;transitions.max_ms=Math.max(transitions.max_ms,row.frame_ns/1e6);
   for(const stage of stages)transitions.max_stage_ms[stage]=Math.max(transitions.max_stage_ms[stage],row[stage+'_ns']/1e6);
  }else if(row.frame_ns!==0){
   let g=groups.get(key);
   if(!g){g={scene:sceneNames[row.scene],resolution:`${row.width}x${row.height}`,samples:[],over_16_67:0,over_33_33:0,over_50:0,longest_run:0,run:0,pending_frames:0,max_stage_ms:Object.fromEntries(stages.map(x=>[x,0]))};groups.set(key,g);}
   const ms=row.frame_ns/1e6;g.samples.push(ms);valid++;
   if(ms>16.67){g.over_16_67++;g.run++;g.longest_run=Math.max(g.longest_run,g.run);}else g.run=0;
   if(ms>33.33)g.over_33_33++;if(ms>50)g.over_50++;
   if(row.pending>0)g.pending_frames++;
   for(const stage of stages)g.max_stage_ms[stage]=Math.max(g.max_stage_ms[stage],row[stage+'_ns']/1e6);
  }
  // Runs never bridge a transition or a discontinuity, even if a group reappears later.
  if(previous&&(transition||row.frame_ns===0)){
   const prior=groups.get(previous.key);if(prior)prior.run=0;
  }
  previous={key,end_ns:row.end_ns};
 }
 const results=[...groups.values()].map(g=>{
  g.samples.sort((a,b)=>a-b);const n=g.samples.length,p=q=>g.samples[Math.ceil(q*n)-1];
  const {samples,run,...rest}=g;return {...rest,count:n,p50_ms:p(.5),p95_ms:p(.95),p99_ms:p(.99),max_ms:samples[n-1]};
 });
 return {valid,invalid_rows:invalid,discontinuities,transitions,groups:results};
}
if(require.main===module){
 try{if(process.argv.length!==3)throw Error('Uso: node trace-summary.cjs ruta.csv');const result=summarize(fs.readFileSync(process.argv[2],'utf8'));console.log(JSON.stringify(result));if(result.invalid_rows.length)process.exitCode=2;}
 catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={summarize,HEADER};
