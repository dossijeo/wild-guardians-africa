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
const dependencies=[__filename,audit,path.join(root,'package.json'),...['src/tutorial/messages.js','src/tutorial/guardian-copy.js','public/i18n/catalog.js','public/i18n/messages.js','content/manifests/awakening-spirit-voices.json','content/manifests/agricultural-spirit-voices.json','content/manifests/spirit-voices.json'].map(p=>path.join(root,p)),...rows.map(r=>path.join(root,'public',r.path))];
const filenameFor=row=>`${row.id}--${row.variant}--${row.language}.wav`;
if(inputsOnly){console.log(JSON.stringify(outputsOnly?rows.map(filenameFor):[...new Set(dependencies)]));return;}
const out=path.resolve(args[1]);fs.mkdirSync(out,{recursive:true});
function wavSeconds(file){
 const fd=fs.openSync(file,'r');try{const head=Buffer.alloc(12);if(fs.readSync(fd,head,0,12,0)!==12||head.toString('ascii',0,4)!=='RIFF'||head.toString('ascii',8,12)!=='WAVE')throw Error('Invalid WAV header');let at=12,rate=0,data=-1,stat=fs.fstatSync(fd);const h=Buffer.alloc(8);while(at+8<=stat.size){if(fs.readSync(fd,h,0,8,at)!==8)throw Error('Truncated WAV chunk');const size=h.readUInt32LE(4),id=h.toString('ascii',0,4),start=at+8;if(start+size>stat.size)throw Error('Invalid WAV chunk size');if(id==='fmt '){if(size<16)throw Error('Invalid WAV format');const fmt=Buffer.alloc(16);fs.readSync(fd,fmt,0,16,start);if(fmt.readUInt16LE(0)!==1||fmt.readUInt16LE(2)!==1||fmt.readUInt16LE(14)!==16)throw Error('Unexpected WAV format');rate=fmt.readUInt32LE(8);}if(id==='data')data=size;at=start+size+(size&1);}if(rate!==48000||data<=0||data%2!==0)throw Error('Missing WAV data');return data/rate;}finally{fs.closeSync(fd);}}
const result=[];
for(const row of rows){
 const file=path.join(root,'public',row.path),bytes=fs.readFileSync(file),sha=crypto.createHash('sha256').update(bytes).digest('hex');if(sha!==row.sha256)throw Error('Voice source checksum mismatch: '+row.id+'/'+row.language);
 const filename=filenameFor(row),dest=path.join(out,filename);
 const r=spawnSync(process.env.WG_FFMPEG||'ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-i',file,'-vn','-ac','1','-ar','24000','-c:a','pcm_s16le',dest],{stdio:'inherit',windowsHide:true});
 if(r.error||r.status!==0)throw Error('Unable to convert '+row.id+': '+(r.error?.message??r.status)+'; set WG_FFMPEG');
 result.push({id:row.id,variant:row.variant,language:row.language,text:row.text,voiceId:row.voiceId,source:row.path,sourceSha256:sha,path:filename,durationSeconds:wavSeconds(dest)});
}
fs.writeFileSync(path.join(out,'index.json'),JSON.stringify({version:1,complete:true,records:result},null,2)+'\n');
console.log(JSON.stringify({output:out,complete:true,count:result.length}));
