'use strict';
// node convert-guardian-gestures.cjs --inputs root | root output.json
const fs=require('node:fs'),path=require('node:path');
const args=process.argv.slice(2),inputsOnly=args[0]==='--inputs';if(args.length!==2)throw Error('Expected --inputs root or root output.json');
const root=path.resolve(args[inputsOnly?1:0]),pub=path.join(root,'public');
const voicesFile=path.join(pub,'content/guardian/voices.json'),glb=path.join(pub,'content/guardian/guardian.glb'),voices=JSON.parse(fs.readFileSync(voicesFile,'utf8'));
if(!Array.isArray(voices)||!voices.length)throw Error('Missing guardian voices');
const inputPaths=voices.map(v=>{if(typeof v.cues!=='string'||!/^content\/guardian\/lipsync\/[a-zA-Z0-9._-]+\.json$/.test(v.cues))throw Error('Invalid cue path');return path.join(pub,v.cues);});
if(inputsOnly){for(const p of [glb,...inputPaths])if(!fs.statSync(p).isFile())throw Error('Missing input '+p);console.log(JSON.stringify([...new Set([__filename,voicesFile,glb,...inputPaths])]));return;}
const bytes=fs.readFileSync(glb);if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2)throw Error('Invalid GLB');const length=bytes.readUInt32LE(12);const doc=JSON.parse(bytes.toString('utf8',20,20+length));
const clipNames=['Idle','Float','Mantle_Breeze','Explain','Warning','Enthusiasm'],clips={};
for(const name of clipNames){const animation=doc.animations?.find(a=>a.name===name);if(!animation)throw Error('Missing GLB clip '+name);const ends=animation.samplers.map(s=>doc.accessors[s.input]?.max?.[0]);if(ends.some(x=>!Number.isFinite(x)))throw Error('Missing animation timing '+name);clips[name]=Math.fround(Math.max(...ends));}
const seen=new Set(),records=voices.map((voice,i)=>{if(!['es','en'].includes(voice.language)||typeof voice.id!=='string'||seen.has(voice.id))throw Error('Invalid voice id');seen.add(voice.id);const cue=JSON.parse(fs.readFileSync(inputPaths[i],'utf8'));if(cue.id!==voice.id||cue.language!==voice.language||!Number.isFinite(cue.duration)||(cue.gestures!==undefined&&!Array.isArray(cue.gestures)))throw Error('Invalid voice cues '+voice.id);const gestures=(cue.gestures??[]).map(g=>{if(!['Explain','Warning','Enthusiasm'].includes(g.clip)||!Number.isFinite(g.start)||!Number.isFinite(g.end)||g.start<0||g.end<=g.start||g.end>cue.duration)throw Error('Invalid gesture '+voice.id);return {clip:g.clip,start:g.start,end:g.end};});return {id:voice.id,language:voice.language,duration:cue.duration,gestures};});
const out=path.resolve(args[1]);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({version:1,clips,records})+'\n');console.log(JSON.stringify({file:out,records:records.length,bytes:fs.statSync(out).size,gestures:records.reduce((n,r)=>n+r.gestures.length,0)}));
