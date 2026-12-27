'use strict';
// node convert-tutorial.cjs --inputs <web-root> | <web-root> <output-directory>
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const args=process.argv.slice(2),outputsOnly=args[0]==='--outputs',inputsOnly=args[0]==='--inputs'||outputsOnly;
if(args.length!==2)throw Error('Expected --inputs root or root output-directory');
const root=path.resolve(args[inputsOnly?1:0]),audit=path.join(__dirname,'tutorial-audio-audit.cjs');
const run=spawnSync(process.execPath,[audit,root],{encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024});
if(run.error||run.status!==0)throw Error('Tutorial audit failed: '+(run.error?.message??run.stderr));
const catalogue=JSON.parse(run.stdout),rows=catalogue.rows;
if(!Array.isArray(rows)||rows.length!==40||catalogue.issues.length||rows.some(r=>r.status!=='available'||r.candidates!==1||!r.translated||!r.text||!/^[a-f0-9]{64}$/.test(r.sha256)))throw Error('Tutorial catalog incomplete or ambiguous');
const keys=new Set();for(const r of rows){const key=[r.id,r.variant,r.language].join(':');if(keys.has(key)||!/^[-a-z0-9.]+$/.test(r.id)||!/^[-a-z0-9]+$/.test(r.variant)||!['es','en'].includes(r.language))throw Error('Invalid tutorial key '+key);keys.add(key);}
const dependencies=[__filename,require.resolve('./audio/opus.cjs'),audit,path.join(root,'package.json'),...['src/tutorial/messages.js','src/tutorial/guardian-copy.js','public/i18n/catalog.js','public/i18n/messages.js','content/manifests/awakening-spirit-voices.json','content/manifests/agricultural-spirit-voices.json','content/manifests/spirit-voices.json'].map(p=>path.join(root,p)),...rows.map(r=>path.join(root,'public',r.path))];
const filenameFor=row=>`${row.id}--${row.variant}--${row.language}.opus`;
if(inputsOnly){console.log(JSON.stringify(outputsOnly?rows.map(filenameFor):[...new Set(dependencies)]));return;}
const out=path.resolve(args[1]);fs.mkdirSync(out,{recursive:true});
const {publish}=require('./audio/opus.cjs');
const result=[];
for(const row of rows){
 const file=path.join(root,'public',row.path),bytes=fs.readFileSync(file),sha=crypto.createHash('sha256').update(bytes).digest('hex');if(sha!==row.sha256)throw Error('Voice source checksum mismatch: '+row.id+'/'+row.language);
 const filename=filenameFor(row),dest=path.join(out,filename);
 const {frames}=publish(bytes,dest);
 result.push({id:row.id,variant:row.variant,language:row.language,text:row.text,voiceId:row.voiceId,source:row.path,sourceSha256:sha,path:filename,durationSeconds:frames/48000});
}
const index=path.join(out,'index.json'),temp=index+'.'+process.pid+'.tmp';
fs.writeFileSync(temp,JSON.stringify({version:1,complete:true,records:result},null,2)+'\n',{flag:'wx'});
fs.renameSync(temp,index);
console.log(JSON.stringify({output:out,complete:true,count:result.length}));
